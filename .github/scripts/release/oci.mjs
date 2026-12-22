import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export class OciError extends Error {}

function fail(message) {
  throw new OciError(message);
}

function digest(value, label) {
  if (!/^sha256:[0-9a-f]{64}$/.test(value ?? "")) {
    fail(`${label} is not a sha256 digest.`);
  }
  return value;
}

/**
 * Cloud Run resolves an image index to the linux/amd64 manifest. It reports that
 * manifest's digest, not necessarily the index digest accepted by docker push.
 */
export function resolvePlatformDigest(descriptor, expectedDigest) {
  const expected = digest(expectedDigest, "The pushed index digest");
  if (!Array.isArray(descriptor?.manifests)) {
    return expected;
  }

  const platformManifests = descriptor.manifests.filter(
    (candidate) =>
      candidate.platform?.os === "linux" &&
      candidate.platform?.architecture === "amd64" &&
      !candidate.platform?.variant,
  );
  if (platformManifests.length !== 1) {
    fail("The published image index does not contain exactly one linux/amd64 manifest.");
  }
  const platform = digest(platformManifests[0].digest, "The linux/amd64 manifest");
  if (platform === expected) {
    fail("The image index and its platform image have the same digest; inspect the registry response.");
  }
  return platform;
}

function parseArguments(argv) {
  const expectedIndex = argv.indexOf("--expected-index");
  const fileIndex = argv.indexOf("--manifest-file");
  if (expectedIndex < 0 || fileIndex < 0 || !argv[expectedIndex + 1] || !argv[fileIndex + 1]) {
    fail("Usage: oci.mjs --expected-index DIGEST --manifest-file PATH");
  }
  return { expected: argv[expectedIndex + 1], path: argv[fileIndex + 1] };
}

function main() {
  const { expected, path } = parseArguments(process.argv.slice(2));
  const descriptor = JSON.parse(readFileSync(path, "utf8"));
  console.log(resolvePlatformDigest(descriptor, expected));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
