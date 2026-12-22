import assert from "node:assert/strict";
import test from "node:test";

import { resolvePlatformDigest } from "./oci.mjs";

const INDEX = `sha256:${"1".repeat(64)}`;
const AMD64 = `sha256:${"2".repeat(64)}`;

test("resolves the one linux/amd64 manifest inside a published image index", () => {
  const descriptor = {
    manifests: [
      { platform: { os: "linux", architecture: "amd64" }, digest: AMD64 },
      { platform: { os: "linux", architecture: "arm64" }, digest: `sha256:${"3".repeat(64)}` },
      { platform: { os: "unknown", architecture: "unknown" }, digest: `sha256:${"4".repeat(64)}` },
    ],
  };
  assert.equal(resolvePlatformDigest(descriptor, INDEX), AMD64);
});

test("uses the pushed digest for a direct single-platform manifest", () => {
  assert.equal(resolvePlatformDigest({ schemaVersion: 2 }, INDEX), INDEX);
});

test("refuses an index without exactly one linux/amd64 image", () => {
  assert.throws(() => resolvePlatformDigest({ manifests: [] }, INDEX), /exactly one/);
  assert.throws(
    () => resolvePlatformDigest(
      {
        manifests: [
          { platform: { os: "linux", architecture: "amd64" }, digest: AMD64 },
          { platform: { os: "linux", architecture: "amd64" }, digest: AMD64 },
        ],
      },
      INDEX,
    ),
    /exactly one/,
  );
});

test("refuses malformed digests and an index that repeats its own digest", () => {
  assert.throws(
    () => resolvePlatformDigest(
      { manifests: [{ platform: { os: "linux", architecture: "amd64" }, digest: "not-a-digest" }] },
      INDEX,
    ),
    /not a sha256 digest/,
  );
  assert.throws(
    () => resolvePlatformDigest(
      { manifests: [{ platform: { os: "linux", architecture: "amd64" }, digest: INDEX }] },
      INDEX,
    ),
    /same digest/,
  );
});
