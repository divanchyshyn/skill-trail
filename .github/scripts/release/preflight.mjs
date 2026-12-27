import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const REPOSITORY = "divanchyshyn/skill-trail";
export const CI_WORKFLOW = ".github/workflows/ci.yml";
export const REQUIRED_CI_JOBS = ["api", "web", "image", "browser", "release-checks"];

export class ReleasePreflightError extends Error {}

function fail(message) {
  throw new ReleasePreflightError(message);
}

export function selectVerifiedRun(runs, sha, repository) {
  const candidates = runs
    .filter(
      (run) =>
        run.repository?.full_name === repository &&
        run.path === CI_WORKFLOW &&
        run.event === "push" &&
        run.head_branch === "main" &&
        run.head_sha === sha &&
        run.status === "completed" &&
        run.conclusion === "success",
    )
    .sort((left, right) => right.run_number - left.run_number);
  if (candidates.length === 0) {
    fail("No successful push-to-main CI run exists for this exact commit.");
  }
  return candidates[0];
}

export function assertRequiredJobs(jobs, required = REQUIRED_CI_JOBS) {
  for (const name of required) {
    const job = jobs.find((candidate) => candidate.name === name);
    if (!job) {
      fail(`The verified CI run has no job named ${name}.`);
    }
    if (job.status !== "completed" || job.conclusion !== "success") {
      fail(`The verified CI run's ${name} job did not succeed.`);
    }
  }
}

export function selectArtifact(artifacts, sha) {
  const prefix = `skill-trail-image-${sha}-`;
  const candidates = artifacts.filter(
    (artifact) =>
      artifact.name.startsWith(prefix) &&
      !artifact.expired &&
      Number.isSafeInteger(artifact.size_in_bytes) &&
      artifact.size_in_bytes > 0,
  );
  if (candidates.length === 0) {
    fail("The verified CI run has no live image artifact for this commit.");
  }
  // Every job of a run can store files, so a second image may come from somewhere else.
  if (candidates.length > 1) {
    fail(
      "The verified CI run has more than one image for this commit. " +
        "If all its jobs were run again, delete the older one; otherwise find out where it comes from.",
    );
  }
  return candidates[0];
}

async function githubJson(fetchImpl, apiUrl, token, path) {
  const response = await fetchImpl(`${apiUrl}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new ReleasePreflightError(`GitHub API request failed with HTTP ${response.status}.`);
  }
  return response.json();
}

export async function preflight({
  token,
  sha,
  ref,
  repository = REPOSITORY,
  apiUrl = "https://api.github.com",
  requiredJobs = REQUIRED_CI_JOBS,
  fetchImpl = fetch,
}) {
  if (repository !== REPOSITORY) {
    fail("This workflow is not running in the expected repository.");
  }
  if (ref !== "refs/heads/main") {
    fail("A production release must be dispatched from main.");
  }
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    fail("The release commit is not a full Git commit SHA.");
  }

  const repoPath = `/repos/${repository}`;
  const main = await githubJson(fetchImpl, apiUrl, token, `${repoPath}/git/ref/heads/main`);
  if (main.object?.sha !== sha) {
    fail("main has moved since this release was requested. Start a new release for the current main.");
  }

  const query = new URLSearchParams({
    event: "push",
    branch: "main",
    head_sha: sha,
    per_page: "100",
  });
  const runsResponse = await githubJson(
    fetchImpl,
    apiUrl,
    token,
    `${repoPath}/actions/workflows/ci.yml/runs?${query}`,
  );
  const run = selectVerifiedRun(runsResponse.workflow_runs ?? [], sha, repository);
  const jobsResponse = await githubJson(
    fetchImpl,
    apiUrl,
    token,
    `${repoPath}/actions/runs/${run.id}/jobs?per_page=100`,
  );
  assertRequiredJobs(jobsResponse.jobs ?? [], requiredJobs);
  const artifactsResponse = await githubJson(
    fetchImpl,
    apiUrl,
    token,
    `${repoPath}/actions/runs/${run.id}/artifacts?per_page=100`,
  );
  const artifacts = artifactsResponse.artifacts ?? [];
  if (artifactsResponse.total_count !== artifacts.length) {
    fail("The verified CI run has stored more files than can be checked.");
  }
  const artifact = selectArtifact(artifacts, sha);

  return {
    ci_run_id: String(run.id),
    ci_run_url: run.html_url,
    artifact_name: artifact.name,
  };
}

function required(environment, name) {
  const value = environment[name];
  if (!value) {
    fail(`${name} is required.`);
  }
  return value;
}

async function main() {
  const result = await preflight({
    token: required(process.env, "GITHUB_TOKEN"),
    sha: required(process.env, "GITHUB_SHA"),
    ref: required(process.env, "GITHUB_REF"),
    repository: required(process.env, "GITHUB_REPOSITORY"),
    apiUrl: process.env.GITHUB_API_URL || "https://api.github.com",
    requiredJobs: (process.env.REQUIRED_CI_JOBS || REQUIRED_CI_JOBS.join(","))
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean),
  });
  for (const [name, value] of Object.entries(result)) {
    if (!/^[A-Za-z0-9_.:/ -]+$/.test(value)) {
      fail(`The verified ${name} contains unexpected characters.`);
    }
    appendFileSync(required(process.env, "GITHUB_OUTPUT"), `${name}=${value}\n`);
    console.log(`${name}=${value}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
