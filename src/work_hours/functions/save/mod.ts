import { SaveWorkHoursFunction } from "./definition.ts";
import { SlackFunction } from "deno-slack-sdk/mod.ts";
import { getMasterdataService } from "../../../shared/masterdata/service.ts";
import { parseSheetDate } from "../../../shared/google_sheets.ts";
import { errorMessage } from "../../../shared/util.ts";
import { createWorkHoursSheet } from "../../lib/work_hours_sheet.ts";

export default SlackFunction(
  SaveWorkHoursFunction,
  async ({ inputs, env }) => {
    try {
      if (!(inputs.hours > 0)) {
        throw new Error(`${inputs.hours} ist keine gültige Stundenzahl`);
      }

      const member = await getMasterdataService(env).getUserFromId({
        slackId: inputs.user,
      });
      if (!member) {
        throw new Error(
          `<@${inputs.user}> ist nicht als Mitglied registriert`,
        );
      }

      await createWorkHoursSheet(env).saveEntry(member, {
        date: parseSheetDate(inputs.date),
        hours: inputs.hours,
        description: inputs.description.trim(),
      });
    } catch (error) {
      return {
        error: `Fehler beim Speichern der Arbeitsstunden: ${
          errorMessage(error)
        }`,
      };
    }

    return { outputs: {} };
  },
);
