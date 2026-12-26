import { DefineFunction, Schema } from "deno-slack-sdk/mod.ts";

/**
 * Custom function that appends an (approved) work assignment to
 * "Arbeitseinsätze <year>", creating the year's sheets if needed.
 */
export const SaveWorkHoursFunction = DefineFunction({
  callback_id: "work_hours_save",
  title: "Arbeitsstunden speichern",
  description: "Speichert einen Arbeitseinsatz in der Arbeitsstunden-Tabelle",
  source_file: "src/work_hours/functions/save/mod.ts",
  input_parameters: {
    properties: {
      user: {
        type: Schema.slack.types.user_id,
        title: "Mitglied",
        description: "Mitglied, für das die Stunden gespeichert werden",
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
  output_parameters: {
    properties: {},
    required: [],
  },
});
