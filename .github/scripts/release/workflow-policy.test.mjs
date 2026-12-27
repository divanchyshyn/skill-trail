import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readWorkflow = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

const workflows = {
  ci: readWorkflow(".github/workflows/ci.yml"),
  release: readWorkflow(".github/workflows/release.yml"),
  rollback: readWorkflow(".github/workflows/rollback.yml"),
};

test("every workflow action is pinned to a full commit SHA", () => {
  for (const [name, workflow] of Object.entries(workflows)) {
    const actions = [...workflow.matchAll(/^\s+(?:-\s+)?uses:\s*([^\s#]+)/gm)].map(
      (match) => match[1],
    );
    assert.ok(actions.length > 0, `${name} should use at least one action`);
    for (const action of actions) {
      assert.match(action, /@[0-9a-f]{40}$/, `${name} has an unpinned action: ${action}`);
    }
  }
});

test("CI has no production identity or secret access", () => {
  assert.doesNotMatch(workflows.ci, /id-token:\s*write/);
  assert.doesNotMatch(workflows.ci, /google-github-actions/);
  assert.doesNotMatch(workflows.ci, /\bsecrets\./);
  assert.doesNotMatch(workflows.ci, /pull_request_target/);
  assert.match(workflows.ci, /upload-artifact/);
  assert.match(workflows.ci, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
});

test("production workflows are only manually dispatched and use the shared production lock", () => {
  for (const [name, workflow] of Object.entries(workflows)) {
    if (name === "ci") {
      continue;
    }
    const trigger = workflow.split("\npermissions:")[0];
    assert.match(trigger, /^on:\n  workflow_dispatch:/m, `${name} must be manual`);
    assert.doesNotMatch(trigger, /^\s{2}(push|pull_request|workflow_run):/m);
    assert.match(workflow, /group: skill-trail-production-traffic/);
    assert.match(workflow, /cancel-in-progress: false/);
    assert.match(workflow, /environment:\n\s+name: production/);
    assert.match(workflow, /id-token: write/);
    assert.doesNotMatch(workflow, /\bsecrets\./);
  }
});

test("release promotes the CI archive rather than rebuilding it or using PR credentials", () => {
  assert.match(workflows.release, /actions\/download-artifact@/);
  assert.match(workflows.release, /run-id: \$\{\{ needs\.preflight\.outputs\.ci_run_id \}\}/);
  assert.doesNotMatch(workflows.release, /docker build\b/);
  assert.doesNotMatch(workflows.release, /--allow-unauthenticated/);
  assert.doesNotMatch(workflows.release, /admin (init|reset)/);
});

test("the release reads the logs where they are kept", () => {
  // Its account may read only this place and the two from Google, which are empty.
  const reads = workflows.release.split("gcloud logging read").slice(1);
  assert.equal(reads.length, 3);
  for (const command of reads.map((text) => text.slice(0, 500))) {
    assert.match(command, /--bucket="\$GCP_LOG_BUCKET" --location="\$GCP_REGION" --view=_AllLogs/);
  }
});

test("the candidate image check compares Cloud Run's full repository digest", () => {
  assert.match(
    workflows.release,
    /expected_image_digest="\$GCP_IMAGE_REPOSITORY@\$PLATFORM_DIGEST"/,
  );
  assert.match(workflows.release, /\[ "\$image_digest" != "\$expected_image_digest" \]/);
});

test("rollback restoration guards on validation and observed traffic, not switch-step success", () => {
  assert.match(
    workflows.rollback,
    /if: always\(\) && steps\.validate\.outcome == 'success' && steps\.smoke\.outcome != 'success'/,
  );
  assert.doesNotMatch(workflows.rollback, /steps\.switch\.outcome == 'success'/);
});

test("rollback validates the resolved digest of a target even when it was deployed by tag", () => {
  assert.match(
    workflows.rollback,
    /runtime-config\.mjs rollback-target target-revision\.json "\$GCP_IMAGE_REPOSITORY"/,
  );
  assert.doesNotMatch(workflows.rollback, /\.spec\.containers\[0\]\.image/);
});

test("migration-status polling waits for a parseable status line, not just any log entry", () => {
  assert.match(workflows.release, /status_filter="\$filter AND textPayload:\\"SKILL_TRAIL_MIGRATION_STATUS\\""/);
  assert.match(workflows.release, /node \.github\/scripts\/release\/migration-status\.mjs migration-status-logs\.json/);
  assert.doesNotMatch(workflows.release, /jq -e 'length > 0'/);
  assert.match(
    workflows.release,
    /sentinel_filter="\$filter AND textPayload:\\"Migrations applied\.\\""/,
  );
});

test("rollback evidence distinguishes traffic recovery from database recovery", () => {
  assert.match(
    workflows.release,
    /This traffic rollback did not alter or restore the database; any migrations already applied by this release remain applied\./,
  );
});

test("snapshot reference accepts a Neon snapshot name and rejects unsafe or oversized values", () => {
  const validation = workflows.release.match(
    /snapshot_pattern='([^']+)'\n\s*if \[\[ ! "\$SNAPSHOT_REFERENCE" =~ \$snapshot_pattern \]\]; then/,
  );
  assert.ok(validation, "the release workflow must validate the snapshot reference");
  const pattern = new RegExp(validation[1]);

  for (const reference of [
    "main at 2026-12-23 09:05:11 UTC (manual)",
    "main-2026-12-22T21:09:44Z-manual",
    "a".repeat(100),
  ]) {
    assert.equal(pattern.test(reference), true, `should accept ${JSON.stringify(reference)}`);
  }

  for (const reference of [
    "",
    " main",
    "main` at 2026-12-23",
    "main\nat 2026-12-23",
    "a".repeat(101),
  ]) {
    assert.equal(pattern.test(reference), false, `should reject ${JSON.stringify(reference)}`);
  }
});

test("a release updates the backup job last, and only its image", () => {
  const steps = workflows.release.split(/^      - (?=name:|uses:)/m);
  const last = steps.at(-1);
  assert.match(last, /^name: Give the backup job the released image/);
  assert.match(last, /if: vars\.BACKUP_JOB_READY == 'true'/);
  const command = last.split("run: |\n")[1].replaceAll("\\\n", "").trim().split(/\s+/).join(" ");
  assert.equal(
    command,
    'gcloud run jobs update "$GCP_BACKUP_JOB" --project="$GCP_PROJECT" --region="$GCP_REGION" --image="$DIGEST_REF" --quiet',
  );
});
