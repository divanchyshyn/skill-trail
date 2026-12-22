import { pathToFileURL } from "node:url";

export class SmokeError extends Error {}

export async function checkBase(base, fetchImpl = fetch) {
  let origin;
  try {
    origin = new URL(base);
  } catch {
    throw new SmokeError("The smoke-test target is not a URL.");
  }
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/"
  ) {
    throw new SmokeError("The smoke-test target must be a bare HTTPS origin.");
  }

  const root = await fetchImpl(new URL("/", origin), {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: { "User-Agent": "skill-trail-release-check" },
  });
  if (root.status !== 200 || !root.headers.get("content-type")?.startsWith("text/html")) {
    throw new SmokeError(`The page check failed with HTTP ${root.status}.`);
  }
  const page = await root.text();
  if (!page.includes('<div id="root">') || !page.includes("Skill Trail")) {
    throw new SmokeError("The page did not contain the application shell.");
  }

  const health = await fetchImpl(new URL("/api/health", origin), {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: { "User-Agent": "skill-trail-release-check" },
  });
  if (health.status !== 200 || !health.headers.get("content-type")?.startsWith("application/json")) {
    throw new SmokeError(`The health check failed with HTTP ${health.status}.`);
  }
  let result;
  try {
    result = JSON.parse(await health.text());
  } catch {
    throw new SmokeError("The health check did not return JSON.");
  }
  if (result?.ok !== true || result?.db !== "up") {
    throw new SmokeError("The health check did not report the database as up.");
  }
}

async function main() {
  const targets = process.argv.slice(2);
  if (targets.length === 0) {
    throw new SmokeError("Usage: smoke.mjs HTTPS_ORIGIN [HTTPS_ORIGIN ...]");
  }
  for (const target of targets) {
    await checkBase(target);
    console.log(`Smoke check passed for ${new URL(target).origin}.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
