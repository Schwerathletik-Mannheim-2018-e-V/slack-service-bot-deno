import { DefineFunction, Schema } from "deno-slack-sdk/mod.ts";

/**
 * Custom function that sends a member their work hours of a year as a DM,
 * optionally with every single assignment as a table. Sends the message
 * itself because a table block can't be handed to a "Send a message" step.
 */
export const ShowWorkHoursFunction = DefineFunction({
  callback_id: "work_hours_show",
  title: "Arbeitsstunden anzeigen",
  description:
    "Schickt dem Mitglied seine geleisteten Arbeitsstunden als Direktnachricht",
  source_file: "src/work_hours/functions/show/mod.ts",
  input_parameters: {
    properties: {
      user: {
        type: Schema.slack.types.user_id,
        title: "Mitglied",
        description: "Mitglied, das seine Stunden sehen möchte",
      },
      year: {
        type: Schema.types.number,
        title: "Jahr",
        description: "Leer für das aktuelle Jahr",
      },
      details: {
        type: Schema.types.string,
        title: "Details",
        description:
          "Alle Arbeitseinsätze als Tabelle mitschicken, z. B. Checkbox aus einem Formular (leer = nur Summe)",
      },
    },
    required: ["user"],
  },
  output_parameters: {
    properties: {
      workedHours: { type: Schema.types.number, title: "Geleistete Stunden" },
      remainingHours: {
        type: Schema.types.number,
        title: "Offene Stunden",
        description: "0, sobald das Soll erfüllt ist",
      },
    },
    required: ["workedHours", "remainingHours"],
  },
});
