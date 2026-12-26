import { assertEquals } from "@std/assert";
import { earliestDate, parseHours, validateDate } from "./validation.ts";

Deno.test("earliestDate goes back three months, clamped to the month's end", () => {
  assertEquals(earliestDate("2026-11-02"), "2026-08-02");
  assertEquals(earliestDate("2026-02-15"), "2025-11-15");
  assertEquals(earliestDate("2026-05-31"), "2026-02-28");
});

Deno.test("validateDate allows today and exactly three months back", () => {
  assertEquals(validateDate("2026-11-02", "2026-11-02"), undefined);
  assertEquals(validateDate("2026-08-02", "2026-11-02"), undefined);
});

Deno.test("validateDate rejects future dates and older ones", () => {
  assertEquals(typeof validateDate("2026-11-03", "2026-11-02"), "string");
  assertEquals(
    validateDate("2026-08-01", "2026-11-02"),
    "Das Datum darf höchstens 3 Monate zurückliegen (frühestens 02.08.2026)",
  );
});

Deno.test("parseHours accepts German and English decimals", () => {
  assertEquals(parseHours("1,5"), 1.5);
  assertEquals(parseHours(" 2.25 "), 2.25);
  assertEquals(parseHours("3"), 3);
});

Deno.test("parseHours rejects zero, negatives and text", () => {
  assertEquals(parseHours("0"), undefined);
  assertEquals(parseHours("-1"), undefined);
  assertEquals(parseHours("zwei"), undefined);
  assertEquals(parseHours(""), undefined);
});
