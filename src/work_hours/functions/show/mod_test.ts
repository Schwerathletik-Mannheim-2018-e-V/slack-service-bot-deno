import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { SlackFunctionTester } from "deno-slack-sdk/mod.ts";
import { stubFetch } from "../../../shared/testing/fetch_stub.ts";
import { createTestGoogleServiceAccountEnv } from "../../../shared/testing/test_google_key.ts";
import { ShowWorkHoursFunction } from "./definition.ts";
import handler, { wantsDetails } from "./mod.ts";

const { createContext } = SlackFunctionTester(ShowWorkHoursFunction);

async function testEnv() {
  return {
    ...(await createTestGoogleServiceAccountEnv()),
    SPREADSHEET_ID_MASTERDATA: "SHEET_ID",
  };
}

function memberRow(): string[] {
  const row = Array(16).fill("");
  row[0] = "7";
  row[1] = "Max";
  row[2] = "Mustermann";
  row[15] = "U_MEMBER";
  return row;
}

function sheetResponses() {
  return {
    "oauth2.googleapis.com/token": { access_token: "t" },
    "fields=": {
      sheets: [
        { properties: { sheetId: 1, title: "Arbeitseinsätze 2025" } },
        { properties: { sheetId: 2, title: "Summe Stunden 2025" } },
      ],
    },
    "Allg%20Daten": { values: [["header"], memberRow()] },
    "Summe%20Stunden%202025": {
      values: [["Name"], ["Max Mustermann", "10", "4", "6"]],
    },
    "Arbeitseins%C3%A4tze%202025": {
      values: [["Datum"], ["01.03.2025", "Max Mustermann", "Hallenputz", "4"]],
    },
    "chat.postMessage": { ok: true },
  };
}

Deno.test("DMs the member their hours with a details table", async () => {
  const stub = stubFetch({ responses: sheetResponses() });

  try {
    const result = await handler(
      createContext({
        inputs: { user: "U_MEMBER", year: 2025, details: "Ja" },
        env: await testEnv(),
      }),
    );

    assertEquals(result.outputs, { workedHours: 4, remainingHours: 6 });
    const dm = stub.calls.find((call) => call.url.includes("chat.postMessage"));
    // deno-lint-ignore no-explicit-any
    const body = dm?.body as any;
    assertEquals(body.channel, "U_MEMBER");
    assertEquals(body.blocks.at(-1).type, "table");
  } finally {
    stub.restore();
  }
});

Deno.test("an invalid year is explained to the member and fails the step", async () => {
  const stub = stubFetch({ responses: sheetResponses() });

  try {
    const result = await handler(
      createContext({
        inputs: { user: "U_MEMBER", year: 2019 },
        env: await testEnv(),
      }),
    );

    assertEquals(typeof result.error, "string");
    const dm = stub.calls.find((call) => call.url.includes("chat.postMessage"));
    // deno-lint-ignore no-explicit-any
    assertEquals((dm?.body as any).text, result.error);
    assertEquals(
      stub.calls.some((call) => call.url.includes("sheets.googleapis.com")),
      false,
    );
  } finally {
    stub.restore();
  }
});

Deno.test("the default year is the German one, also while it's still last year in UTC", async () => {
  const env = await testEnv();
  const stub = stubFetch({
    responses: {
      ...sheetResponses(),
      "fields=": {
        sheets: [
          { properties: { sheetId: 1, title: "Arbeitseinsätze 2027" } },
          { properties: { sheetId: 2, title: "Summe Stunden 2027" } },
        ],
      },
      "Summe%20Stunden%202027": {
        values: [["ID"], ["7", "Max Mustermann", "10", "0", "10"]],
      },
    },
  });
  // 01.01.2027, 00:30 in Berlin
  const time = new FakeTime("2026-12-31T23:30:00Z");

  try {
    const result = await handler(
      createContext({ inputs: { user: "U_MEMBER" }, env }),
    );

    assertEquals(result.outputs, { workedHours: 0, remainingHours: 10 });
  } finally {
    time.restore();
    stub.restore();
  }
});

Deno.test("a past year without sheets is explained to the member", async () => {
  const stub = stubFetch({ responses: sheetResponses() });

  try {
    const result = await handler(
      createContext({
        inputs: { user: "U_MEMBER", year: 2023 },
        env: await testEnv(),
      }),
    );

    assertEquals(
      result.error,
      "Deine Arbeitsstunden für 2023 konnten nicht angezeigt werden: Für 2023 gibt es keine Arbeitsstunden-Tabelle",
    );
  } finally {
    stub.restore();
  }
});

Deno.test("wantsDetails is yes for any non-empty value", () => {
  assertEquals(wantsDetails("Details"), true);
  assertEquals(wantsDetails(""), false);
  assertEquals(wantsDetails("  "), false);
  assertEquals(wantsDetails(undefined), false);
});
