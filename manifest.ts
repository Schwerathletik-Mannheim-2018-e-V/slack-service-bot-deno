import { Manifest } from "deno-slack-sdk/mod.ts";
import { FormatDateFunction } from "./src/utility/functions/format_date/definition.ts";
import { EncodeUrlFunction } from "./src/utility/functions/encode_url/definition.ts";
import { UploadFileToGoogleDriveFunction } from "./src/google_drive/functions/upload_file/definition.ts";
import { CoachingContractPresetFunction } from "./src/signatures/functions/coaching_contract_preset/definition.ts";
import { SendCoachingRequestFunction } from "./src/signatures/functions/send_coaching_request/definition.ts";
import { SubmitExpenseFromMessageFunction } from "./src/expenses/functions/submit_expense_from_message/definition.ts";
import { SetLeaveDateFunction } from "./src/masterdata/functions/set_leave_date/definition.ts";
import { RequestBankChangeFunction } from "./src/masterdata/functions/request_bank_change/definition.ts";
import { SendBankChangeFormFunction } from "./src/masterdata/functions/send_bank_change_form/definition.ts";
import { SaveBankDetailsFunction } from "./src/masterdata/functions/save_bank_details/definition.ts";
import { ChangeMasterdataPopupFunction } from "./src/masterdata/functions/change_masterdata_popup/definition.ts";
import { ApplyMasterdataChangesFunction } from "./src/masterdata/functions/apply_masterdata_changes/definition.ts";
import { SaveNewMemberFunction } from "./src/masterdata/functions/save_new_member/definition.ts";
import { ApproverFunction } from "./src/shared/functions/approver/definition.ts";
import { VerifyMemberFunction } from "./src/masterdata/functions/verify_member/definition.ts";
import { RecordWorkHoursPopupFunction } from "./src/work_hours/functions/record_popup/definition.ts";
import { SaveWorkHoursFunction } from "./src/work_hours/functions/save/definition.ts";
import { ShowWorkHoursFunction } from "./src/work_hours/functions/show/definition.ts";
import CoachingPresetsDatastore from "./src/signatures/datastores/coaching_presets.ts";

/**
 * https://api.slack.com/automation/manifest
 */
export default Manifest({
  name: "Schwerathletik Mannheim Bot",
  description: "Schwerathletik Mannheim Service Bot based on Deno Slack SDK",
  icon: "assets/SAMxDeno.png",
  backgroundColor: "#232426",
  workflows: [],
  functions: [
    FormatDateFunction,
    EncodeUrlFunction,
    UploadFileToGoogleDriveFunction,
    CoachingContractPresetFunction,
    SendCoachingRequestFunction,
    SubmitExpenseFromMessageFunction,
    SetLeaveDateFunction,
    RequestBankChangeFunction,
    SendBankChangeFormFunction,
    SaveBankDetailsFunction,
    ChangeMasterdataPopupFunction,
    ApplyMasterdataChangesFunction,
    SaveNewMemberFunction,
    ApproverFunction,
    VerifyMemberFunction,
    RecordWorkHoursPopupFunction,
    SaveWorkHoursFunction,
    ShowWorkHoursFunction,
  ],
  datastores: [CoachingPresetsDatastore],
  outgoingDomains: [
    "oauth2.googleapis.com",
    "www.googleapis.com",
    "sheets.googleapis.com",
    "files.slack.com",
    // download URLs of email attachments
    "files-origin.slack.com",
    "docuseal.eu",
    // Both DocuSeal API regions, so switching region only needs
    // DOCUSEAL_API_URL changed - no redeploy of the manifest.
    "api.docuseal.eu",
    "api.docuseal.com",
  ],
  botScopes: [
    "channels:history",
    "channels:join",
    "channels:read",
    "groups:history",
    "groups:read",
    "commands",
    "chat:write",
    "chat:write.public",
    "datastore:read",
    "datastore:write",
    "files:read",
    "files:write",
    "team:read",
    // email lookup when linking a member in masterdata_verify_member
    "users:read",
    "users:read.email",
  ],
});
