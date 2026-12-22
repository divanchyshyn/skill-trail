import assert from "node:assert/strict";
import test from "node:test";

import { STATUS_PREFIX, parseMigrationStatus } from "./migration-status.mjs";

function logs(status, overrides = {}) {
  return [
    {
      textPayload:
        "some unrelated line\n" +
        STATUS_PREFIX +
        JSON.stringify({
          failed: [],
          checksum_mismatches: [],
          unknown_applied: [],
          out_of_order: [],
          pending: [],
          ...status,
        }) +
        "\n",
      ...overrides,
    },
  ];
}

test("reads pending migrations from a single execution status line", () => {
  const status = parseMigrationStatus(
    logs({ pending: [{ version: 2, description: "add_reading" }] }),
  );
  assert.deepEqual(status.pending, [{ version: 2, description: "add_reading" }]);
});

test("accepts an up-to-date schema", () => {
  assert.deepEqual(parseMigrationStatus(logs({})).pending, []);
});

test("finds the status line after Cloud Run system entries arrive first", () => {
  const status = parseMigrationStatus(
    [{ textPayload: "Container called exit(0)." }, ...logs({})],
  );
  assert.deepEqual(status.pending, []);
});

test("fails closed when the status line is absent, duplicated or malformed", () => {
  assert.throws(() => parseMigrationStatus([{ textPayload: "no status here" }]), /found 0/);
  assert.throws(
    () => parseMigrationStatus([...logs({}), ...logs({})]),
    /found 2/,
  );
  assert.throws(
    () => parseMigrationStatus([{ textPayload: `${STATUS_PREFIX}not-json` }]),
    /not valid JSON/,
  );
});

test("refuses changed, failed, unknown or out-of-order migration history", () => {
  for (const field of ["failed", "checksum_mismatches", "unknown_applied", "out_of_order"]) {
    assert.throws(
      () => parseMigrationStatus(logs({ [field]: [1] })),
      /Do not apply or deploy/,
    );
  }
});

test("refuses malformed migration identifiers", () => {
  assert.throws(
    () => parseMigrationStatus(logs({ pending: [{ version: 0, description: "bad" }] })),
    /invalid pending migration/,
  );
  assert.throws(
    () => parseMigrationStatus(logs({ pending: [{ version: 2, description: "two\nlines" }] })),
    /invalid pending migration/,
  );
});
