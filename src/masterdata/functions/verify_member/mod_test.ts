import { assertEquals } from "@std/assert";
import { SlackFunctionTester } from "deno-slack-sdk/mod.ts";
import { stubFetch } from "../../../shared/testing/fetch_stub.ts";
import { createTestGoogleServiceAccountEnv } from "../../../shared/testing/test_google_key.ts";
import { VerifyMemberFunction } from "./definition.ts";
import handler, { NotRegisteredMessage } from "./mod.ts";

const { createContext } = SlackFunctionTester(VerifyMemberFunction);

const inputs = { user: "U_MEMBER", adminChannel: "C_ADMIN" };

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
  row[9] = "max@example.com";
  row[15] = slackId;
  return row;
}

Deno.test("returns the member for a linked slack id without asking Slack", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": {
        values: [["header"], memberRow("U_MEMBER")],
      },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(result.outputs, {
      memberId: 7,
      firstname: "Max",
      lastname: "Mustermann",
    });
    assertEquals(stub.calls.some((call) => call.url.includes("slack")), false);
  } finally {
    stub.restore();
  }
});

Deno.test("links an unlinked member via the slack email and tells the admins", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [["header"], memberRow("")] },
      "users.info": {
        ok: true,
        user: { profile: { email: "MAX@example.com" } },
      },
      "chat.postMessage": { ok: true },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(result.outputs?.memberId, 7);
    const linkCall = stub.calls.find((call) => call.method === "PUT");
    // deno-lint-ignore no-explicit-any
    assertEquals((linkCall?.body as any).values, [["U_MEMBER"]]);

    const notice = stub.calls.find((call) =>
      call.url.includes("chat.postMessage")
    );
    // deno-lint-ignore no-explicit-any
    const body = notice?.body as any;
    assertEquals(body.channel, "C_ADMIN");
    assertEquals(body.text.includes("Max Mustermann"), true);
  } finally {
    stub.restore();
  }
});

Deno.test("a failed admin notice still returns the linked member", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [["header"], memberRow("")] },
      "users.info": {
        ok: true,
        user: { profile: { email: "max@example.com" } },
      },
      "chat.postMessage": { ok: false, error: "channel_not_found" },
      "conversations.info": { ok: false, error: "channel_not_found" },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(result.outputs?.memberId, 7);
  } finally {
    stub.restore();
  }
});

Deno.test("DMs the user to contact the board and fails when no member matches", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [["header"], memberRow("U_OTHER")] },
      "users.info": {
        ok: true,
        user: { profile: { email: "max@example.com" } },
      },
      "chat.postMessage": { ok: true },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(typeof result.error, "string");
    assertEquals(stub.calls.some((call) => call.method === "PUT"), false);

    const dm = stub.calls.find((call) => call.url.includes("chat.postMessage"));
    // deno-lint-ignore no-explicit-any
    assertEquals((dm?.body as any).channel, "U_MEMBER");
    // deno-lint-ignore no-explicit-any
    assertEquals((dm?.body as any).text, NotRegisteredMessage);
  } finally {
    stub.restore();
  }
});

Deno.test("a failed Slack lookup is reported as such, not as a missing registration", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [["header"], memberRow("")] },
      "users.info": { ok: false, error: "internal_error" },
      "chat.postMessage": { ok: true },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(result.error?.includes("internal_error"), true);
    assertEquals(
      stub.calls.some((call) => call.url.includes("chat.postMessage")),
      false,
    );
  } finally {
    stub.restore();
  }
});

function leftRow(): string[] {
  const row = memberRow("U_MEMBER");
  row[4] = "31.12.2020";
  return row;
}

Deno.test("a rejoined member is moved from the old row to the new one", async () => {
  const newRow = memberRow("");
  newRow[0] = "8";
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [["header"], leftRow(), newRow] },
      "users.info": {
        ok: true,
        user: { profile: { email: "max@example.com" } },
      },
      "chat.postMessage": { ok: true },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(result.outputs?.memberId, 8);
    const linkCall = stub.calls.find((call) => call.method === "PUT");
    // id 8 + header
    assertEquals(linkCall?.url.includes("P9"), true);
  } finally {
    stub.restore();
  }
});

Deno.test("a member who left but has no new row still passes", async () => {
  const stub = stubFetch({
    responses: {
      "oauth2.googleapis.com/token": { access_token: "t" },
      "sheets.googleapis.com": { values: [["header"], leftRow()] },
      "users.info": {
        ok: true,
        user: { profile: { email: "max@example.com" } },
      },
    },
  });

  try {
    const result = await handler(
      createContext({ inputs, env: await testEnv() }),
    );

    assertEquals(result.outputs?.memberId, 7);
    assertEquals(stub.calls.some((call) => call.method === "PUT"), false);
  } finally {
    stub.restore();
  }
});
