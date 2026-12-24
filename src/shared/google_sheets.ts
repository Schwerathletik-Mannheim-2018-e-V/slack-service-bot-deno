import { getGoogleAccessToken } from "./google_service_account.ts";

const SHEETS_SCOPES = ["https://www.googleapis.com/auth/spreadsheets"];
const SHEETS_API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";

/** Marks a cell value as a formula - the only way to write one */
export class Formula {
  constructor(readonly expression: string) {}
}

export function formula(expression: string): Formula {
  return new Formula(expression);
}

/**
 * The JS type decides what ends up in the cell: a string is always plain
 * text (a leading "=", "+" or "0" is kept as typed), a number a number, a
 * Date a date value (the column's format decides how it is shown) and only
 * a Formula is evaluated.
 */
export type CellValue = string | number | Date | Formula;

export interface SheetProperties {
  sheetId: number;
  title: string;
}

export function convertNumberToColumn(num: number): string {
  let column = "";
  while (num >= 0) {
    column = ("ABCDEFGHIJKLMNOPQRSTUVWXYZ"[(num % 26) - 1] ?? "") + column;
    num = Math.floor(num / 26) - 1;
  }
  return column;
}

/** Sheets counts days since 30.12.1899, fractions would be the time of day */
export function toSheetDate(date: Date): number {
  return (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
    Date.UTC(1899, 11, 30)) / 86_400_000;
}

/**
 * Reads DD.MM.YYYY (also without leading zeros) or YYYY-MM-DD, the two
 * formats that reach us from Slack and the webhooks. Anything else throws,
 * so a typo never lands in a date column as text.
 */
export function parseSheetDate(value: string): Date {
  const trimmed = value.trim();
  const german = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  const [year, month, day] = german
    ? [Number(german[3]), Number(german[2]), Number(german[1])]
    : iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : [NaN, NaN, NaN];

  const date = new Date(year, month - 1, day);
  // the round trip rejects impossible dates like 30.02.2026
  if (
    Number.isNaN(date.getTime()) || date.getFullYear() !== year ||
    date.getMonth() !== month - 1 || date.getDate() !== day
  ) {
    throw new Error(`"${value}" ist kein gültiges Datum`);
  }

  return date;
}

/**
 * Rows without a formula are sent as RAW, so nothing a user typed is ever
 * interpreted. A row with a formula needs USER_ENTERED - then every plain
 * string gets the "'" prefix, which Sheets drops but which keeps the rest
 * of the text literal.
 */
export function serializeRows(rows: CellValue[][]): {
  values: (string | number)[][];
  valueInputOption: "RAW" | "USER_ENTERED";
} {
  const hasFormula = rows.some((row) =>
    row.some((value) => value instanceof Formula)
  );

  const values = rows.map((row) =>
    row.map((value) => {
      if (value instanceof Formula) return value.expression;
      if (value instanceof Date) return toSheetDate(value);
      if (typeof value === "number") return value;
      return hasFormula && value !== "" ? `'${value}` : value;
    })
  );

  return { values, valueInputOption: hasFormula ? "USER_ENTERED" : "RAW" };
}

/**
 * Thin Sheets v4 REST client, caching the access token for its ~1h
 * lifetime instead of re-authenticating on every single cell read/write.
 * Reads return the values as shown in the sheet (dates as DD.MM.YYYY).
 */
export class SheetsClient {
  #env: Record<string, string>;
  #cachedToken: { token: string; expiresAt: number } | null = null;

  constructor(env: Record<string, string>) {
    this.#env = env;
  }

  async #accessToken(): Promise<string> {
    if (this.#cachedToken && this.#cachedToken.expiresAt > Date.now()) {
      return this.#cachedToken.token;
    }

    const token = await getGoogleAccessToken(this.#env, SHEETS_SCOPES);
    this.#cachedToken = { token, expiresAt: Date.now() + 55 * 60 * 1000 };
    return token;
  }

