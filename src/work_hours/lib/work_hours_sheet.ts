import {
  CellValue,
  convertNumberToColumn,
  SheetsClient,
} from "../../shared/google_sheets.ts";
import { currentYearInBerlin, errorMessage } from "../../shared/util.ts";

/**
 * Work hours live in the masterdata spreadsheet, one pair of sheets per
 * year: "Arbeitseinsätze <year>" (one row per approved entry) and
 * "Summe Stunden <year>" (one row per member, sums and targets calculated
 * by formulas). A missing year is copied from the previous one.
 *
 * Up to 2026 rows are matched by the member's full name, from 2027 on both
 * sheets have the member ID in the column after the date (entries) or in
 * the first column (sums), so a name change no longer loses hours.
 */
export const FIRST_YEAR = 2022;
export const ID_COLUMN_FROM_YEAR = 2027;

const entriesSheetBase = "Arbeitseinsätze";
const summarySheetBase = "Summe Stunden";

/** What the sheet shows while a formula is still calculating */
const LoadingTexts = ["Wird geladen...", "Loading..."];
const MAX_LOAD_ATTEMPTS = 5;

/** 1-based columns per layout */
const entriesColumns = {
  byName: { date: 1, key: 2, description: 3, hours: 4, last: 4 },
  byId: { date: 1, key: 2, name: 3, description: 4, hours: 5, last: 5 },
} as const;

const summaryColumns = {
  byName: { key: 1, worked: 3, remaining: 4 },
  byId: { key: 1, worked: 4, remaining: 5 },
} as const;

export interface WorkHoursMember {
  id: number;
  firstname: string;
  lastname: string;
}

export interface WorkHoursEntry {
  /** As shown in the sheet, DD.MM.YYYY */
  date: string;
  /** As shown in the sheet, e.g. "1,5" */
  hours: string;
  description: string;
}

export interface WorkHoursSummary {
  workedHours: number;
  /** 0 once the target is reached */
  remainingHours: number;
  entries: WorkHoursEntry[];
}

/** The requested year has no sheets, so there is nothing to show */
export class NoWorkHoursSheetError extends Error {
  constructor(readonly year: number) {
    super(`Für ${year} gibt es keine Arbeitsstunden-Tabelle`);
  }
}

function sheetTitle(base: string, year: number): string {
  return `${base} ${year}`;
}

function usesIdColumn(year: number): boolean {
  return year >= ID_COLUMN_FROM_YEAR;
}

/** The value a member's rows are matched by in the given year */
function memberKey(member: WorkHoursMember, year: number): string {
  return usesIdColumn(year)
    ? String(member.id)
    : `${member.firstname} ${member.lastname}`;
}

/** Reads a number as the (German) sheet shows it, e.g. "12,5" */
export function parseSheetNumber(value: string | undefined): number {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return 0;

  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const parsed = Number(normalized);

  if (Number.isNaN(parsed)) {
    throw new Error(`"${value}" ist keine Zahl`);
  }
  return parsed;
}

