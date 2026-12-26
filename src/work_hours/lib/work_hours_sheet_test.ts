import { assertEquals, assertRejects } from "@std/assert";
import { stubFetch } from "../../shared/testing/fetch_stub.ts";
import { createTestGoogleServiceAccountEnv } from "../../shared/testing/test_google_key.ts";
import {
  createWorkHoursSheet,
  NoWorkHoursSheetError,
  parseSheetNumber,
} from "./work_hours_sheet.ts";

const member = { id: 7, firstname: "Max", lastname: "Mustermann" };

async function testEnv() {
  return {
    ...(await createTestGoogleServiceAccountEnv()),
    SPREADSHEET_ID_MASTERDATA: "SHEET_ID",
  };
}

function sheetList(...titles: string[]) {
  return {
    sheets: titles.map((title, index) => ({
      properties: { sheetId: index + 1, title },
    })),
  };
}

const summary2026 = "Summe%20Stunden%202026";
const entries2026 = "Arbeitseins%C3%A4tze%202026";

Deno.test("parseSheetNumber reads German decimals", () => {
  assertEquals(parseSheetNumber("12,5"), 12.5);
  assertEquals(parseSheetNumber("3"), 3);
  assertEquals(parseSheetNumber(""), 0);
});

Deno.test("getSummary matches by name up to 2026 and reads the entries", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2026", "Summe Stunden 2026"),
      [summary2026]: {
        values: [
          ["Name", "Zu leisten (h)", "Geleistet", "Differenz"],
          ["Erika Muster", "10", "1", "9"],
          ["Max Mustermann", "10", "12,5", "-2,5"],
        ],
      },
      [entries2026]: {
        values: [
          ["Datum", "Mitglied", "Arbeitseinsatz", "geleistete Stunden"],
          ["01.03.2026", "Max Mustermann", "Hallenputz", "2,5"],
          ["02.03.2026", "Erika Muster", "Kasse", "1"],
          ["05.04.2026", "Max Mustermann", "Wettkampf", "10"],
        ],
      },
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv(), {
      now: () => new Date(2026, 10, 2),
    });
    const result = await sheet.getSummary(member, 2026, true);

    assertEquals(result, {
      workedHours: 12.5,
      // negative difference: target reached
      remainingHours: 0,
      entries: [
        { date: "01.03.2026", hours: "2,5", description: "Hallenputz" },
        { date: "05.04.2026", hours: "10", description: "Wettkampf" },
      ],
    });
  } finally {
    stub.restore();
  }
});

Deno.test("getSummary matches by member ID from 2027 on", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2027", "Summe Stunden 2027"),
      "Summe%20Stunden%202027": {
        values: [
          ["ID", "Name", "Zu leisten (h)", "Geleistet", "Differenz"],
          ["7", "Max Neuname", "10", "4", "6"],
        ],
      },
      "Arbeitseins%C3%A4tze%202027": {
        values: [
          ["Datum", "ID", "Name", "Arbeitseinsatz", "Stunden"],
          ["10.01.2027", "7", "Max Mustermann", "Hallenputz", "4"],
          ["11.01.2027", "17", "Max Mustermann", "Kasse", "1"],
        ],
      },
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv(), {
      now: () => new Date(2027, 0, 15),
    });
    const result = await sheet.getSummary(member, 2027, true);

    assertEquals(result.workedHours, 4);
    assertEquals(result.remainingHours, 6);
    assertEquals(result.entries, [
      { date: "10.01.2027", hours: "4", description: "Hallenputz" },
    ]);
  } finally {
    stub.restore();
  }
});

Deno.test("getSummary retries while the sheet is loading, then gives up", async () => {
  const loadingRow = [
    "Max Mustermann",
    "Wird geladen...",
    "0",
    "Wird geladen...",
  ];
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2026", "Summe Stunden 2026"),
      [summary2026]: { values: [["Name"], loadingRow] },
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv(), {
      retryDelayMs: 0,
      now: () => new Date(2026, 10, 2),
    });
    await assertRejects(() => sheet.getSummary(member, 2026, false));

    assertEquals(
      stub.calls.filter((call) => call.url.includes(summary2026)).length,
      5,
    );
  } finally {
    stub.restore();
  }
});

Deno.test("getSummary returns once the formula has loaded", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2026", "Summe Stunden 2026"),
      [summary2026]: [
        { values: [["Name"], ["Max Mustermann", "", "3", "Wird geladen..."]] },
        { values: [["Name"], ["Max Mustermann", "10", "3", "7"]] },
      ],
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv(), {
      retryDelayMs: 0,
      now: () => new Date(2026, 10, 2),
    });
    const result = await sheet.getSummary(member, 2026, false);

    assertEquals(result.remainingHours, 7);
  } finally {
    stub.restore();
  }
});

