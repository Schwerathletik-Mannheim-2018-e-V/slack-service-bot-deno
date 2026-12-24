import { assertEquals, assertThrows } from "@std/assert";
import {
  convertNumberToColumn,
  formula,
  parseSheetDate,
  serializeRows,
  toSheetDate,
} from "./google_sheets.ts";

Deno.test("convertNumberToColumn maps 1-based column numbers to letters", () => {
  assertEquals(convertNumberToColumn(1), "A");
  assertEquals(convertNumberToColumn(2), "B");
  assertEquals(convertNumberToColumn(16), "P");
});

Deno.test("toSheetDate counts days since 30.12.1899", () => {
  assertEquals(toSheetDate(new Date(1899, 11, 31)), 1);
  assertEquals(toSheetDate(new Date(2026, 10, 2)), 46328);
});

Deno.test("parseSheetDate reads German and ISO dates", () => {
  assertEquals(toSheetDate(parseSheetDate("02.11.2026")), 46328);
  assertEquals(toSheetDate(parseSheetDate("2.11.2026")), 46328);
  assertEquals(toSheetDate(parseSheetDate("2026-11-02")), 46328);
});

Deno.test("parseSheetDate rejects impossible dates and other formats", () => {
  assertThrows(() => parseSheetDate("30.02.2026"));
  assertThrows(() => parseSheetDate("11/02/2026"));
  assertThrows(() => parseSheetDate("morgen"));
});

Deno.test("serializeRows sends rows without formula as RAW, untouched", () => {
  assertEquals(
    serializeRows([["=IMPORTRANGE(1)", "+491701234567", "0621", 2.5]]),
    {
      values: [["=IMPORTRANGE(1)", "+491701234567", "0621", 2.5]],
      valueInputOption: "RAW",
    },
  );
});

Deno.test("serializeRows writes dates as serial numbers", () => {
  assertEquals(serializeRows([[new Date(2026, 10, 2)]]).values, [[46328]]);
});

Deno.test("serializeRows escapes every plain string when a row has a formula", () => {
  assertEquals(
    serializeRows([[
      formula('=HYPERLINK("https://example.com"; "Link")'),
      "=1+1",
      "",
      3,
    ]]),
    {
      values: [[
        '=HYPERLINK("https://example.com"; "Link")',
        "'=1+1",
        "",
        3,
      ]],
      valueInputOption: "USER_ENTERED",
    },
  );
});
