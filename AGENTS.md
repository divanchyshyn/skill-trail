# AGENTS.md — Skill Trail

## Purpose and sources of truth

Skill Trail is a private, family-only web app for recording and visualizing one child's reading and writing progress. It is a record-and-visualize tool, not a practice or teaching app. [docs/PRODUCT.md](docs/PRODUCT.md) is the accepted first-version definition of behaviour, scope, non-goals and open decisions; do not silently settle an open point. Cut the first slice rather than invent details.

At the start of build work, read [docs/PRODUCT.md](docs/PRODUCT.md), [docs/WORKING-AGREEMENT.md](docs/WORKING-AGREEMENT.md) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). For production work, read [docs/OPERATIONS.md](docs/OPERATIONS.md); read [docs/ACCOUNT-OPERATIONS.md](docs/ACCOUNT-OPERATIONS.md) only for shared access-password operations. The repository is durable memory; chat is not.

## Delivery workflow — mandatory

Read [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) before changing anything; it is binding.

- `main` changes only through merged pull requests. Sync and create a short-lived branch before editing. Never commit or push to `main`, force-push or rewrite shared history. Confirm `core.hooksPath` is `.githooks`; never use `--no-verify` or bypass a hook.
- Use `.agents/skills/deliver-change/SKILL.md` for every change. A PR whose complete diff contains any non-Markdown file gets one independent fresh-context review through `subagent` (never `subagent_fork`) following `.agents/skills/review-change/SKILL.md`. Do not add a second reviewer up front. A documentation-only PR (only `*.md` files in the diff) skips that mandatory review and may be finalized directly after self-review and green required checks; record `Independent review: not required — Markdown documentation only` in the PR. Never split a code change from its docs to use this exception.
- Resolve findings automatically when a PR was reviewed: fix valid blocker and should-fix findings with tests, record every disposition and evidence in the PR, push, and rerun the relevant checks. Do not request a fresh reviewer after routine fixes. Request one extra fresh-context review only for an exceptional severe issue (security, privacy, authentication/authorisation, secret exposure, data loss, unsafe migration/export/deletion, or a major correctness/CI risk), an unresolved disagreement over a finding, or the user's request; record the reason. If a blocker remains after that extra review, stop and escalate to the user. Stop for product, scope or risk decisions.
- With green required checks, every blocker and should-fix resolved with evidence, and, for a non-documentation PR, its required independent review completed, DSH squash-merges without a separate approval, deletes the branch, updates `main`, and reports the PR, review, checks and merge commit. Roll back with a revert PR. Deployment needs a separate explicit request. Stop if review is required but unavailable, or if repository state or enforcement is unexpected.

## Names

- Product: **Skill Trail**. Repository: `divanchyshyn/skill-trail` (local checkout `D:\Repositories\skill-trail`). Web: `skilltrail.divanchyshyn.com`.
- Code, identifiers and technical notes are English. The interface supports Norwegian Bokmål and American English, with one saved app-wide language choice (American English by default) that applies to everyone who signs in. Do not reuse the old `skills…`/`skill-progress` names.

## Current layout and stack

The first reading loop is implemented, independently reviewed and merged; the user accepted the rendered screens on 2026-12-21. At the last recorded production check on 2026-12-22, the first guarded production release was live in the approved European regions at <https://skilltrail.divanchyshyn.com/> with the migrated production database. That release predates the single shared-access change and the finished-books change now in the repository; at that recorded checkpoint production had not initialized family access or stored real child data. The current code has one shared password-protected workspace and one saved app-wide language, plus reading correction, soft deletion, export of active data, and optional per-book finish dates with an all-time finished-book count. There are no accounts, roles, child view, child profile or display names; anyone who signs in can use every feature. Writing and milestone recognition are still missing, and soft deletion is not backup erasure. The first-version scope is not complete. See [docs/OPERATIONS.md](docs/OPERATIONS.md). Current layout:

```text
.agents/skills/          delivery and independent-review skills
.githooks/               local main-branch guards (configured per clone)
.github/                 PR template, CI, guarded release and traffic-rollback workflows
api/                     Rust service: Cargo.toml, src/, migrations/, tests/
web/                     React + TypeScript + Vite frontend, unit and browser tests
compose.yaml             local Postgres, API and frontend dev server
Dockerfile               development/check stages and the single release image
docs/                    product, working agreement, learning notes and later docs
spikes/cloud-run-neon/   historical spike — evidence, not the app skeleton
AGENTS.md                these project rules
```

One Rust service (Axum, Tokio, SQLx, Postgres) serves both the frontend production build and `/api/*`; there is no Worker proxy or separate frontend host by default. During local development Vite runs in the web container and proxies `/api` to the API container. Production uses Cloud Run + Neon in Europe as recorded in [docs/OPERATIONS.md](docs/OPERATIONS.md); the historical spike's US regions are not approved for real child data.

## Code ownership and explanations

**DSH writes essentially all code; I review and am not expected to write Rust at this stage.** The user owns product decisions, review and verification; DSH implements.

