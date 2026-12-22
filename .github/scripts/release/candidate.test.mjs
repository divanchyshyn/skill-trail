import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  ARCHIVE_FILE,
  MANIFEST_FILE,
  validateManifest,
  verifyCandidate,
} from "./candidate.mjs";

const validManifest = {
  schemaVersion: 1,
  repository: "divanchyshyn/skill-trail",
  sourceRef: "refs/heads/main",
  revision: "a".repeat(40),
  ciRunId: "123",
  ciRunAttempt: "1",
  imageTag: "skill-trail:ci",
  imageId: `sha256:${"b".repeat(64)}`,
  artifactFile: ARCHIVE_FILE,
  archiveBytes: 4,
  archiveSha256: createHash("sha256").update("test").digest("hex"),
};

test("accepts a complete CI-built main image manifest", () => {
  assert.equal(validateManifest(validManifest, { ciRunId: "123" }), validManifest);
});

test("rejects a candidate from another commit, repository or CI run", () => {
  assert.throws(
    () => validateManifest(validManifest, { revision: "c".repeat(40) }),
    /revision does not match/,
  );
  assert.throws(
    () => validateManifest({ ...validManifest, repository: "someone/fork" }),
    /different repository/,
  );
  assert.throws(
    () => validateManifest(validManifest, { ciRunId: "456" }),
    /ciRunId does not match/,
  );
});

test("rejects malformed identifiers and unexpected archive names", () => {
  for (const change of [
    { imageId: "sha256:short" },
    { revision: "main" },
    { artifactFile: "../somewhere-else.tar" },
    { archiveSha256: "not-a-checksum" },
  ]) {
    assert.throws(() => validateManifest({ ...validManifest, ...change }));
  }
});

test("verification accepts the manifest's archive and rejects byte tampering", async () => {
  const directory = mkdtempSync(join(tmpdir(), "skill-trail-candidate-"));
  try {
    writeFileSync(join(directory, ARCHIVE_FILE), "test");
    writeFileSync(join(directory, MANIFEST_FILE), JSON.stringify(validManifest));
    assert.equal((await verifyCandidate(directory, { ciRunId: "123" })).ciRunId, "123");
    writeFileSync(join(directory, ARCHIVE_FILE), "changed");
    await assert.rejects(
      verifyCandidate(directory, { ciRunId: "123" }),
      /does not match its CI manifest/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
