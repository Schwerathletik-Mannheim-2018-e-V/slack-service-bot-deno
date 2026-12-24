import { RecordWorkHoursPopupFunction } from "./definition.ts";
import { SlackFunction } from "deno-slack-sdk/mod.ts";
import {
  ActionIds,
  BlockIds,
  recordWorkHoursModal,
  recordWorkHoursViewCallbackId,
} from "./views.ts";
import { parseHours, validateDate } from "./validation.ts";
import { assertOk, todayInBerlin } from "../../../shared/util.ts";

export default SlackFunction(
  RecordWorkHoursPopupFunction,
  async ({ inputs, client }) => {
    assertOk(
      await client.views.open({
        trigger_id: inputs.interactivity.interactivity_pointer,
        view: recordWorkHoursModal(todayInBerlin()),
      }),
      "RecordWorkHoursPopupFunction - Error opening popup",
    );

    return { completed: false };
  },
).addViewSubmissionHandler(
  recordWorkHoursViewCallbackId,
  async ({ view, body, client }) => {
    const values = view.state.values;
    const description =
      (values[BlockIds.description]?.[ActionIds.description]?.value as string ??
        "").trim();
    const date = values[BlockIds.date]?.[ActionIds.date]
      ?.selected_date as string;
    const hours = parseHours(
      values[BlockIds.hours]?.[ActionIds.hours]?.value as string ?? "",
    );

    const errors: Record<string, string> = {};
    if (!description) {
      errors[BlockIds.description] = "Bitte die Tätigkeit beschreiben";
    }
    const dateError = validateDate(date, todayInBerlin());
    if (dateError) errors[BlockIds.date] = dateError;
    if (hours === undefined) {
      errors[BlockIds.hours] =
        'Bitte eine Zahl größer als 0 eingeben, nur Ziffern und "," verwenden';
    }

    if (Object.keys(errors).length > 0) {
      return { response_action: "errors", errors };
    }

    assertOk(
      await client.functions.completeSuccess({
        function_execution_id: body.function_data.execution_id,
        outputs: { user: body.user.id, date, hours: hours!, description },
      }),
      "RecordWorkHoursPopupFunction - Error completing execution",
    );

    return {};
  },
).addViewClosedHandler(
  recordWorkHoursViewCallbackId,
  async ({ body, client }) => {
    await client.functions.completeError({
      function_execution_id: body.function_data.execution_id,
      error: "Arbeitsstunden erfassen abgebrochen",
    });
  },
);
