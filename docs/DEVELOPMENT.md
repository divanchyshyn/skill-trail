# Skill Trail — development workflow

> Binding for every change after the workflow setup commit of 2026-12-21. [AGENTS.md](../AGENTS.md) is the short agent entry point; this file is the full delivery contract. Product behaviour comes from [docs/PRODUCT.md](PRODUCT.md), working constraints from [docs/WORKING-AGREEMENT.md](WORKING-AGREEMENT.md), and live-service procedures from [docs/OPERATIONS.md](OPERATIONS.md) and [docs/ACCOUNT-OPERATIONS.md](ACCOUNT-OPERATIONS.md).
>
> The setup commit is the last direct change to `main`; the new process starts with the next session. Read-only questions and review-only sessions do not need a branch unless they turn into edits.

## Principles

- `main` is the working line. It changes only through a reviewed pull request, never by a direct commit or push.
- One branch and PR per outcome. Keep changes small enough to review and verify coherently.
- Evidence beats claims: report exact commands and actual results, including what was not verified.
- The author's self-review is required but never counts as the independent review. Every PR whose complete diff contains any non-Markdown file gets one fresh-context independent review by default; a Markdown-only PR may be finalized directly without one. An extra review is reserved for exceptional risk as defined in §5.
- Fix valid review findings automatically. Stop for the user only when a product, scope, risk or cost decision is needed, or when an unresolved blocker or disagreement requires it.

## Roles

- **User:** product owner. Sets outcomes, acceptance criteria, non-goals and constraints; makes product, risk, cost and deployment decisions; reviews the PR record when they want to and may ask to hold any change.
- **Implementing DSH agent:** owns the branch, implementation, tests, docs, self-review, PR, reviewer dispatch when required, finding resolution, merge and cleanup.
- **Reviewer DSH subagent:** an independent reviewer with fresh context, not a fork of the implementing conversation. It is read-only: no edits, commits, pushes, merges, or changes to the PR. The implementing agent records its structured findings in the PR. One review is required by default for non-Markdown PRs; optional for Markdown-only PRs.

## 1. Preflight and branch

Before editing, the implementing agent:

1. Runs `git status --short --branch`. If there are unrelated uncommitted changes or unexpected Git state, stop and report; never stash, reset, discard or overwrite someone else's work.
2. Confirms `git config --local --get core.hooksPath` returns `.githooks`. In a fresh clone, set it with `git config --local core.hooksPath .githooks`. Never use `--no-verify` or bypass a hook.
3. Fetches `origin`, updates local `main` by fast-forward only, and creates a short-lived branch from it. If a branch for the same task already exists and has pushed commits, continue on it rather than starting over. If `main` cannot be fast-forwarded, stop and report.
4. Reports the branch in the work summary. Read-only inspection or a review request does not require a branch.

Allowed branch names use a lowercase kebab-case slug: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `refactor/<slug>`, `test/<slug>` or `chore/<slug>`. Keep one outcome per branch and delete it after merge.

The implementing agent owns the Git mechanics. Do not ask the user to create branches, commit, push or open PRs.

## 2. Implement, self-review and verify

For architecture, authentication, data-shape or multi-file work, inspect and give a short plan before editing and wait for approval as required by [AGENTS.md](../AGENTS.md). Build the smallest coherent change.

- Add or update tests with the behaviour. Add regression tests for bug fixes.
- Use only commands that actually exist in [AGENTS.md](../AGENTS.md) or [README.md](../README.md); do not invent project commands. Report the exact command and actual result. If a check cannot run, say so and why.
- Update docs for user-visible or structural changes and record consequential choices.
- Self-review the full diff before requesting review or directly finalizing a Markdown-only PR: look for unintended files, secrets, generated output, missing tests, acceptance gaps and unclear changes. Fix what you find. This is preparation, not independent review.
- Stage only intended files and confirm the staged diff. Never commit `.env`, credentials, real child data, personal data or build output.

New behaviour arrives with its tests and, where applicable, database integration tests. The foundation already added the real project commands, CI workflow and required check names; update README, AGENTS and OPERATIONS whenever a command or check changes. Do not claim a command exists unless its exact form is recorded there and has run.

## 3. Pull request

