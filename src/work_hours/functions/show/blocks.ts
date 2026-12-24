import type { WorkHoursSummary } from "../../lib/work_hours_sheet.ts";

/** Slack allows at most 100 rows per table, one of them is the header */
export const MAX_TABLE_ENTRIES = 99;

function formatHours(hours: number): string {
  return hours.toLocaleString("de-DE");
}

function headerCell(text: string) {
  return {
    type: "rich_text",
    elements: [{
      type: "rich_text_section",
      elements: [{ type: "text", text, style: { bold: true } }],
    }],
  };
}

function textCell(text: string) {
  return { type: "raw_text", text: text || " " };
}

export function summaryText(year: number, summary: WorkHoursSummary): string {
  return `Du hast ${year} bereits ${
    formatHours(summary.workedHours)
  } Arbeitsstunden geleistet. Du musst noch ${
    formatHours(summary.remainingHours)
  } Stunden leisten.`;
}

export function workHoursBlocks(
  year: number,
  summary: WorkHoursSummary,
  details: boolean,
  // deno-lint-ignore no-explicit-any
): any[] {
  // deno-lint-ignore no-explicit-any
  const blocks: any[] = [{
    type: "section",
    text: { type: "mrkdwn", text: summaryText(year, summary) },
  }];

  if (!details) return blocks;

  if (summary.entries.length === 0) {
    blocks.push({
      type: "context",
      elements: [{
        type: "mrkdwn",
        text: `Für ${year} sind noch keine Arbeitseinsätze erfasst.`,
      }],
    });
    return blocks;
  }

  if (summary.entries.length > MAX_TABLE_ENTRIES) {
    blocks.push({
      type: "context",
      elements: [{
        type: "mrkdwn",
        text:
          `Es werden nur die ersten ${MAX_TABLE_ENTRIES} von ${summary.entries.length} Einsätzen angezeigt. Danke für deinen Einsatz!`,
      }],
    });
  }

  blocks.push({
    type: "table",
    column_settings: [
      { align: "left" },
      { align: "right" },
      { is_wrapped: true },
    ],
    rows: [
      [headerCell("Datum"), headerCell("Stunden"), headerCell("Tätigkeit")],
      ...summary.entries.slice(0, MAX_TABLE_ENTRIES).map((entry) => [
        textCell(entry.date),
        textCell(entry.hours),
        textCell(entry.description),
      ]),
    ],
  });

  return blocks;
}