  async #request(
    url: string,
    context: string,
    init: { method?: string; body?: unknown } = {},
    // deno-lint-ignore no-explicit-any
  ): Promise<any> {
    const accessToken = await this.#accessToken();

    const response = await fetch(url, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        `${context} fehlgeschlagen: ${
          data.error?.message ?? response.statusText
        }`,
      );
    }

    return data;
  }

  async getCells(spreadsheetId: string, range: string): Promise<string[][]> {
    const data = await this.#request(
      `${SHEETS_API_BASE}/${spreadsheetId}/values/${encodeURIComponent(range)}`,
      "Google Sheets Abfrage",
    );

    return data.values ?? [];
  }

  async updateCells(
    spreadsheetId: string,
    range: string,
    rows: CellValue[][],
  ): Promise<void> {
    const { values, valueInputOption } = serializeRows(rows);

    await this.#request(
      `${SHEETS_API_BASE}/${spreadsheetId}/values/${
        encodeURIComponent(range)
      }?valueInputOption=${valueInputOption}`,
      "Google Sheets Update",
      { method: "PUT", body: { range, values } },
    );
  }

  /** Writes the rows below the last filled row of the table in `range` */
  async appendRows(
    spreadsheetId: string,
    range: string,
    rows: CellValue[][],
  ): Promise<void> {
    const { values, valueInputOption } = serializeRows(rows);

    await this.#request(
      `${SHEETS_API_BASE}/${spreadsheetId}/values/${
        encodeURIComponent(range)
      }:append?valueInputOption=${valueInputOption}`,
      "Google Sheets Anhängen",
      { method: "POST", body: { range, values } },
    );
  }

  async clearCells(spreadsheetId: string, range: string): Promise<void> {
    await this.#request(
      `${SHEETS_API_BASE}/${spreadsheetId}/values/${
        encodeURIComponent(range)
      }:clear`,
      "Google Sheets Leeren",
      { method: "POST", body: {} },
    );
  }

  async getSheets(spreadsheetId: string): Promise<SheetProperties[]> {
    const data = await this.#request(
      `${SHEETS_API_BASE}/${spreadsheetId}?fields=${
        encodeURIComponent("sheets.properties(sheetId,title)")
      }`,
      "Google Sheets Tabellenblätter lesen",
    );

    return (data.sheets ?? []).map((
      sheet: { properties: SheetProperties },
    ) => sheet.properties);
  }

  async #batchUpdate(
    spreadsheetId: string,
    context: string,
    request: unknown,
    // deno-lint-ignore no-explicit-any
  ): Promise<any> {
    const data = await this.#request(
      `${SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`,
      context,
      { method: "POST", body: { requests: [request] } },
    );
    return data.replies?.[0];
  }

  /**
   * Copies a sheet within the spreadsheet (formats and formulas included)
   * and returns the copy's sheetId
   */
  async duplicateSheet(
    spreadsheetId: string,
    sourceSheetId: number,
    newTitle: string,
  ): Promise<number> {
    const reply = await this.#batchUpdate(
      spreadsheetId,
      "Google Sheets Tabellenblatt kopieren",
      { duplicateSheet: { sourceSheetId, newSheetName: newTitle } },
    );
    return reply.duplicateSheet.properties.sheetId;
  }

  /** Fails if another sheet already has that title */
  async renameSheet(
    spreadsheetId: string,
    sheetId: number,
    newTitle: string,
  ): Promise<void> {
    await this.#batchUpdate(
      spreadsheetId,
      "Google Sheets Tabellenblatt umbenennen",
      {
        updateSheetProperties: {
          properties: { sheetId, title: newTitle },
          fields: "title",
        },
      },
    );
  }

  async deleteSheet(spreadsheetId: string, sheetId: number): Promise<void> {
    await this.#batchUpdate(
      spreadsheetId,
      "Google Sheets Tabellenblatt löschen",
      { deleteSheet: { sheetId } },
    );
  }
}