Push the branch and open a PR for every change, however small. Use `.github/PULL_REQUEST_TEMPLATE.md` and fill every relevant section. A draft PR is fine while work is in progress; independent review (when required) and merge gates apply only once it is ready. A PR whose complete diff is Markdown-only still follows the branch, PR, self-review, required-check and merge gates, but skips independent review under the exception in §4.

- Title: conventional style, for example `feat: add reading entry`, `fix: correct time-per-page total`, `docs: clarify privacy rules`. The PR title becomes the squash commit title.
- Body: outcome and linked task (an issue is optional), acceptance criteria, non-goals, changes, verification with exact commands/results and gaps, risk notes, the independent-review record or docs-only exception, and open follow-ups. Do not claim checks that did not run.
- Keep unrelated cleanup out. If a change cannot be reviewed coherently, split it into smaller PRs.

## 4. Independent review — required for non-Markdown changes

A PR is **documentation-only** when its complete diff against the base contains only Markdown files (`*.md`) — no source, tests, scripts, configuration, lockfiles, workflows, hooks, migrations, binaries or other non-Markdown files. Documentation-only PRs skip independent review and may be finalized directly once self-review is complete, required checks are green on the exact head, the branch includes current `main`, and the PR records `Independent review: not required — Markdown documentation only`. A reviewer is optional for such a PR, not required. Any diff containing a non-Markdown file is a code PR and keeps the review gate below; never split a code change from its docs to use this exception. If unsure whether a file is documentation, treat the PR as non-documentation and review it.

For every other PR, after local checks pass and the PR is ready, the implementing agent launches the single independent reviewer:

- Use the normal `subagent` tool with fresh context. Never use `subagent_fork`, the implementing conversation, or a reviewer that has seen the author's private reasoning as the independent review.
- Give the reviewer the PR number or URL, the full base and head SHAs, the user's outcome and acceptance criteria, the relevant docs, and `.agents/skills/review-change/SKILL.md`. Tell it to review the pushed commit, not the working tree.
- Every PR that is not documentation-only gets **one** fresh-context independent review. Do not launch a second reviewer up front, even for sensitive areas. Routine fixes do not trigger another reviewer; §5 defines the exceptional cases for one extra review.
- The reviewer reads the PR diff from its merge base to the exact head, plus surrounding code, tests and docs. It may run safe, non-destructive checks, but must not edit files, commit, push, merge, approve, comment on GitHub or otherwise change the PR. If the requested head cannot be confirmed, it reports that as a blocker rather than reviewing something else.
- The reviewer returns a structured verdict tied to the head SHA. The implementing agent posts that record in the PR (for example as a PR comment) and keeps it with the head it reviewed. Because the project has one GitHub account, this is an independent-agent review recorded in the PR, not a second GitHub approving account. Do not present it as a native GitHub approval.

The review checks, at minimum:

- acceptance criteria and real behaviour, correctness, edge cases and error paths;
- tests and whether they would catch the failure they claim to cover;
- security, privacy, secrets, auth/access rules, data loss, migrations, export/deletion and cost/cloud impact;
- dependencies and licensing/cost implications, scope creep, unintended files and docs/operational gaps;
- simplicity and maintainability, with no speculative rewrites.

Findings use these severities:

- **blocker** — a correctness bug, security/privacy issue, secret exposure, data-loss risk, missing acceptance criterion, failing required check or other defect that must be fixed before merge.
- **should-fix** — a real defect, risk, test gap or documentation gap that should be resolved before merge.
- **nit** — optional polish that does not block merge.

Every finding has an ID, severity, `path:line` location where applicable, evidence or a concrete failure scenario, and a suggested fix. The verdict is `changes-requested` if any blocker or should-fix remains; otherwise it is `clean`. With no findings, say so explicitly.

## 5. Resolve findings and follow-up review

The implementing agent verifies and addresses **every** finding; nothing is silently ignored.

1. Valid blocker or should-fix: fix it in the same branch, add or update a regression test, update docs, rerun the relevant checks, push, and record the finding ID with the fix commit and evidence. Fix these automatically without asking the user unless the fix changes product behaviour or scope, adds a dependency/cost/cloud resource, requires a risk or privacy decision, or reveals conflicting requirements.
2. Nit: fix it when small and in scope, or record it explicitly as a follow-up.
3. False positive or unsuitable fix: reply with concrete evidence. If the evidence settles the finding, record that disposition. If disagreement remains, request one exceptional extra review under the rule below; if it still remains, escalate to the user rather than dismissing the finding.

