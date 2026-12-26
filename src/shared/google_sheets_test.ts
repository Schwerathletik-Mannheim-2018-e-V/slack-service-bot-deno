import { assertEquals, assertThrows } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import {
  convertNumberToColumn,
  parseSheetDate,
  serializeRows,
  SheetsClient,
  toSheetDate,
} from "./google_sheets.ts";
import { stubFetch } from "./testing/fetch_stub.ts";
import { createTestGoogleServiceAccountEnv } from "./testing/test_google_key.ts";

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

Deno.test("serializeRows leaves text and numbers untouched", () => {
  assertEquals(
    serializeRows([["=IMPORTRANGE(1)", "+491701234567", "0621", 2.5]]),
    [["=IMPORTRANGE(1)", "+491701234567", "0621", 2.5]],
  );
});

Deno.test("serializeRows writes dates as serial numbers", () => {
  assertEquals(serializeRows([[new Date(2026, 10, 2)]]), [[46328]]);
});

Deno.test("clients of the same account share one access token, other accounts don't", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const otherEnv = await createTestGoogleServiceAccountEnv();
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [] },
    },
  });
  const tokenCalls = () =>
    stub.calls.filter((call) => call.url.includes("oauth2")).length;

  try {
    await new SheetsClient(env).getCells("SHEET_ID", "A1");
    await new SheetsClient(env).getCells("SHEET_ID", "A1");
    assertEquals(tokenCalls(), 1);

    await new SheetsClient(otherEnv).getCells("SHEET_ID", "A1");
    assertEquals(tokenCalls(), 2);
  } finally {
    stub.restore();
  }
});

Deno.test("an expired access token is renewed", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [] },
    },
  });
  const time = new FakeTime();

  try {
    await new SheetsClient(env).getCells("SHEET_ID", "A1");
    time.tick(56 * 60 * 1000);
    await new SheetsClient(env).getCells("SHEET_ID", "A1");

    assertEquals(
      stub.calls.filter((call) => call.url.includes("oauth2")).length,
      2,
    );
  } finally {
    time.restore();
    stub.restore();
  }
});
