import {
  CellValue,
  convertNumberToColumn,
  parseSheetDate,
  SheetsClient,
} from "../google_sheets.ts";
import { todayInBerlin } from "../util.ts";
import type {
  ApprovalObject,
  MasterdataService,
  User,
  UserBankDetails,
  UserContactCard,
  UserIds,
  UserJoiningDetails,
  UserJoiningReturn,
} from "./types.ts";
import { buildVCard } from "./util.ts";

const allgDatenSheetName = "Allg Daten";
const bankDatenSheetName = "SEPA Daten";

const allgDatenColumns = {
  id: 1,
  firstname: 2,
  lastname: 3,
  joinedDate: 4,
  leaveDate: 5,
  membershipType: 6,
  birthday: 7,
  sex: 9,
  email: 10,
  street: 11,
  houseNumber: 12,
  zip: 13,
  city: 14,
  phone: 15,
  slackId: 16,
} as const;

const bankDatenColumns = {
  IBAN: 4,
  BIC: 5,
  recurringAmount: 6,
  mandateReference: 8,
  signingDate: 9,
  accountOwner: 10,
  initialAmount: 11,
} as const;

/** Written as real dates, so formulas (e.g. in "SEPA Daten") can use them */
const dateFields = new Set<string>([
  "joinedDate",
  "leaveDate",
  "birthday",
  "signingDate",
]);

function toDateCell(value: string): CellValue {
  return value.trim() ? parseSheetDate(value) : "";
}

/**
 * No leave date, or one that is today or in the future. An unreadable one
 * throws, otherwise the member would silently count as left.
 */
function isActive(user: User): boolean {
  if (!user.leaveDate.trim()) return true;

  let leaveDate: Date;
  try {
    leaveDate = parseSheetDate(user.leaveDate);
  } catch {
    throw new Error(
      `Austrittsdatum "${user.leaveDate}" von ${user.firstname} ${user.lastname} ist kein gültiges Datum, bitte die Spalte als Datum TT.MM.JJJJ formatieren`,
    );
  }

  return leaveDate >= parseSheetDate(todayInBerlin());
}

function moveUserLineToObject(userLine: string[]): User {
  return {
    id: Number(userLine[allgDatenColumns.id - 1]),
    firstname: userLine[allgDatenColumns.firstname - 1] ?? "",
    lastname: userLine[allgDatenColumns.lastname - 1] ?? "",
    joinedDate: userLine[allgDatenColumns.joinedDate - 1] ?? "",
    leaveDate: userLine[allgDatenColumns.leaveDate - 1] ?? "",
    birthday: userLine[allgDatenColumns.birthday - 1] ?? "",
    sex: (userLine[allgDatenColumns.sex - 1] ?? "") as User["sex"],
    email: userLine[allgDatenColumns.email - 1] ?? "",
    phone: userLine[allgDatenColumns.phone - 1] ?? "",
    slackId: userLine[allgDatenColumns.slackId - 1] ?? "",
    street: userLine[allgDatenColumns.street - 1] ?? "",
    houseNumber: userLine[allgDatenColumns.houseNumber - 1] ?? "",
    zip: userLine[allgDatenColumns.zip - 1] ?? "",
    city: userLine[allgDatenColumns.city - 1] ?? "",
  };
}

/**
 * Members who left and joined again have several rows: the active one wins,
 * otherwise the newest.
 */
function preferActive(users: User[]): User | undefined {
  if (users.length <= 1) return users[0];
  return users.find(isActive) ?? users.at(-1);
}

function findUserBySlackId(
  rows: string[][],
  slackId: string | undefined,
): User | undefined {
  if (!slackId) return undefined;
  return preferActive(
    rows
      .filter((row) => row[allgDatenColumns.slackId - 1] === slackId)
      .map(moveUserLineToObject),
  );
}

/**
 * Google-Sheets-backed implementation of MasterdataService. The spreadsheet
 * has two sheets: "Allg Daten" (general member data) and "SEPA Daten" (bank
 * details); `id` is the row's index in "Allg Daten" including the header
 * row (so id 1 is the first real member row).
 */