The default is a **single independent review**. Fix commits do not automatically trigger another reviewer, and the verdict remains attached to the head the reviewer actually inspected. The implementing agent records each fix, disposition and verification evidence in the PR, self-reviews the new diff, and reruns the relevant checks. The merge gate does not require a fresh reviewer for these routine follow-up commits.

Request **one** exceptional extra fresh-context review, recording the concrete reason and scope in the PR, only when:

- the review finds a severe issue involving security, privacy, authentication or authorisation, secret exposure, data loss, unsafe migration/export/deletion, or a major correctness or CI risk;
- a finding remains disputed after evidence has been provided; or
- the user explicitly asks for another review.

If a blocker or should-fix remains after that extra review, stop and report the unresolved findings and choices to the user rather than starting another review. If a change expands scope or materially changes behaviour beyond resolving the recorded review findings, do not treat it as a routine fix: give the new change its own baseline independent review. When review is required and a fresh reviewer is unavailable, do not merge.

## 6. Merge and close

DSH squash-merges **without a separate per-PR approval** only when all of these are true:

- required checks are green on the exact head;
- for a PR that is not documentation-only, its required independent review is recorded and every blocker and should-fix finding has a recorded resolution and verification evidence; any exceptional extra review requested under §5 must have no unresolved blocker or should-fix; a Markdown-only PR records in its body that independent review is not required because the diff is Markdown-only;
- the branch includes the latest `main`, and any conflict resolution has been verified and recorded (following §5 if it expands scope or materially changes behaviour);
- the diff contains only intended changes, the PR description is accurate, and there are no secrets or real child data; for a docs-only exception, confirm with `git diff --name-only <base>...<head>` that every changed path is a Markdown file;
- the user has not asked to hold the change.

Then DSH squash-merges (squash is the only allowed merge method), deletes the branch, updates local `main` without rewriting history, cleans up the local branch after confirming the merge, and reports the PR, review summary, exact checks, merge commit and anything unverified. The user is notified and can review the PR record; no wait for permission is required. Deployment still requires its own explicit request and the gate in [OPERATIONS.md](OPERATIONS.md); merging is not deploying.

If any gate fails, do not merge. Report what failed and what happens next. Roll back a bad change with a revert commit in a new PR under this same workflow; never force-push `main`.

## Enforcement

The repository is public on GitHub Free. An active repository ruleset targets the default branch `main` and has no bypass actors. It requires a pull request before merging (zero required GitHub approvals because there is one account, stale-review dismissal on push, review-thread resolution, squash-only merges), requires linear history, blocks deletion, and blocks non-fast-forward/force pushes. Its required status checks track the real CI jobs as they are added; no placeholder check name is invented.

Local hooks are a fast backstop for this checkout:

- `.githooks/pre-commit` refuses commits while the current branch is `main`.
- `.githooks/pre-push` refuses pushes targeting `main` (including deletion) and non-fast-forward updates to other branches.
- Each clone must set `git config --local core.hooksPath .githooks`. Local hooks are not a security boundary; never use `--no-verify`, edit around them or disable them to bypass this workflow.

GitHub cannot verify that a review came from a fresh subagent. That gate is enforced by this policy, the skills, the PR template and the recorded review, not by GitHub's approval count. If the repository becomes private again, the ruleset is lost on the free plan: stop and report rather than silently falling back to local-only enforcement.

## Verification, CI and security

