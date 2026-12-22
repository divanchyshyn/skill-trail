import { createHash } from "node:crypto";
import { createReadStream, appendFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const MANIFEST_FILE = "manifest.json";
export const ARCHIVE_FILE = "skill-trail-image.tar";
export const IMAGE_TAG = "skill-trail:ci";
export const REPOSITORY = "divanchyshyn/skill-trail";

export class CandidateError extends Error {}

function fail(message) {
  throw new CandidateError(message);
}

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export function validateManifest(manifest, expected = {}) {
  if (manifest?.schemaVersion !== 1) {
    fail("Unsupported candidate manifest version.");
  }
  if (manifest.repository !== REPOSITORY) {
    fail("The image was built for a different repository.");
  }
  if (!/^[0-9a-f]{40}$/.test(manifest.revision ?? "")) {
    fail("The image manifest does not name a full revision SHA.");
  }
  if (!/^[1-9][0-9]*$/.test(manifest.ciRunId ?? "") || !/^[1-9][0-9]*$/.test(manifest.ciRunAttempt ?? "")) {
    fail("The image manifest does not name its CI run.");
  }
  if (!/^sha256:[0-9a-f]{64}$/.test(manifest.imageId ?? "")) {
    fail("The image manifest does not contain a valid image ID.");
  }
  if (manifest.artifactFile !== ARCHIVE_FILE) {
    fail("The image manifest names an unexpected artifact file.");
  }
  if (
    !/^[0-9a-f]{64}$/.test(manifest.archiveSha256 ?? "") ||
    !Number.isSafeInteger(manifest.archiveBytes) ||
    manifest.archiveBytes <= 0
  ) {
    fail("The image manifest has no valid archive checksum.");
  }
  if (manifest.sourceRef !== "refs/heads/main") {
    fail("The candidate image was not built from main.");
  }
  for (const key of ["revision", "ciRunId", "repository"]) {
    if (expected[key] !== undefined && manifest[key] !== expected[key]) {
      fail(`The candidate image's ${key} does not match the verified CI run.`);
    }
  }
  return manifest;
}

async function create(directory) {
  const required = [
    "GITHUB_SHA",
    "GITHUB_REPOSITORY",
    "GITHUB_RUN_ID",
    "GITHUB_RUN_ATTEMPT",
    "IMAGE_ID",
  ];
  for (const name of required) {
    if (!process.env[name]) {
      fail(`${name} is required.`);
    }
  }
  const archivePath = join(directory, ARCHIVE_FILE);
  const manifest = {
    schemaVersion: 1,
    repository: process.env.GITHUB_REPOSITORY,
    sourceRef: "refs/heads/main",
    revision: process.env.GITHUB_SHA,
    ciRunId: process.env.GITHUB_RUN_ID,
    ciRunAttempt: process.env.GITHUB_RUN_ATTEMPT,
    imageTag: IMAGE_TAG,
    imageId: process.env.IMAGE_ID,
    artifactFile: ARCHIVE_FILE,
    archiveBytes: statSync(archivePath).size,
    archiveSha256: await sha256File(archivePath),
  };
  validateManifest(manifest);
  writeFileSync(join(directory, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Candidate image ${manifest.imageId} from ${manifest.revision}.`);
}

export async function verifyCandidate(directory, expected = {}) {
  const manifest = validateManifest(
    JSON.parse(readFileSync(join(directory, MANIFEST_FILE), "utf8")),
    expected,
  );
  const archivePath = join(directory, ARCHIVE_FILE);
  const actualHash = await sha256File(archivePath);
  const actualBytes = statSync(archivePath).size;
  if (actualHash !== manifest.archiveSha256 || actualBytes !== manifest.archiveBytes) {
    fail("The downloaded image archive does not match its CI manifest.");
  }
  return manifest;
}

async function verify(directory) {
  const manifest = await verifyCandidate(directory, {
    revision: process.env.GITHUB_SHA,
    repository: process.env.GITHUB_REPOSITORY,
    ciRunId: process.env.EXPECTED_CI_RUN_ID,
  });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `image_id=${manifest.imageId}\n`);
  }
  console.log(`Verified CI image archive ${manifest.imageId}.`);
}

function parseMode(argv) {
  if (argv.length !== 2 || argv[0] !== "--mode" || !["create", "verify"].includes(argv[1])) {
    fail("Usage: candidate.mjs --mode create|verify --directory PATH");
  }
  return argv[1];
}

function parseDirectory(argv) {
  const index = argv.indexOf("--directory");
  if (index < 0 || !argv[index + 1]) {
    fail("--directory is required.");
  }
  return argv[index + 1];
}

async function main() {
  const mode = parseMode(process.argv.slice(2, 4));
  const directory = parseDirectory(process.argv.slice(2));
  if (mode === "create") {
    await create(directory);
  } else {
    await verify(directory);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
