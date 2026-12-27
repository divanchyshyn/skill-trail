import assert from "node:assert/strict";
import test from "node:test";

import {
  assertRequiredJobs,
  preflight,
  selectArtifact,
  selectVerifiedRun,
} from "./preflight.mjs";

const SHA = "a".repeat(40);
const REPOSITORY = "divanchyshyn/skill-trail";
const NOW = "2026-12-22T12:00:00Z";

function run(overrides = {}) {
  return {
    id: 17,
    run_number: 17,
    repository: { full_name: REPOSITORY },
    path: ".github/workflows/ci.yml",
    event: "push",
    head_branch: "main",
    head_sha: SHA,
    status: "completed",
    conclusion: "success",
    html_url: "https://github.com/divanchyshyn/skill-trail/actions/runs/17",
    ...overrides,
  };
}

function artifact(name, overrides = {}) {
  return {
    name,
    expired: false,
    size_in_bytes: 100,
    created_at: NOW,
    ...overrides,
  };
}

function successfulJobs() {
  return ["api", "web", "image", "browser", "release-checks"].map((name) => ({
    name,
    status: "completed",
    conclusion: "success",
  }));
}

test("selects only a successful push-to-main run for this repository and commit", () => {
  const selected = selectVerifiedRun(
    [
      run({ id: 2, run_number: 2, event: "pull_request" }),
      run({ id: 3, run_number: 3, head_branch: "feature" }),
      run({ id: 4, run_number: 4, conclusion: "failure" }),
      run({ id: 5, run_number: 5 }),
    ],
    SHA,
    REPOSITORY,
  );
  assert.equal(selected.id, 5);
});

test("rejects a missing successful CI run", () => {
  assert.throws(
    () => selectVerifiedRun([run({ conclusion: "failure" })], SHA, REPOSITORY),
    /No successful push-to-main CI run/,
  );
});

test("requires every expected job to finish successfully", () => {
  assert.doesNotThrow(() => assertRequiredJobs(successfulJobs()));
  const jobs = successfulJobs();
  jobs.find((job) => job.name === "browser").conclusion = "cancelled";
  assert.throws(() => assertRequiredJobs(jobs), /browser job did not succeed/);
  assert.throws(() => assertRequiredJobs(jobs.slice(1)), /no job named api/);
});

test("selects only a live nonempty artifact belonging to this commit", () => {
  const selected = selectArtifact(
    [
      artifact("something-else"),
      artifact(`skill-trail-image-${SHA}-999`, { expired: true }),
      artifact(`skill-trail-image-${SHA}-998`, { size_in_bytes: 0 }),
      artifact(`skill-trail-image-${SHA}-996`),
    ],
    SHA,
  );
  assert.equal(selected.name, `skill-trail-image-${SHA}-996`);
});

test("refuses to choose between two images", () => {
  const images = [1, 2].map((number) => artifact(`skill-trail-image-${SHA}-${number}`));
  assert.throws(() => selectArtifact(images, SHA), /more than one image/);
});

test("rejects missing or expired image artifacts", () => {
  assert.throws(
    () => selectArtifact([artifact(`skill-trail-image-${SHA}-1`, { expired: true })], SHA),
    /no live image artifact/,
  );
});

test("preflight rechecks main and requires the exact run's jobs and artifact", async () => {
  const repo = `/repos/${REPOSITORY}`;
  const responses = new Map([
    [`${repo}/git/ref/heads/main`, { object: { sha: SHA } }],
    [
      `${repo}/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=` +
        SHA +
        "&per_page=100",
      { workflow_runs: [run()] },
    ],
    [`${repo}/actions/runs/17/jobs?per_page=100`, { jobs: successfulJobs() }],
    [
      `${repo}/actions/runs/17/artifacts?per_page=100`,
      { total_count: 1, artifacts: [artifact(`skill-trail-image-${SHA}-1`)] },
    ],
  ]);
  const calls = [];
  const fetchImpl = async (url) => {
    const path = url.replace("https://api.github.test", "");
    calls.push(path);
    return { ok: responses.has(path), status: responses.has(path) ? 200 : 500, json: async () => responses.get(path) };
  };

  const result = await preflight({
    token: "not-a-real-token",
    sha: SHA,
    ref: "refs/heads/main",
    apiUrl: "https://api.github.test",
    fetchImpl,
  });
  assert.equal(result.ci_run_id, "17");
  assert.equal(result.artifact_name, `skill-trail-image-${SHA}-1`);
  assert.deepEqual(calls, [
    `${repo}/git/ref/heads/main`,
    `${repo}/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=${SHA}&per_page=100`,
    `${repo}/actions/runs/17/jobs?per_page=100`,
    `${repo}/actions/runs/17/artifacts?per_page=100`,
  ]);
});

test("preflight refuses when main moved after dispatch", async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ object: { sha: "b".repeat(40) } }),
  });
  await assert.rejects(
    preflight({
      token: "not-a-real-token",
      sha: SHA,
      ref: "refs/heads/main",
      apiUrl: "https://api.github.test",
      fetchImpl,
    }),
    /main has moved/,
  );
});

test("preflight refuses another branch and another repository without an API call", async () => {
  const fetchImpl = async () => {
    throw new Error("must not fetch");
  };
  await assert.rejects(
    preflight({ token: "x", sha: SHA, ref: "refs/heads/feature", fetchImpl }),
    /dispatched from main/,
  );
  await assert.rejects(
    preflight({
      token: "x",
      sha: SHA,
      ref: "refs/heads/main",
      repository: "someone/fork",
      fetchImpl,
    }),
    /expected repository/,
  );
});