- Prefer one documented set of real project checks locally and in CI. Update OPERATIONS and README with what actually works, and add a real job's name to the ruleset once that job exists. No fake placeholder workflow or check is added.
- CI runs on pull requests and should run on `main` after merge. Give `GITHUB_TOKEN` read-only default permissions and request only what a job needs. Pin third-party Actions to immutable commit SHAs; never expose secrets to untrusted pull-request code.
- CI is verification and candidate-image construction, not deployment. It still has no production credentials, does not publish its image and does not deploy. On `main` it retains the CI-built image for a separate, explicitly dispatched and protected release workflow. Merging remains separate from deploying; [OPERATIONS.md](OPERATIONS.md#deployment-model) records the triggers, approval, migration and rollback gates.
- SQLx checksums migration files byte-for-byte. `.gitattributes` pins `api/migrations/*.sql` to CRLF because production migration 1 was first applied from the original Windows checkout; changing its bytes makes `migrate-status` refuse the release. Keep the pin, never renormalize an applied migration and never edit `_sqlx_migrations`; the `release-checks` job guards the recorded checksum. An existing non-Windows clone with LF migration files will not get CRLF from an ordinary pull or `git checkout`: re-clone, or with a clean tree delete and restore the tracked files (`rm api/migrations/*.sql && git checkout -- api/migrations/*.sql`), then confirm `git ls-files --eol -- api/migrations/*.sql` reports `w/crlf`. Fresh checkouts already get CRLF.
- The repository is public: never put secrets, real child data, production credentials or unnecessary personal data in commits, PRs, issues or logs. Production data lives in the configured services, never in Git. New dependencies need a stated reason and free-tier/cost check, and their lockfiles are reviewed like code. Dependabot alerts and security updates, secret scanning and push protection are enabled. Secret-scanning non-provider patterns and validity checks remained disabled on the current plan on 2026-12-21; do not rely on them.

## Local disk and resource hygiene

This checkout is on D:. As of 2026-12-22, Docker Desktop's configured disk image location is `D:\Docker\DockerDesktopWSL`, with its WSL data disk at `disk\docker_data.vhdx`; Playwright browser downloads and several build caches still use C:. The Docker location is configurable, so confirm it in Docker Desktop settings before relying on this path. One verification session can create many GB of image layers, volumes, build cache and browser downloads and leave a large VHDX behind. Cleanup is part of delivery, not optional housekeeping.

### Before build or verification work

- Run `Get-PSDrive C`, `Get-PSDrive D`, `docker system df`, and check the host size of the configured Docker data VHDX; record the starting values. If either drive has less than 10 GB free, tell the user and clean or stop before building. Never start a heavy build with less than 5 GB free. Docker's live usage can be much smaller than the VHDX because the file does not shrink when images, volumes or cache are removed.
- Reuse a running stack where safe and rebuild only what the changes and required checks need. Prefer temporary clones and generated output on D:. If a tool supports relocating its browser or cache path (for example Playwright's `PLAYWRIGHT_BROWSERS_PATH`), use a D: location and note what was installed.
- Give every test stack an explicit Compose project name (for example `docker compose -p skill-trail-e2e ...`) so its containers, volumes and network are identifiable. Use disposable synthetic data only.

### At completion or handoff

- Stop stacks this session started with their explicit project name, including their volumes when the data is disposable. Remove only images, volumes, browser downloads and temporary clones this session created. Check `docker ps -a`, `docker images`, `docker volume ls` and `docker system df` to confirm what remains.
- Never run a blanket `docker system prune -a --volumes` or remove a resource merely because it is present. Preserve pre-existing learn-and-play images/volumes (`learn-and-play*`, `lap-*`, its database data) and other shared files. Docker's builder cache is global: prune it only when you can attribute it to this session or the user has approved; otherwise report the reclaimable amount and ask.
- Remove untracked generated output created for verification (`node_modules`, `dist`, `test-results`, and similar). Keep requested deliverables such as review screenshots, the user's `.env`, and anything you did not create. Never commit generated output.
- If this session started Docker Desktop, stop it after the stacks are down and, if no other work needs WSL, run `wsl --shutdown`. If it was already running or another project uses it, leave it alone and report that.
- Measure and report C: and D: free space, Docker usage and the configured VHDX's host file size after cleanup. On this PC, the Docker disk image location is currently `D:\Docker\DockerDesktopWSL` (`disk\docker_data.vhdx`), and Playwright's default browser cache is `C:\Users\Dima\AppData\Local\ms-playwright`. Removing images and volumes does not necessarily shrink the VHDX, so `docker system df` alone understates the file's host footprint. Reclaiming that internal free space requires an administrator to attach it read-only, compact it and detach it. Request that operation only with the user's explicit go-ahead, do not retry a cancelled UAC prompt, and report if it remains undone.
