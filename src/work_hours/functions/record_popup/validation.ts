/** Number of months an entry may lie back */
export const MAX_MONTHS_BACK = 3;

/** Same day three months earlier, or the month's last day if it has fewer */
export function earliestDate(today: string): string {
  const [year, month, day] = today.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 - MAX_MONTHS_BACK, 1));
  const daysInMonth = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, daysInMonth));
  return target.toISOString().slice(0, 10);
}

/** Error text, or undefined if the date (YYYY-MM-DD) is allowed */
export function validateDate(date: string, today: string): string | undefined {
  // ISO dates compare correctly as strings
  if (date > today) return "Das Datum darf nicht in der Zukunft liegen";

  const earliest = earliestDate(today);
  if (date < earliest) {
    const [year, month, day] = earliest.split("-");
    return `Das Datum darf höchstens ${MAX_MONTHS_BACK} Monate zurückliegen (frühestens ${day}.${month}.${year})`;
  }
}

/** Accepts "1,5" as well as "1.5"; undefined if not a positive number */
export function parseHours(value: string): number | undefined {
  const trimmed = value.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return undefined;

  const hours = Number(trimmed);
  return hours > 0 ? hours : undefined;
}
