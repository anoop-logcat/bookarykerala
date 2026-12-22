import { test } from "node:test";
import { strict as assert } from "node:assert";
import { buildImportSql, requireExportAdmin, EXPORT_TABLES } from "./migration-export";

test("exports require an explicit verified admin role", () => {
  for (const value of [false, null, undefined, "admin", "true"]) assert.throws(() => requireExportAdmin(value));
  assert.doesNotThrow(() => requireExportAdmin(true));
});
test("SQL preserves row IDs, safely quotes text, and never overwrites conflicts", () => {
  const sql = buildImportSql({ books: [{ id: "original-id", title: "Reader's book", description: "ഇഷ്ടം", pages: null }] });
  assert.ok(sql.includes('"id", "title", "description", "pages"'));
  assert.ok(sql.includes('"id":"original-id"'));
  assert.ok(sql.includes("Reader''s book"));
  assert.ok(sql.includes("ON CONFLICT DO NOTHING"));
  assert.ok(!sql.includes("DO UPDATE"));
  assert.ok(sql.includes("anirudhpkndl@gmail.com"));
});
test("only actual application tables are exported in dependency order", () => {
  assert.ok(EXPORT_TABLES.includes("library_memberships"));
  assert.ok(EXPORT_TABLES.includes("reading_diary"));
  assert.ok(EXPORT_TABLES.indexOf("libraries") < EXPORT_TABLES.indexOf("books"));
  assert.ok(EXPORT_TABLES.indexOf("books") < EXPORT_TABLES.indexOf("rentals"));
  assert.ok(!buildImportSql({ "auth.users": [{ password: "excluded" }] }).includes("excluded"));
});