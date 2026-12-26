import { DefineFunction, Schema } from "deno-slack-sdk/mod.ts";

/**
 * Custom function that makes sure a Slack user is linked to a member in
 * the masterdata before the rest of a workflow runs. Unlinked users are
 * linked via their Slack email if possible (safety net for the legacy
 * bot's team_join auto-registration), otherwise they get a DM to contact
 * the board and the step fails.
 */
export const VerifyMemberFunction = DefineFunction({
  callback_id: "masterdata_verify_member",
  title: "Mitglied prüfen",
  description:
    "Prüft, ob der User als Mitglied registriert ist, und verknüpft ihn sonst über die E-Mail",
  source_file: "src/masterdata/functions/verify_member/mod.ts",
  input_parameters: {
    properties: {
      user: {
        type: Schema.slack.types.user_id,
        title: "User",
        description: "User, der geprüft wird",
      },
      adminChannel: {
        type: Schema.slack.types.channel_id,
        title: "Admin Channel",
        description:
          "Channel, in dem automatische Registrierungen gemeldet werden",
      },
    },
    required: ["user", "adminChannel"],
  },
  output_parameters: {
    properties: {
      memberId: {
        type: Schema.types.number,
        title: "Mitglieds-ID",
      },
      firstname: { type: Schema.types.string, title: "Vorname" },
      lastname: { type: Schema.types.string, title: "Nachname" },
    },
    required: ["memberId", "firstname", "lastname"],
  },
});
