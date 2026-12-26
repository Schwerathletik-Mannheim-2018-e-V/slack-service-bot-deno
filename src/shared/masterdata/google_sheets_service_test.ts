import { assertEquals, assertThrows } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { stubFetch } from "../testing/fetch_stub.ts";
import { createTestGoogleServiceAccountEnv } from "../testing/test_google_key.ts";
import {
  createGoogleSheetsMasterdataService,
} from "./google_sheets_service.ts";
import type { User } from "./types.ts";
import { buildVCard } from "./util.ts";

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
  fields: { id?: number; email: string; slackId?: string; leaveDate?: string },
): string[] {
  const row = Array(16).fill("");
  row[0] = String(fields.id ?? 1);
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

/** A member who left and joined again has two rows, the old one comes first */
function rejoinedRows(slackIds: { left?: string; active?: string }) {
  const email = "max@example.com";
  return {
    values: [
      ["header"],
      memberRow({
        id: 1,
        email,
        slackId: slackIds.left,
        leaveDate: "31.12.2020",
      }),
      memberRow({ id: 2, email, slackId: slackIds.active }),
    ],
  };
}

Deno.test("a rejoined member is found by their active row", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": rejoinedRows({ left: "U1", active: "U1" }),
    },
  });

  try {
    const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");
    const ids = { slackId: "U1" };

    assertEquals((await service.getUserFromId(ids))?.id, 2);
    assertEquals((await service.getUserContactCardFromId(ids))?.id, 2);
    assertEquals((await service.getUserFromEmail("max@example.com"))?.id, 2);
  } finally {
    stub.restore();
  }
});

Deno.test("linkSlackIdByEmail skips the old row of a rejoined member", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": rejoinedRows({}),
    },
  });

  try {
    const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");
    const user = await service.linkSlackIdByEmail("max@example.com", "U1");

    assertEquals(user?.id, 2);
    const updateCall = stub.calls.find((call) => call.method === "PUT");
    assertEquals(updateCall?.url.includes("P3"), true);
  } finally {
    stub.restore();
  }
});

Deno.test("linkSlackIdByEmail links nobody if active members share the email", async () => {
  const env = await createTestGoogleServiceAccountEnv();
  const email = "family@example.com";
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": {
        values: [
          ["header"],
          memberRow({ id: 1, email }),
          memberRow({ id: 2, email }),
        ],
      },
    },
  });

  try {
    const service = createGoogleSheetsMasterdataService(env, "SHEET_ID");

    assertEquals(await service.linkSlackIdByEmail(email, "U1"), undefined);
    assertEquals(stub.calls.some((call) => call.method === "PUT"), false);
  } finally {
    stub.restore();
  }
});

function isActive(leaveDate: string): boolean {
  const user = { firstname: "Max", lastname: "Mustermann", leaveDate } as User;
  return createGoogleSheetsMasterdataService({}, "SHEET_ID").isActive(user);
}

Deno.test("isActive counts the last day as active, in German time", () => {
  // 01.01.2027, 00:30 in Berlin
  const time = new FakeTime("2026-12-31T23:30:00Z");

  try {
    assertEquals(isActive(""), true);
    assertEquals(isActive("31.12.2026"), false);
    assertEquals(isActive("01.01.2027"), true);
    assertEquals(isActive("1.1.2027"), true);
    assertEquals(isActive("2027-01-02"), true);
  } finally {
    time.restore();
  }
});

Deno.test("isActive names the member whose leave date is unreadable", () => {
  // a date cell without date format shows its serial number
  for (const leaveDate of ["72686", "31.12.99"]) {
    const error = assertThrows(() => isActive(leaveDate), Error);
    assertEquals(error.message.includes(leaveDate), true);
    assertEquals(error.message.includes("Max Mustermann"), true);
  }
});
