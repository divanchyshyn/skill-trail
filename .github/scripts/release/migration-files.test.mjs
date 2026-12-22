import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const directory = "api/migrations";
const migrationFiles = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort();

test("migration SQL keeps CRLF line endings on every platform", () => {
  assert.ok(migrationFiles.length > 0);
  for (const name of migrationFiles) {
    const text = readFileSync(`${directory}/${name}`, "utf8");
    assert.ok(text.includes("\r\n"), `${name} must use CRLF line endings`);
    assert.ok(
      !text.replaceAll("\r\n", "").includes("\n"),
      `${name} must not contain a bare LF line ending`,
    );
  }
});

test("migration 1 keeps the SQLx checksum recorded by the original production migration", () => {
  // SQLx hashes the migration bytes on disk. This digest was recorded when the
  // first production database was migrated from the original Windows checkout.
  const checksum = createHash("sha384")
    .update(readFileSync(`${directory}/0001_initial.sql`))
    .digest("hex");
  assert.equal(
    checksum,
    "df24a5c90393787eb8392e94782e39ca0fd5e7f08583ada13b8cc9baa02b5f8ee79abe5b80648d2e3750b43f7f936285",
  );
});
