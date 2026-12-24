import { assertEquals } from "@std/assert";
import { MAX_TABLE_ENTRIES, workHoursBlocks } from "./blocks.ts";

const entry = { date: "01.03.2026", hours: "1,5", description: "Hallenputz" };

Deno.test("without details only the summary is sent", () => {
  const blocks = workHoursBlocks(2026, {
    workedHours: 12.5,
    remainingHours: 0,
    entries: [entry],
  }, false);

  assertEquals(blocks.length, 1);
  assertEquals(
    blocks[0].text.text,
    "Du hast 2026 bereits 12,5 Arbeitsstunden geleistet. Du musst noch 0 Stunden leisten.",
  );
});

Deno.test("details are a table with header, date, hours and activity", () => {
  const blocks = workHoursBlocks(2026, {
    workedHours: 1.5,
    remainingHours: 8.5,
    entries: [entry],
  }, true);

  const table = blocks.at(-1);
  assertEquals(table.type, "table");
  assertEquals(table.rows.length, 2);
  assertEquals(table.rows[1], [
    { type: "raw_text", text: "01.03.2026" },
    { type: "raw_text", text: "1,5" },
    { type: "raw_text", text: "Hallenputz" },
  ]);
});

Deno.test("more entries than a table holds are cut off with a note", () => {
  const blocks = workHoursBlocks(2026, {
    workedHours: 150,
    remainingHours: 0,
    entries: Array(150).fill(entry),
  }, true);

  assertEquals(blocks[1].type, "context");
  assertEquals(blocks.at(-1).rows.length, MAX_TABLE_ENTRIES + 1);
});

Deno.test("details without entries say so instead of an empty table", () => {
  const blocks = workHoursBlocks(2026, {
    workedHours: 0,
    remainingHours: 10,
    entries: [],
  }, true);

  assertEquals(blocks.map((block) => block.type), ["section", "context"]);
});
