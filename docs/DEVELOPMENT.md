# Skill Trail — development workflow

> Binding for every change after the workflow setup commit of 2026-12-21. [AGENTS.md](../AGENTS.md) is the short agent entry point; this file is the full delivery contract. Product behaviour comes from [docs/PRODUCT.md](PRODUCT.md), working constraints from [docs/WORKING-AGREEMENT.md](WORKING-AGREEMENT.md), and operator procedures from [RUNBOOK.md](../RUNBOOK.md).
>
> The setup commit is the last direct change to `main`; the new process starts with the next session. Read-only questions and review-only sessions do not need a branch unless they turn into edits.

## Principles

- `main` is the working line. It changes only through a reviewed pull request, never by a direct commit or push.
- One branch and PR per outcome. Keep changes small enough to review and verify coherently.
- Evidence beats claims: report exact commands and actual results, including what was not verified.
- The author's self-review is required but never counts as the independent review. Every PR gets a fresh-context reviewer subagent.
- Fix valid review findings automatically. Stop for the user only when a product, scope, risk or cost decision is needed, or when a review round limit or blocker requires it.

## Roles

- **User:** product owner. Sets outcomes, acceptance criteria, non-goals and constraints; makes product, risk, cost and deployment decisions; reviews the PR record when they want to and may ask to hold any change.
- **Implementing DSH agent:** owns the branch, implementation, tests, docs, self-review, PR, reviewer dispatch, finding resolution, merge and cleanup.
- **Reviewer DSH subagent:** an independent reviewer with fresh context, not a fork of the implementing conversation. It is read-only: no edits, commits, pushes, merges, or changes to the PR. The implementing agent records its structured findings in the PR.

## 1. Preflight and branch

Before editing, the implementing agent:

1. Runs `git status --short --branch`. If there are unrelated uncommitted changes or unexpected Git state, stop and report; never stash, reset, discard or overwrite someone else's work.
2. Confirms `git config --local --get core.hooksPath` returns `.githooks`. In a fresh clone, set it with `git config --local core.hooksPath .githooks`. Never use `--no-verify` or bypass a hook.
3. Fetches `origin`, updates local `main` by fast-forward only, and creates a short-lived branch from it. If a branch for the same task already exists and has pushed commits, continue on it rather than starting over. If `main` cannot be fast-forwarded, stop and report.
4. Reports the branch in the work summary. Read-only inspection or a review request does not require a branch.

Allowed branch names use a lowercase kebab-case slug: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `refactor/<slug>`, `test/<slug>` or `chore/<slug>`. Keep one outcome per branch and delete it after merge.

The implementing agent owns the Git mechanics. Do not ask the user to create branches, commit, push or open PRs.

## 2. Implement, self-review and verify

For architecture, authentication, data-shape or multi-file work, inspect and give a short plan before editing and wait for approval as required by [AGENTS.md](../AGENTS.md) and RUNBOOK §3.4. Build the smallest coherent change.

- Add or update tests with the behaviour. Add regression tests for bug fixes.
- Use only commands that actually exist in [AGENTS.md](../AGENTS.md) or [README.md](../README.md); do not invent project commands. Report the exact command and actual result. If a check cannot run, say so and why.
- Update docs for user-visible or structural changes and record consequential choices.
- Self-review the full diff before requesting review: look for unintended files, secrets, generated output, missing tests, acceptance gaps and unclear changes. Fix what you find. This is preparation, not the independent review.
- Stage only intended files and confirm the staged diff. Never commit `.env`, credentials, real child data, personal data or build output.

Brand-new code must arrive with its real checks. The first code-scaffold PR must add project commands, update README/AGENTS/RUNBOOK, and add a CI workflow that runs the same gates (formatting, lint, tests, build, database test where applicable). Until then, documentation and configuration changes are verified with static checks and no app command is claimed to exist.

## 3. Pull request

Push the branch and open a PR for every change, however small. Use `.github/PULL_REQUEST_TEMPLATE.md` and fill every relevant section. A draft PR is fine while work is in progress; independent review and merge gates apply only once it is ready.

- Title: conventional style, for example `feat: add reading entry`, `fix: correct time-per-page total`, `docs: clarify privacy rules`. The PR title becomes the squash commit title.
- Body: outcome and linked task (an issue is optional), acceptance criteria, non-goals, changes, verification with exact commands/results and gaps, risk notes, independent-review record, and open follow-ups. Do not claim checks that did not run.
- Keep unrelated cleanup out. If a change cannot be reviewed coherently, split it into smaller PRs.

## 4. Independent review — required on every PR

After local checks pass and the PR is ready, the implementing agent launches the reviewer(s):