Deno.test("getSummary doesn't create sheets for a past year without data", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2026", "Summe Stunden 2026"),
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv(), {
      now: () => new Date(2026, 10, 2),
    });
    await assertRejects(
      () => sheet.getSummary(member, 2023, false),
      NoWorkHoursSheetError,
    );
    assertEquals(
      stub.calls.some((call) =>
        call.method === "POST" && call.url.includes("sheets.googleapis.com")
      ),
      false,
    );
  } finally {
    stub.restore();
  }
});

Deno.test("saveEntry appends date, name, text and hours as RAW up to 2026", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2026", "Summe Stunden 2026"),
      ":append": {},
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv());
    await sheet.saveEntry(member, {
      date: new Date(2026, 10, 2),
      hours: 1.5,
      description: '=IMPORTRANGE("x")',
    });

    const append = stub.calls.find((call) => call.url.includes(":append"))!;
    assertEquals(append.url.includes(`${entries2026}'!A%3AD`), true);
    assertEquals(append.url.includes("valueInputOption=RAW"), true);
    // deno-lint-ignore no-explicit-any
    assertEquals((append.body as any).values, [[
      46328,
      "Max Mustermann",
      '=IMPORTRANGE("x")',
      1.5,
    ]]);
  } finally {
    stub.restore();
  }
});

Deno.test("saveEntry writes the member ID from 2027 on", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2027", "Summe Stunden 2027"),
      ":append": {},
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv());
    await sheet.saveEntry(member, {
      date: new Date(2027, 0, 10),
      hours: 2,
      description: "Hallenputz",
    });

    const append = stub.calls.find((call) => call.url.includes(":append"))!;
    assertEquals(append.url.includes("A%3AE"), true);
    // deno-lint-ignore no-explicit-any
    assertEquals((append.body as any).values[0].slice(1), [
      7,
      "Max Mustermann",
      "Hallenputz",
      2,
    ]);
  } finally {
    stub.restore();
  }
});

Deno.test("a missing year is copied from the previous one under a temporary name", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2028", "Summe Stunden 2028"),
      ":batchUpdate": {
        replies: [{ duplicateSheet: { properties: { sheetId: 99 } } }],
      },
      ":clear": {},
      "!1%3A1": {
        values: [["ID", "Name", "", "", "", "", "", "", "Jahr", "2028"]],
      },
      "valueInputOption": {},
      ":append": {},
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv());
    await sheet.saveEntry(member, {
      date: new Date(2029, 0, 2),
      hours: 1,
      description: "Hallenputz",
    });

    const batchBodies = stub.calls
      .filter((call) => call.url.includes(":batchUpdate"))
      // deno-lint-ignore no-explicit-any
      .map((call) => (call.body as any).requests[0]);
    assertEquals(batchBodies.length, 4);
    assertEquals(batchBodies[0].duplicateSheet.sourceSheetId, 1);
    assertEquals(
      batchBodies[0].duplicateSheet.newSheetName.startsWith(
        "Arbeitseinsätze 2029 (wird angelegt",
      ),
      true,
    );
    assertEquals(
      batchBodies[1].updateSheetProperties.properties.title,
      "Arbeitseinsätze 2029",
    );
    assertEquals(
      batchBodies[3].updateSheetProperties.properties.title,
      "Summe Stunden 2029",
    );

    // entries cleared below the header, year written right of "Jahr"
    const clear = stub.calls.find((call) => call.url.includes(":clear"))!;
    assertEquals(decodeURIComponent(clear.url).includes("!A2:E"), true);
    const yearWrite = stub.calls.find((call) =>
      call.method === "PUT" && decodeURIComponent(call.url).includes("!J1")
    );
    // deno-lint-ignore no-explicit-any
    assertEquals((yearWrite?.body as any).values, [[2029]]);
  } finally {
    stub.restore();
  }
});

Deno.test("2027 is never copied from the old layout", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2026", "Summe Stunden 2026"),
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv());
    await assertRejects(() =>
      sheet.saveEntry(member, {
        date: new Date(2027, 0, 2),
        hours: 1,
        description: "Hallenputz",
      })
    );
    assertEquals(
      stub.calls.some((call) =>
        call.method === "POST" && call.url.includes("sheets.googleapis.com")
      ),
      false,
    );
  } finally {
    stub.restore();
  }
});

