import { assertEquals } from "@std/assert";
import { stubFetch } from "../testing/fetch_stub.ts";
import { createTestGoogleServiceAccountEnv } from "../testing/test_google_key.ts";
import {
  createGoogleSheetsMasterdataService,
  formatGermanDate,
  parseGermanDate,
} from "./google_sheets_service.ts";
import { buildVCard } from "./util.ts";

Deno.test("parseGermanDate reads a DD.MM.YYYY string into the matching Date", () => {
  const date = parseGermanDate("28.07.2026");
  assertEquals(date.getFullYear(), 2026);
  assertEquals(date.getMonth(), 6); // 0-indexed: July
  assertEquals(date.getDate(), 28);
});

Deno.test("formatGermanDate is the inverse of parseGermanDate for a fixed date", () => {
  const formatted = formatGermanDate(new Date(2026, 6, 28, 12, 0, 0));
  assertEquals(formatted, "28.07.2026");
});

Deno.test("getUserFromId reads a user by row index from the Allg Daten sheet", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": {
        values: [
          ["ID", "Vorname", "Nachname"],
          [
            "1",
            "Max",
            "Mustermann",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "U1",
          ],
        ],
      },
    },
  });

  try {
    const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");
    const user = await service.getUserFromId({ id: 1 });

    assertEquals(user?.firstname, "Max");
    assertEquals(user?.lastname, "Mustermann");
    assertEquals(user?.id, 1);
  } finally {
    stub.restore();
  }
});

Deno.test("getUserContactCardFromId attaches the user's vCard", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const row = Array(16).fill("");
  row[0] = "1";
  row[1] = "Max";
  row[2] = "Mustermann";
  row[9] = "max@example.com";
  row[14] = "'+491701234567";
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [["header"], row] },
    },
  });

  try {
    const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");
    const contactCard = await service.getUserContactCardFromId({ id: 1 });

    assertEquals(contactCard?.firstname, "Max");
    assertEquals(
      contactCard?.vCardContent,
      buildVCard({
        firstname: "Max",
        lastname: "Mustermann",
        email: "max@example.com",
        phone: "'+491701234567",
      }),
    );
  } finally {
    stub.restore();
  }
});

Deno.test("saveLeaveDate writes the leave date as a real date (RAW) for the resolved row", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [] },
    },
  });

  try {
    const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");
    await service.saveLeaveDate({ id: 5 }, "01.09.2026");

    const updateCall = stub.calls.find((call) => call.method === "PUT");
    assertEquals(updateCall?.url.includes("Allg%20Daten"), true);
    // leaveDate is column E (5th), row 6 (id 5 + header)
    assertEquals(updateCall?.url.includes("E6"), true);
    assertEquals(updateCall?.url.includes("valueInputOption=RAW"), true);
    // 01.09.2026 as Sheets date serial number
    // deno-lint-ignore no-explicit-any
    assertEquals((updateCall?.body as any).values, [[46266]]);
  } finally {
    stub.restore();
  }
});

function memberRow(
  fields: { email: string; slackId?: string; leaveDate?: string },
): string[] {
  const row = Array(16).fill("");
  row[0] = "1";
  row[1] = "Max";
  row[2] = "Mustermann";
  row[4] = fields.leaveDate ?? "";
  row[9] = fields.email;
  row[15] = fields.slackId ?? "";
  return row;
}

Deno.test("linkSlackIdByEmail matches the email case-insensitively and saves the slack id", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": {
        values: [["header"], memberRow({ email: " Max@Example.com" })],
      },
    },
  });

  try {
    const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");
    const user = await service.linkSlackIdByEmail("max@example.com", "U_NEW");

    assertEquals(user?.slackId, "U_NEW");
    const updateCall = stub.calls.find((call) => call.method === "PUT");
    // slackId is column P, row 2 (id 1 + header)
    assertEquals(updateCall?.url.includes("P2"), true);
    // deno-lint-ignore no-explicit-any
    assertEquals((updateCall?.body as any).values, [["U_NEW"]]);
  } finally {
    stub.restore();
  }
});

for (
  const [name, row] of [
    ["already linked", memberRow({ email: "max@example.com", slackId: "U1" })],
    ["left", memberRow({ email: "max@example.com", leaveDate: "01.01.2020" })],
  ] as const
) {
  Deno.test(`linkSlackIdByEmail never links a member that is ${name}`, async () => {
    const env = await createTestGoogleServiceAccountEnv();
    const stub = stubFetch({
      responses: {
        "oauth2.googleapis.com/token": { access_token: "t" },
        "sheets.googleapis.com": { values: [["header"], row] },
      },
    });

    try {
      const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");
      const user = await service.linkSlackIdByEmail(
        "max@example.com",
        "U_NEW",
      );

      assertEquals(user, undefined);
      assertEquals(stub.calls.some((call) => call.method === "PUT"), false);
    } finally {
      stub.restore();
    }
  });
}
