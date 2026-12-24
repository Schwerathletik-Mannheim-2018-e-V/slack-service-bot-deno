import { DefineFunction, Schema } from "deno-slack-sdk/mod.ts";

/**
 * Custom function that opens a popup to record a work assignment and
 * validates it right there (date not in the future and at most three
 * months back, hours a positive number). Saves nothing itself - the
 * entry is meant to go through the Approver step and then
 * SaveWorkHoursFunction.
 */
export const RecordWorkHoursPopupFunction = DefineFunction({
  callback_id: "work_hours_record_popup",
  title: "Arbeitsstunden erfassen",
  description:
    "Öffnet ein Popup zum Erfassen eines Arbeitseinsatzes und prüft die Eingaben",
  source_file: "src/work_hours/functions/record_popup/mod.ts",
  input_parameters: {
    properties: {
      interactivity: {
        type: Schema.slack.types.interactivity,
        title: "Interaktivität",
        description: "Interactivity-Kontext zum Öffnen des Popups",
      },
    },
    required: ["interactivity"],
  },
  output_parameters: {
    properties: {
      user: {
        type: Schema.slack.types.user_id,
        title: "Mitglied",
        description: "Wer die Stunden erfasst hat",
      },
      date: {
        type: Schema.slack.types.date,
        title: "Datum",
        description: "Datum des Arbeitseinsatzes",
      },
      hours: { type: Schema.types.number, title: "Stunden" },
      description: { type: Schema.types.string, title: "Tätigkeit" },
    },
    required: ["user", "date", "hours", "description"],
  },
});
