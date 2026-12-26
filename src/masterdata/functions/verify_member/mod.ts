import { VerifyMemberFunction } from "./definition.ts";
import { SlackFunction } from "deno-slack-sdk/mod.ts";
import { SlackAPIClient } from "deno-slack-api/types.ts";
import { getMasterdataService } from "../../../shared/masterdata/service.ts";
import type { User } from "../../../shared/masterdata/types.ts";
import { withChannelAccess } from "../../../shared/channel_access.ts";
import { assertOk, errorMessage } from "../../../shared/util.ts";

export const NotRegisteredMessage =
  "Du bist noch nicht als Mitglied im Slack-Bot registriert, deshalb konnte der Workflow nicht ausgeführt werden. Bitte wende dich an den Vorstand, damit er dich registriert.";

export default SlackFunction(
  VerifyMemberFunction,
  async ({ inputs, client, env }) => {
    const masterdata = getMasterdataService(env);

    try {
      let member = await masterdata.getUserFromId({ slackId: inputs.user });

      // a member who left may have joined again with a new, unlinked row
      if (!member || !masterdata.isActive(member)) {
        const userInfo = assertOk(
          await client.users.info({ user: inputs.user }),
          "VerifyMemberFunction - Error fetching user info",
        );
        const email = userInfo.user?.profile?.email as string | undefined;

        const linked = email
          ? await masterdata.linkSlackIdByEmail(email, inputs.user)
          : undefined;

        if (linked) {
          member = linked;
          await notifyAdmins(client, inputs.adminChannel, inputs.user, linked);
        }
      }

      if (!member) {
        await client.chat.postMessage({
          channel: inputs.user,
          text: NotRegisteredMessage,
        });

        return {
          error:
            `<@${inputs.user}> ist nicht als Mitglied registriert und konnte nicht über die E-Mail zugeordnet werden.`,
        };
      }

      return {
        outputs: {
          memberId: member.id,
          firstname: member.firstname,
          lastname: member.lastname,
        },
      };
    } catch (error) {
      return {
        error: `Fehler beim Prüfen der Mitgliedschaft: ${errorMessage(error)}`,
      };
    }
  },
);

/** Best effort: the link is saved already, a failed notice must not stop the workflow */
async function notifyAdmins(
  client: SlackAPIClient,
  channel: string,
  slackId: string,
  member: User,
): Promise<void> {
  try {
    assertOk(
      await withChannelAccess(client, channel, () =>
        client.chat.postMessage({
          channel,
          text:
            `Neuer User automatisch registriert: <@${slackId}> :arrow_right: ${member.firstname} ${member.lastname} (${member.email})`,
        })),
      "VerifyMemberFunction - Error notifying admins",
    );
  } catch (error) {
    console.error(errorMessage(error));
  }
}
