import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const STATUS_PREFIX = "SKILL_TRAIL_MIGRATION_STATUS ";

export class MigrationStatusError extends Error {}

function fail(message) {
  throw new MigrationStatusError(message);
}

function validateIds(value, label) {
  if (!Array.isArray(value) || !value.every((entry) => Number.isSafeInteger(entry) && entry > 0)) {
    fail(`${label} is not a list of migration versions.`);
  }
  return value;
}

export function parseMigrationStatus(logEntries) {
  const payloads = logEntries.flatMap((entry) => {
    if (typeof entry.textPayload === "string") {
      return entry.textPayload.split(/\r?\n/);
    }
    if (typeof entry.jsonPayload?.message === "string") {
      return entry.jsonPayload.message.split(/\r?\n/);
    }
    return [];
  });
  const statusLines = payloads.filter((line) => line.startsWith(STATUS_PREFIX));
  if (statusLines.length !== 1) {
    fail(`Expected one migration status line from this execution, found ${statusLines.length}.`);
  }

  let status;
  try {
    status = JSON.parse(statusLines[0].slice(STATUS_PREFIX.length));
  } catch {
    fail("The migration status line is not valid JSON.");
  }
  validateIds(status.failed, "failed");
  validateIds(status.checksum_mismatches, "checksum_mismatches");
  validateIds(status.unknown_applied, "unknown_applied");
  validateIds(status.out_of_order, "out_of_order");
  if (!Array.isArray(status.pending)) {
    fail("The migration status has no pending list.");
  }
  for (const migration of status.pending) {
    if (
      !Number.isSafeInteger(migration.version) ||
      migration.version <= 0 ||
      typeof migration.description !== "string" ||
      migration.description.length === 0 ||
      migration.description.length > 200 ||
      /[\u0000-\u001f\u007f]/.test(migration.description)
    ) {
      fail("The migration status contains an invalid pending migration.");
    }
  }
  if (
    status.failed.length !== 0 ||
    status.checksum_mismatches.length !== 0 ||
    status.unknown_applied.length !== 0 ||
    status.out_of_order.length !== 0
  ) {
    fail("Migration history has failed, changed, out-of-order or unknown entries. Do not apply or deploy.");
  }
  return status;
}

function main() {
  const path = process.argv[2];
  if (!path) {
    fail("Usage: migration-status.mjs LOG_ENTRIES_JSON");
  }
  const status = parseMigrationStatus(JSON.parse(readFileSync(path, "utf8")));
  console.log(`pending_count=${status.pending.length}`);
  for (const migration of status.pending) {
    console.log(`Pending migration ${migration.version}: ${migration.description}`);
  }
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `pending_count=${status.pending.length}\n`);
  }
  if (process.env.GITHUB_STEP_SUMMARY && status.pending.length > 0) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      "### Pending database migrations\n\n" +
        status.pending
          .map((migration) => `- ${migration.version}: ${migration.description}`)
          .join("\n") +
        "\n",
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
