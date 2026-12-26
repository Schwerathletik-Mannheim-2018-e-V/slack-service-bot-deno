import { ShowWorkHoursFunction } from "./definition.ts";
import { SlackFunction } from "deno-slack-sdk/mod.ts";
import { getMasterdataService } from "../../../shared/masterdata/service.ts";
import {
  assertOk,
  currentYearInBerlin,
  errorMessage,
} from "../../../shared/util.ts";
import {
  createWorkHoursSheet,
  FIRST_YEAR,
} from "../../lib/work_hours_sheet.ts";
import { summaryText, workHoursBlocks } from "./blocks.ts";

/**
 * Details are a text so a form checkbox can fill it: ticked it hands over
 * its label (e.g. "Details"), unticked nothing.
 */
export function wantsDetails(details?: string): boolean {
  return !!details?.trim();
}

export default SlackFunction(
  ShowWorkHoursFunction,
  async ({ inputs, client, env }) => {
    const currentYear = currentYearInBerlin();
    const year = inputs.year || currentYear;
    const details = wantsDetails(inputs.details);

    try {
      if (!Number.isInteger(year) || year < FIRST_YEAR || year > currentYear) {
        throw new Error(
          `Bitte ein Jahr zwischen ${FIRST_YEAR} und ${currentYear} wählen`,
        );
      }

      const member = await getMasterdataService(env).getUserFromId({
        slackId: inputs.user,
      });
      if (!member) {
        throw new Error("Du bist nicht als Mitglied registriert");
      }

      const summary = await createWorkHoursSheet(env).getSummary(
        member,
        year,
        details,
      );

      assertOk(
        await client.chat.postMessage({
          channel: inputs.user,
          text: summaryText(year, summary),
          blocks: workHoursBlocks(year, summary, details),
        }),
        "ShowWorkHoursFunction - Error sending hours",
      );

      return {
        outputs: {
          workedHours: summary.workedHours,
          remainingHours: summary.remainingHours,
        },
      };
    } catch (error) {
      const message =
        `Deine Arbeitsstunden für ${year} konnten nicht angezeigt werden: ${
          errorMessage(error)
        }`;

      // the member should learn why nothing arrived, not only the admins
      await client.chat.postMessage({ channel: inputs.user, text: message });
      return { error: message };
    }
  },
);
