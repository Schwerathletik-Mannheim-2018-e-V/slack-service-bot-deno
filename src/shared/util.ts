/** Basic email shape check, shared by every form that collects an address */
export const EmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function formatSlackDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
}

/** HH:mm in German local time */
export function formatTime(date: Date): string {
  const dateString = date.toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
  });
  return dateString.split(", ")[1].slice(0, 5);
}

export function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${
    String(now.getDate()).padStart(2, "0")
  }`;
}

/** YYYY-MM-DD in German local time, the format of Slack's date pickers */
export function todayInBerlin(now = new Date()): string {
  // en-CA formats dates as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" })
    .format(now);
}

/** The Slack runtime's clock is UTC, a year behind for an hour at New Year */
export function currentYearInBerlin(now = new Date()): number {
  return Number(todayInBerlin(now).slice(0, 4));
}

/** Unwraps a caught `unknown` into something printable */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Checks a Slack API response's `ok` flag and throws (visible to admins via
 * `slack activity --tail`) if the call failed, otherwise returns it
 * unchanged - lets call sites do `assertOk(await client.foo(...), "context")`
 * in one line instead of a repeated `if (!x.ok) throw ...` block.
 */
export function assertOk<T extends { ok: boolean; error?: string }>(
  response: T,
  context: string,
): T {
  if (!response.ok) {
    throw new Error(`${context}: ${response.error}`);
  }
  return response;
}
