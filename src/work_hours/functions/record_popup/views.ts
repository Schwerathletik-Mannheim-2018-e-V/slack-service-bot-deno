export const recordWorkHoursViewCallbackId = "record_work_hours_modal";

export const BlockIds = {
  description: "work_hours_description",
  date: "work_hours_date",
  hours: "work_hours_hours",
} as const;

export const ActionIds = {
  description: "input_description",
  date: "input_date",
  hours: "input_hours",
} as const;

// deno-lint-ignore no-explicit-any
export function recordWorkHoursModal(today: string): any {
  return {
    type: "modal",
    callback_id: recordWorkHoursViewCallbackId,
    // required for addViewClosedHandler to fire when the user hits "Abbrechen"
    notify_on_close: true,
    title: { type: "plain_text", text: "Arbeitsstunden erfassen" },
    submit: { type: "plain_text", text: "Einreichen" },
    close: { type: "plain_text", text: "Abbrechen" },
    blocks: [
      {
        type: "input",
        block_id: BlockIds.description,
        label: { type: "plain_text", text: "Tätigkeit" },
        element: {
          type: "plain_text_input",
          action_id: ActionIds.description,
          max_length: 200,
          placeholder: { type: "plain_text", text: "Kurzbeschreibung" },
        },
      },
      {
        type: "input",
        block_id: BlockIds.date,
        label: { type: "plain_text", text: "Datum des Arbeitseinsatzes" },
        element: {
          type: "datepicker",
          action_id: ActionIds.date,
          initial_date: today,
        },
        hint: {
          type: "plain_text",
          text: "Höchstens drei Monate zurück, nicht in der Zukunft",
        },
      },
      {
        type: "input",
        block_id: BlockIds.hours,
        label: { type: "plain_text", text: "Stunden" },
        element: {
          type: "plain_text_input",
          action_id: ActionIds.hours,
          placeholder: { type: "plain_text", text: "z. B. 1,5" },
        },
      },
    ],
  };
}