export function createGoogleSheetsMasterdataService(
  env: Record<string, string>,
  spreadsheetId: string,
): MasterdataService {
  const sheets = new SheetsClient(env);

  async function getUserFromId(
    { id, slackId }: UserIds,
  ): Promise<User | undefined> {
    if (!id && !slackId) return undefined;

    const data = await sheets.getCells(spreadsheetId, allgDatenSheetName);
    if (!data) return undefined;

    if (id && data.length > id) {
      return moveUserLineToObject(data[id]!);
    }

    return findUserBySlackId(data, slackId);
  }

  async function getUsersFromEmail(email: string): Promise<User[]> {
    if (!email) return [];

    const data = await sheets.getCells(spreadsheetId, allgDatenSheetName);

    // addresses are compared the way mail servers treat them in practice
    const normalized = email.trim().toLowerCase();
    return data
      .filter((row) =>
        (row[allgDatenColumns.email - 1] ?? "").trim().toLowerCase() ===
          normalized
      )
      .map(moveUserLineToObject);
  }

  async function getUserFromEmail(email: string): Promise<User | undefined> {
    return preferActive(await getUsersFromEmail(email));
  }

  async function getUserContactCardFromId(
    { id, slackId }: UserIds,
  ): Promise<UserContactCard | undefined> {
    if (!id && !slackId) return undefined;

    const data = await sheets.getCells(spreadsheetId, allgDatenSheetName);
    if (!data) return undefined;

    const contactCard = id
      ? data[id] && moveUserLineToObject(data[id])
      : findUserBySlackId(data, slackId);
    if (!contactCard) return undefined;

    return { ...contactCard, vCardContent: buildVCard(contactCard) };
  }

  async function saveMasterdataChanges(
    maintObj: ApprovalObject,
  ): Promise<void> {
    const user = await getUserFromId({ slackId: maintObj.slackId });
    if (!user) {
      throw new Error("Mitglied nicht in den Stammdaten gefunden");
    }

    // slackId only identifies the row, it is never changed here
    const updatedFields = (
      Object.keys(maintObj) as (keyof ApprovalObject)[]
    ).filter((key) => key !== "slackId");

    await Promise.all(
      updatedFields.map((key) =>
        sheets.updateCells(
          spreadsheetId,
          `'${allgDatenSheetName}'!${
            convertNumberToColumn(
              allgDatenColumns[key as keyof typeof allgDatenColumns],
            )
          }${user.id + 1}`,
          [[maintObj[key] ?? ""]],
        )
      ),
    );
  }

  async function isUserRegistered(ids: UserIds): Promise<boolean> {
    return !!(await getUserFromId(ids));
  }

  async function getAllActiveUsers(): Promise<User[]> {
    const array = await sheets.getCells(spreadsheetId, allgDatenSheetName);
    if (!array) return [];

    array.shift(); // header line

    const activeUsers: User[] = [];

    for (const line of array) {
      const user = moveUserLineToObject(line);

      // empty line
      if (!user.firstname && !user.lastname) continue;

      if (isActive(user)) activeUsers.push(user);
    }

    return activeUsers;
  }

  async function saveSlackId(id: number, slackId: string): Promise<void> {
    await sheets.updateCells(
      spreadsheetId,
      `'${allgDatenSheetName}'!${
        convertNumberToColumn(allgDatenColumns.slackId)
      }${id + 1}`,
      [[slackId]],
    );
  }

  async function linkSlackIdByEmail(
    email: string,
    slackId: string,
  ): Promise<User | undefined> {
    const [user, ...others] = (await getUsersFromEmail(email)).filter(
      isActive,
    );
    // families may share an address, then nobody knows who this is
    if (!user || others.length > 0) return undefined;
    // never take over a link that exists already, e.g. from a second account
    if (user.slackId) return undefined;

    await saveSlackId(user.id, slackId);
    return { ...user, slackId };
  }

  async function saveLeaveDate(
    ids: UserIds,
    leaveDate: string,
  ): Promise<void> {
    let id = ids.id;
    if (!id) {
      const user = await getUserFromId({ slackId: ids.slackId });
      if (!user) return;
      id = user.id;
    }

    await sheets.updateCells(
      spreadsheetId,
      `'${allgDatenSheetName}'!${
        convertNumberToColumn(allgDatenColumns.leaveDate)
      }${id + 1}`,
      [[toDateCell(leaveDate)]],
    );
  }

  async function saveNewMember(
    userJoiningDetails: UserJoiningDetails,
  ): Promise<UserJoiningReturn> {
    const details = { ...userJoiningDetails };

    // clear account owner if it's just the member's own name
    if (details.accountOwner === `${details.firstname} ${details.lastname}`) {
      details.accountOwner = "";
    }

    details.phone = (details.phone ?? "").replace(/\s+/g, "");

    const idColumn = convertNumberToColumn(allgDatenColumns.id);
    const ids = await sheets.getCells(
      spreadsheetId,
      `${allgDatenSheetName}!${idColumn}:${idColumn}`,
    );
    const newIdx = ids.filter((line) => line[0]).length + 1;

    // collect all cells first, so an invalid date fails before anything is
    // written
    const cells: { range: string; value: CellValue }[] = [];
    for (const key of Object.keys(details) as (keyof UserJoiningDetails)[]) {
      const allgCol = allgDatenColumns[key as keyof typeof allgDatenColumns];
      const bankCol = bankDatenColumns[key as keyof typeof bankDatenColumns];
      if (!allgCol && !bankCol) continue;

      const sheetName = allgCol ? allgDatenSheetName : bankDatenSheetName;
      const column = convertNumberToColumn((allgCol ?? bankCol)!);
      const value = details[key] ?? "";

      cells.push({
        range: `'${sheetName}'!${column}${newIdx}`,
        value: dateFields.has(key) ? toDateCell(value) : value,
      });
    }

    // cell by cell, so formulas in between are never overwritten
    await Promise.all(
      cells.map(({ range, value }) =>
        sheets.updateCells(spreadsheetId, range, [[value]])
      ),
    );

    // get formula filled fields from excel to return to workflow
    const fields = (await sheets.getCells(
      spreadsheetId,
      `${bankDatenSheetName}!A${newIdx}:${
        convertNumberToColumn(bankDatenColumns.initialAmount)
      }${newIdx}`,
    ))[0] ?? [];

    return {
      mandateReference: fields[bankDatenColumns.mandateReference - 1] ?? "",
      recurringAmount: fields[bankDatenColumns.recurringAmount - 1] ?? "",
      initialAmount: fields[bankDatenColumns.initialAmount - 1] ?? "",
    };
  }

  async function saveBankDetails(
    ids: UserIds,
    details: UserBankDetails,
  ): Promise<User> {
    const user = await getUserFromId(ids);
    if (!user) {
      throw new Error("Mitglied nicht in den Stammdaten gefunden");
    }

    // same rule as saveNewMember: the member's own name means "no
    // differing account owner"
    const accountOwner =
      details.accountOwner === `${user.firstname} ${user.lastname}`
        ? ""
        : details.accountOwner ?? "";

    const values: Partial<Record<keyof typeof bankDatenColumns, CellValue>> = {
      IBAN: details.IBAN,
      BIC: details.BIC,
      // always written, so a previous differing owner gets cleared
      accountOwner,
      ...(details.signingDate
        ? { signingDate: toDateCell(details.signingDate) }
        : {}),
    };

    // "SEPA Daten" rows line up with "Allg Daten" rows (see saveNewMember)
    await Promise.all(
      (Object.keys(values) as (keyof typeof bankDatenColumns)[]).map((key) =>
        sheets.updateCells(
          spreadsheetId,
          `'${bankDatenSheetName}'!${
            convertNumberToColumn(bankDatenColumns[key])
          }${user.id + 1}`,
          [[values[key]!]],
        )
      ),
    );

    return user;
  }

  return {
    getUserFromId,
    getUserFromEmail,
    getUserContactCardFromId,
    saveMasterdataChanges,
    isUserRegistered,
    isActive,
    getAllActiveUsers,
    saveSlackId,
    linkSlackIdByEmail,
    saveLeaveDate,
    saveNewMember,
    saveBankDetails,
  };
}