- Use the normal `subagent` tool with fresh context. Never use `subagent_fork`, the implementing conversation, or a reviewer that has seen the author's private reasoning as the independent review.
- Give the reviewer the PR number or URL, the full base and head SHAs, the user's outcome and acceptance criteria, the relevant docs, and `.agents/skills/review-change/SKILL.md`. Tell it to review the pushed commit, not the working tree.
- Every PR gets **at least one** independent reviewer. Launch a **second** independent reviewer when the diff touches authentication or authorisation, child or personal data, schema/migrations/deletion/export, secrets/cloud/IAM, dependencies or lockfiles, or CI workflows. Launch the two in parallel and do not show one the other's findings.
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

## 5. Resolve findings and re-review

The implementing agent verifies and addresses **every** finding; nothing is silently ignored.

1. Valid blocker or should-fix: fix it in the same branch, add or update a regression test, update docs, rerun the relevant checks, push, and record the finding ID with the fix commit and evidence. Fix these automatically without asking the user unless the fix changes product behaviour or scope, adds a dependency/cost/cloud resource, requires a risk or privacy decision, or reveals conflicting requirements.
2. Nit: fix it when small and in scope, or record it explicitly as a follow-up.
3. False positive or unsuitable fix: reply with concrete evidence. A fresh reviewer decides whether the finding stands; if disagreement remains, escalate to the user rather than dismissing it.

Any new commit after a review invalidates that verdict for merge. A **new** fresh-context reviewer subagent must review the new head and verify that prior blockers/should-fix findings are actually resolved. Review rounds are capped at **three** per PR; if blockers remain after round three, stop and report the unresolved findings and choices to the user. If fresh subagent review is unavailable, do not merge.

## 6. Merge and close

DSH squash-merges **without a separate per-PR approval** only when all of these are true:

- required checks are green on the exact reviewed head (or, before CI exists, the relevant documented checks and static checks have been run and reported);
- the latest independent review of that exact head is `clean`, with no unresolved blocker or should-fix;
- the branch includes the latest `main`, and any conflict resolution has been verified and reviewed;
- the diff contains only intended changes, the PR description is accurate, and there are no secrets or real child data;
- the user has not asked to hold the change.

Then DSH squash-merges (squash is the only allowed merge method), deletes the branch, updates local `main` without rewriting history, cleans up the local branch after confirming the merge, and reports the PR, review summary, exact checks, merge commit and anything unverified. The user is notified and can review the PR record; no wait for permission is required. Deployment still requires its own explicit request and the production gate in RUNBOOK; merging is not deploying.

If any gate fails, do not merge. Report what failed and what happens next. Roll back a bad change with a revert commit in a new PR under this same workflow; never force-push `main`.

## Enforcement

The repository is public on GitHub Free. An active repository ruleset targets the default branch `main` and has no bypass actors. It requires a pull request before merging (zero required GitHub approvals because there is one account, stale-review dismissal on push, review-thread resolution, squash-only merges), requires linear history, blocks deletion, and blocks non-fast-forward/force pushes. Required status checks are added to the ruleset with the first real CI jobs; no placeholder check name is invented.

Local hooks are a fast backstop for this checkout:

- `.githooks/pre-commit` refuses commits while the current branch is `main`.
- `.githooks/pre-push` refuses pushes targeting `main` (including deletion) and non-fast-forward updates to other branches.
- Each clone must set `git config --local core.hooksPath .githooks`. Local hooks are not a security boundary; never use `--no-verify`, edit around them or disable them to bypass this workflow.

GitHub cannot verify that a review came from a fresh subagent. That gate is enforced by this policy, the skills, the PR template and the recorded review, not by GitHub's approval count. If the repository becomes private again, the ruleset is lost on the free plan: stop and report rather than silently falling back to local-only enforcement.

## Verification, CI and security when code arrives

- Prefer one documented set of real project checks locally and in CI. The first code PR adds the CI workflow and the required check names to the ruleset; update RUNBOOK and README with what actually works. No fake placeholder workflow is added now.
- CI runs on pull requests and should run on `main` after merge. Give `GITHUB_TOKEN` read-only default permissions and request only what a job needs. Pin third-party Actions to immutable commit SHAs; never expose secrets to untrusted pull-request code.
- The repository is public: never put secrets, real child data, production credentials or unnecessary personal data in commits, PRs, issues or logs. Production data lives in the configured services, never in Git. New dependencies need a stated reason and free-tier/cost check, and their lockfiles are reviewed like code. Dependabot alerts and security updates, secret scanning and push protection are enabled. Secret-scanning non-provider patterns and validity checks remained disabled on the current plan on 2026-12-21; do not rely on them.