export function createWorkHoursSheet(
  env: Record<string, string>,
  options: { retryDelayMs?: number; now?: () => Date } = {},
) {
  const spreadsheetId = env["SPREADSHEET_ID_MASTERDATA"]!;
  const sheets = new SheetsClient(env);
  const retryDelayMs = options.retryDelayMs ?? 2000;
  const now = options.now ?? (() => new Date());

  async function existingTitles(): Promise<Map<string, number>> {
    return new Map(
      (await sheets.getSheets(spreadsheetId)).map((
        sheet,
      ) => [sheet.title, sheet.sheetId]),
    );
  }

  /**
   * Copies "<base> <year - 1>" under a temporary name, prepares it and only
   * then gives it its final name. That way nobody can write into a copy
   * that is about to be cleared, and if two runs copy at the same time,
   * the slower one just throws its copy away.
   */
  async function copyFromPreviousYear(
    titles: Map<string, number>,
    base: string,
    year: number,
  ): Promise<void> {
    // the first year with ID column can't be copied from the old layout
    if (year === ID_COLUMN_FROM_YEAR) {
      throw new Error(
        `Tabellenblatt "${
          sheetTitle(base, year)
        }" fehlt, es muss mit der neuen ID-Spalte von Hand angelegt werden`,
      );
    }

    const sourceId = titles.get(sheetTitle(base, year - 1));
    if (sourceId === undefined) {
      throw new Error(
        `Tabellenblatt "${sheetTitle(base, year)}" fehlt und es gibt kein "${
          sheetTitle(base, year - 1)
        }" als Vorlage`,
      );
    }

    const tempTitle = `${sheetTitle(base, year)} (wird angelegt ${
      crypto.randomUUID().slice(0, 8)
    })`;
    const copyId = await sheets.duplicateSheet(
      spreadsheetId,
      sourceId,
      tempTitle,
    );

    try {
      if (base === entriesSheetBase) {
        const last = convertNumberToColumn(
          entriesColumns[usesIdColumn(year) ? "byId" : "byName"].last,
        );
        await sheets.clearCells(spreadsheetId, `'${tempTitle}'!A2:${last}`);
      } else {
        await setSummaryYear(tempTitle, year);
      }

      await sheets.renameSheet(spreadsheetId, copyId, sheetTitle(base, year));
    } catch (error) {
      // neither cleanup nor lookup may hide the actual error
      try {
        await sheets.deleteSheet(spreadsheetId, copyId);
      } catch (cleanupError) {
        console.error(
          `"${tempTitle}" bitte von Hand löschen: ${
            errorMessage(cleanupError)
          }`,
        );
      }

      // another run was faster - its copy is just as good
      const currentTitles = await existingTitles().catch(() => undefined);
      if (currentTitles?.has(sheetTitle(base, year))) return;
      throw error;
    }
  }

  /** The sum formulas read the year from the cell right of "Jahr" */
  async function setSummaryYear(title: string, year: number): Promise<void> {
    const header =
      (await sheets.getCells(spreadsheetId, `'${title}'!1:1`))[0] ??
        [];
    const labelIndex = header.findIndex((cell) => cell.trim() === "Jahr");
    if (labelIndex === -1) {
      throw new Error(`In "${title}" fehlt die Zelle "Jahr" in Zeile 1`);
    }

    await sheets.updateCells(
      spreadsheetId,
      `'${title}'!${convertNumberToColumn(labelIndex + 2)}1`,
      [[year]],
    );
  }

  async function ensureYearSheets(year: number): Promise<void> {
    let titles = await existingTitles();

    for (const base of [entriesSheetBase, summarySheetBase]) {
      if (titles.has(sheetTitle(base, year))) continue;
      await copyFromPreviousYear(titles, base, year);
      // a parallel run may have created the other sheet as well
      titles = await existingTitles();
    }
  }

  async function readSummaryRow(
    member: WorkHoursMember,
    year: number,
  ): Promise<{ worked: string; remaining: string }> {
    const columns = summaryColumns[usesIdColumn(year) ? "byId" : "byName"];
    const key = memberKey(member, year);

    for (let attempt = 1;; attempt++) {
      const rows = await sheets.getCells(
        spreadsheetId,
        sheetTitle(summarySheetBase, year),
      );
      const row = rows.find((cells) =>
        (cells[columns.key - 1] ?? "").trim() === key
      );
      if (!row) {
        throw new Error(
          `${member.firstname} ${member.lastname} hat keine Zeile in "${
            sheetTitle(summarySheetBase, year)
          }"`,
        );
      }

      const worked = row[columns.worked - 1] ?? "";
      const remaining = row[columns.remaining - 1] ?? "";
      if (!LoadingTexts.includes(worked) && !LoadingTexts.includes(remaining)) {
        return { worked, remaining };
      }

      if (attempt === MAX_LOAD_ATTEMPTS) {
        throw new Error(
          "Die Tabelle berechnet die Stunden noch, bitte in ein paar Minuten erneut versuchen",
        );
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  async function readEntries(
    member: WorkHoursMember,
    year: number,
  ): Promise<WorkHoursEntry[]> {
    const columns = entriesColumns[usesIdColumn(year) ? "byId" : "byName"];
    const key = memberKey(member, year);

    const rows = await sheets.getCells(
      spreadsheetId,
      sheetTitle(entriesSheetBase, year),
    );

    return rows
      .slice(1) // header
      .filter((cells) => (cells[columns.key - 1] ?? "").trim() === key)
      .map((cells) => ({
        date: cells[columns.date - 1] ?? "",
        hours: cells[columns.hours - 1] ?? "",
        description: cells[columns.description - 1] ?? "",
      }));
  }

  /**
   * Sheets for the current year are created on demand (e.g. the first
   * lookup in January), any other missing year has no data.
   */
  async function getSummary(
    member: WorkHoursMember,
    year: number,
    withEntries: boolean,
  ): Promise<WorkHoursSummary> {
    if (year === currentYearInBerlin(now())) {
      await ensureYearSheets(year);
    } else if (
      !(await existingTitles()).has(sheetTitle(summarySheetBase, year))
    ) {
      throw new NoWorkHoursSheetError(year);
    }

    const { worked, remaining } = await readSummaryRow(member, year);

    return {
      workedHours: parseSheetNumber(worked),
      // a negative difference means the target is reached
      remainingHours: remaining.includes("-") ? 0 : parseSheetNumber(remaining),
      entries: withEntries ? await readEntries(member, year) : [],
    };
  }

  async function saveEntry(
    member: WorkHoursMember,
    entry: { date: Date; hours: number; description: string },
  ): Promise<void> {
    const year = entry.date.getFullYear();
    await ensureYearSheets(year);

    const name = `${member.firstname} ${member.lastname}`;
    const row: CellValue[] = usesIdColumn(year)
      ? [entry.date, member.id, name, entry.description, entry.hours]
      : [entry.date, name, entry.description, entry.hours];

    await sheets.appendRows(
      spreadsheetId,
      `'${sheetTitle(entriesSheetBase, year)}'!A:${
        convertNumberToColumn(row.length)
      }`,
      [row],
    );
  }

  return { ensureYearSheets, getSummary, saveEntry };
}