- When a new tool, crate, command or syntax appears, give brief in-context orientation to the tooling, ecosystem and syntax: what it is, why it is here, and one small example from the change.
- No exercises, quizzes, prediction prompts, "write the first attempt" steps or coding work unless the user explicitly asks for hands-on mode. Never withhold a working implementation to test the user, or require them to write or reproduce code.
- [docs/LEARNING.md](docs/LEARNING.md) is optional running notes, not a graded log. Offer a closer read-only orientation only when the user asks.

## Working constraints

- Work in bounded slices. For architecture, auth, data shape or multi-file work, inspect first and give a short plan before editing: files, behaviour, tests, unfamiliar tools/syntax, risks. Make the smallest coherent change; if the plan is wrong, stop and explain before widening scope.
- Verify with evidence: run relevant checks, report exact commands and actual results, and state what was not verified. Add tests, update docs for user-visible or structural changes, record consequential choices, and keep changes related.
- Family-only product, no public registration. Privacy by default: minimise child data, no third-party analytics or ad trackers, and no real child data until the family access gate and export/deletion safeguards exist and are tested.
- New dependencies need a reason: explain the need and alternative before adding a crate, npm package, DSH plugin or cloud service. Stay within the free tier with explicit cost guardrails: cap instances, keep the minimum at zero, run no keep-warm traffic, and treat budget alerts as tripwires, not caps. A paid-tier choice must be conscious.
- The repository is public. Secrets never enter Git, chat or images, and agents do not get production secrets. Do not read production secrets locally; use disposable test/build credentials and revoke temporary logins. Only placeholder examples may be committed. If a secret leaks, rotate it; deleting a message is not enough.
- Production uses a different Google account from the spike. Never reuse the spike's account, project, resources, billing identity or credentials; put no account addresses or billing IDs in the repo.
- Stay independent from learn-and-play: separate repo, data, accounts, cloud resources and credentials. Only the `divanchyshyn.com` domain on Cloudflare is shared.
- Never add a Windows Application Control exception for Cargo. Run Rust checks and builds in the Linux toolchain container as described in [README.md](README.md#checks); never disable the security feature.
- Local disk hygiene is part of done on this PC: the checkout is on D:, Docker Desktop's configured WSL data disk is at `D:\Docker\DockerDesktopWSL` (VHDX under `disk\`), and Playwright plus some build caches still use C:. Before build-heavy work, record `Get-PSDrive C`, `Get-PSDrive D`, `docker system df` and the Docker data VHDX's host file size; if either drive has less than 10 GB free, tell the user and clean or stop before building, and never start with less than 5 GB free. At handoff, follow [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#local-disk-and-resource-hygiene): stop only stacks this session started, remove only session-owned images, volumes, generated browser downloads and temporary output explicitly, never blanket-prune or delete shared learn-and-play resources, and report measured free space on both drives, live Docker usage, the VHDX size and whether Docker was left running. Removing images does not automatically shrink the VHDX. Do not silently leave disk growth for the user to discover.

## Commands

These are the real commands, run from the repository root; [README.md](README.md) has the full startup, migration, access and browser-test detail. Keep this section, the README and the relevant production documentation in step when commands change.

- Start: copy `.env.example` to `.env`, `docker compose up -d --build`, then one-time `docker compose run --rm api skill-trail access init` (applies migrations, prompts without echo). Use <http://127.0.0.1:5173/>; health is <http://127.0.0.1:8080/api/health>. Later schema: `docker compose run --rm api skill-trail migrate`. Operator password reset: `docker compose run --rm api skill-trail access reset-password`.
- Production access password: use the one-off Cloud Run Job procedure in [docs/ACCOUNT-OPERATIONS.md](docs/ACCOUNT-OPERATIONS.md); the local access commands above are for the local stack only. Never put the shared access password in command arguments, environment variables, logs or Git, and never expose an access-operation endpoint in the serving image.
- API: `docker compose run --rm --no-deps api cargo fmt --all --check`; `docker compose run --rm --no-deps api cargo clippy --all-targets --all-features --locked -- -D warnings`; `docker compose --profile test run --rm api-test cargo test --locked`.
- Web: `docker compose run --rm --no-deps web pnpm typecheck`; `... web pnpm lint`; `... web pnpm test`; `... web pnpm build`.
- Release image: `docker build --target runtime -t skill-trail:local .`.
- Browser acceptance: the isolated-stack and Playwright steps are recorded in README; CI runs them as the `browser` job. The `api`, `web`, `image`, `browser` and `release-checks` names are required on `main`.
- Production release: after the one-time setup in [docs/OPERATIONS.md](docs/OPERATIONS.md#automated-release-setup), the operator dispatches `Release to production` on `main`; rollback uses its separate workflow. It promotes the CI-built digest through a protected environment and keyless Google identity. CI still does not deploy, and merging never grants release permission.

Run Rust checks and builds in the Linux container image; do not use host Cargo build/test. Do not claim a command exists unless it is recorded here and actually runs. Report exact commands and actual results, including gaps.
