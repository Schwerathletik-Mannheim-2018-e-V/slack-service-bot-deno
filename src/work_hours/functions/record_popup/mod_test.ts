import { assertEquals } from "@std/assert";
import { SlackFunctionTester } from "deno-slack-sdk/mod.ts";
import { stubFetch } from "../../../shared/testing/fetch_stub.ts";
import { todayInBerlin } from "../../../shared/util.ts";
import { RecordWorkHoursPopupFunction } from "./definition.ts";
import { ActionIds, BlockIds, recordWorkHoursViewCallbackId } from "./views.ts";
import handlerModule from "./mod.ts";

const { createContext } = SlackFunctionTester(RecordWorkHoursPopupFunction);

const handler = handlerModule as unknown as {
  // deno-lint-ignore no-explicit-any
  (ctx: any): Promise<any>;
  // deno-lint-ignore no-explicit-any
  viewSubmission: (ctx: any) => Promise<any>;
  // deno-lint-ignore no-explicit-any
  viewClosed: (ctx: any) => Promise<any>;
};

const baseInputs = {
  interactivity: {
    interactivity_pointer: "trigger-1",
    interactor: { id: "U1", secret: "s" },
  },
};

function functionData() {
  return {
    execution_id: "fx1",
    inputs: baseInputs,
    function: { callback_id: "work_hours_record_popup" },
  };
}

function viewSubmissionContext(
  values: { description: string; date: string; hours: string },
) {
  return {
    env: {},
    view: {
      callback_id: recordWorkHoursViewCallbackId,
      state: {
        values: {
          [BlockIds.description]: {
            [ActionIds.description]: { value: values.description },
          },
          [BlockIds.date]: {
            [ActionIds.date]: { selected_date: values.date },
          },
          [BlockIds.hours]: { [ActionIds.hours]: { value: values.hours } },
        },
      },
    },
    body: {
      type: "view_submission",
      user: { id: "U1" },
      function_data: functionData(),
    },
  };
}

Deno.test("opens the popup with today's date preselected and stays open", async () => {
  const stub = stubFetch({
    responses: { "views.open": { ok: true, view: { id: "V1" } } },
  });

  try {
    const result = await handler(createContext({ inputs: baseInputs }));

    assertEquals(result, { completed: false });
    const openCall = stub.calls.find((call) => call.url.includes("views.open"));
    // deno-lint-ignore no-explicit-any
    const view = (openCall?.body as any).view;
    assertEquals(view.blocks[1].element.initial_date, todayInBerlin());
  } finally {
    stub.restore();
  }
});

Deno.test("view submission shows all errors inline", async () => {
  const stub = stubFetch({ responses: {} });

  try {
    const result = await handler.viewSubmission(
      viewSubmissionContext({
        description: " ",
        date: "2999-01-01",
        hours: "zwei",
      }),
    );

    assertEquals(result.response_action, "errors");
    assertEquals(
      Object.keys(result.errors).sort(),
      [
        BlockIds.date,
        BlockIds.description,
        BlockIds.hours,
      ].sort(),
    );
    assertEquals(stub.calls.length, 0);
  } finally {
    stub.restore();
  }
});

Deno.test("view submission completes with user, date, hours and description", async () => {
  const stub = stubFetch({
    responses: { "functions.completeSuccess": { ok: true } },
  });

  try {
    const today = todayInBerlin();
    const result = await handler.viewSubmission(
      viewSubmissionContext({
        description: " Hallenputz ",
        date: today,
        hours: "1,5",
      }),
    );

    assertEquals(result, {});
    const completeCall = stub.calls.find((call) =>
      call.url.includes("functions.completeSuccess")
    );
    // deno-lint-ignore no-explicit-any
    assertEquals((completeCall?.body as any).outputs, {
      user: "U1",
      date: today,
      hours: 1.5,
      description: "Hallenputz",
    });
  } finally {
    stub.restore();
  }
});

Deno.test("closing the popup ends the step with an error", async () => {
  const stub = stubFetch({
    responses: { "functions.completeError": { ok: true } },
  });

  try {
    await handler.viewClosed({
      env: {},
      view: { callback_id: recordWorkHoursViewCallbackId },
      body: {
        type: "view_closed",
        user: { id: "U1" },
        function_data: functionData(),
      },
    });

    const errorCall = stub.calls.find((call) =>
      call.url.includes("functions.completeError")
    );
    assertEquals(
      // deno-lint-ignore no-explicit-any
      (errorCall?.body as any).error,
      "Arbeitsstunden erfassen abgebrochen",
    );
  } finally {
    stub.restore();
  }
});