Deno.test("if another run created the year meanwhile, the own copy is deleted", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": [
        sheetList("Arbeitseinsätze 2028", "Summe Stunden 2028"),
        sheetList(
          "Arbeitseinsätze 2028",
          "Summe Stunden 2028",
          "Arbeitseinsätze 2029",
          "Summe Stunden 2029",
        ),
      ],
      ":batchUpdate": [
        { replies: [{ duplicateSheet: { properties: { sheetId: 99 } } }] },
        { __status: 400, body: { error: { message: "already exists" } } },
        { replies: [{}] },
      ],
      ":clear": {},
      ":append": {},
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv());
    await sheet.saveEntry(member, {
      date: new Date(2029, 0, 2),
      hours: 1,
      description: "Hallenputz",
    });

    const requests = stub.calls
      .filter((call) => call.url.includes(":batchUpdate"))
      // deno-lint-ignore no-explicit-any
      .map((call) => (call.body as any).requests[0]);
    assertEquals(requests[2], { deleteSheet: { sheetId: 99 } });
    assertEquals(stub.calls.some((call) => call.url.includes(":append")), true);
  } finally {
    stub.restore();
  }
});

Deno.test("getSummary creates the German current year, also while it's still last year in UTC", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": sheetList("Arbeitseinsätze 2028", "Summe Stunden 2028"),
      ":batchUpdate": {
        replies: [{ duplicateSheet: { properties: { sheetId: 99 } } }],
      },
      ":clear": {},
      "!1%3A1": { values: [["ID", "Jahr", "2028"]] },
      "valueInputOption": {},
      "Summe%20Stunden%202029": {
        values: [["ID"], ["7", "Max Mustermann", "10", "0", "10"]],
      },
    },
  });

  try {
    const sheet = createWorkHoursSheet(await testEnv(), {
      // 01.01.2029, 00:30 in Berlin
      now: () => new Date("2028-12-31T23:30:00Z"),
    });
    const result = await sheet.getSummary(member, 2029, false);

    assertEquals(result.remainingHours, 10);
  } finally {
    stub.restore();
  }
});

for (
  const [name, titlesAfterFailure] of [
    ["works", sheetList("Arbeitseinsätze 2028", "Summe Stunden 2028")],
    ["fails too", { __status: 500, body: { error: { message: "titles" } } }],
  ] as const
) {
  Deno.test(`a failed cleanup keeps the real error if the following lookup ${name}`, async () => {
    const stub = stubFetch({
      responses: {
        "oauth2.googleapis.com/token": { access_token: "t" },
        "fields=": [
          sheetList("Arbeitseinsätze 2028", "Summe Stunden 2028"),
          titlesAfterFailure,
        ],
        ":batchUpdate": [
          { replies: [{ duplicateSheet: { properties: { sheetId: 99 } } }] },
          { __status: 500, body: { error: { message: "delete failed" } } },
        ],
        ":clear": { __status: 500, body: { error: { message: "real error" } } },
      },
    });
    const logged: string[] = [];
    const originalError = console.error;
    console.error = (message: string) => logged.push(message);

    try {
      const sheet = createWorkHoursSheet(await testEnv());
      await assertRejects(
        () =>
          sheet.saveEntry(member, {
            date: new Date(2029, 0, 2),
            hours: 1,
            description: "Hallenputz",
          }),
        Error,
        "real error",
      );

      // the log names the leftover sheet, so it can be deleted by hand
      assertEquals(logged.length, 1);
      assertEquals(
        logged[0].includes("Arbeitseinsätze 2029 (wird angelegt"),
        true,
      );
    } finally {
      console.error = originalError;
      stub.restore();
    }
  });
}

Deno.test("a failed cleanup doesn't matter if another run created the year", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "fields=": [
        sheetList("Arbeitseinsätze 2028", "Summe Stunden 2028"),
        sheetList("Arbeitseinsätze 2029", "Summe Stunden 2029"),
      ],
      ":batchUpdate": [
        { replies: [{ duplicateSheet: { properties: { sheetId: 99 } } }] },
        { __status: 400, body: { error: { message: "already exists" } } },
        { __status: 500, body: { error: { message: "delete failed" } } },
      ],
      ":clear": {},
      ":append": {},
    },
  });
  const originalError = console.error;
  console.error = () => {};

  try {
    const sheet = createWorkHoursSheet(await testEnv());
    await sheet.saveEntry(member, {
      date: new Date(2029, 0, 2),
      hours: 1,
      description: "Hallenputz",
    });

    assertEquals(stub.calls.some((call) => call.url.includes(":append")), true);
  } finally {
    console.error = originalError;
    stub.restore();
  }
});
