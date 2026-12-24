import { assertEquals } from "@std/assert";
import { SlackFunctionTester } from "deno-slack-sdk/mod.ts";
import { stubFetch } from "../../../shared/testing/fetch_stub.ts";
import { createTestGoogleServiceAccountEnv } from "../../../shared/testing/test_google_key.ts";
import { SaveWorkHoursFunction } from "./definition.ts";
import handler from "./mod.ts";

const { createContext } = SlackFunctionTester(SaveWorkHoursFunction);

const inputs = {
  user: "U_MEMBER",
  date: "2026-10-30",
  hours: 2.5,
  description: " Hallenputz ",
};

async function testEnv() {
  return {
    ...(await createTestGoogleServiceAccountEnv()),
    SPREADSHEET_ID_MASTERDATA: "SHEET_ID",
  };
}

function memberRow(slackId: string): string[] {
  const row = Array(16).fill("");
  row[0] = "7";
  row[1] = "Max";
  row[2] = "Mustermann";
  row[15] = slackId;
  return row;
}

Deno.test("appends the entry for the member to the year's sheet", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": {
        sheets: [
          { properties: { sheetId: 1, title: "Arbeitseinsätze 2026" } },
          { properties: { sheetId: 2, title: "Summe Stunden 2026" } },
        ],
      },
      ":append": {},
      "Allg%20Daten": { values: [["header"], memberRow("U_MEMBER")] },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(result.outputs, {});
    const append = stub.calls.find((call) => call.url.includes(":append"));
    // deno-lint-ignore no-explicit-any
    assertEquals((append?.body as any).values, [[
      46325, // 30.10.2026
      "Max Mustermann",
      "Hallenputz",
      2.5,
    ]]);
  } finally {
    stub.restore();
  }
});

Deno.test("fails without writing for an unregistered user", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "Allg%20Daten": { values: [["header"], memberRow("U_OTHER")] },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(typeof result.error, "string");
    assertEquals(
      stub.calls.some((call) => call.url.includes(":append")),
      false,
    );
  } finally {
    stub.restore();
  }
});

Deno.test("rejects hours that aren't positive", async () => {
  const stub = stubFetch({ responses: {} });

  try {
    const result = await handler(
      createContext({ inputs: { ...inputs, hours: 0 }, env: await testEnv() }),
    );

    assertEquals(typeof result.error, "string");
    assertEquals(stub.calls.length, 0);
  } finally {
    stub.restore();
  }
});
