# AGENTS.md — Skill Trail

## Purpose and sources of truth

Skill Trail is a private, family-only web app for recording and visualizing one child's reading and writing progress. It is a record-and-visualize tool, not a practice or teaching app. [docs/PRODUCT.md](docs/PRODUCT.md) is the accepted first-version definition of behaviour, scope, non-goals and open decisions; do not silently settle an open point. Cut the first slice rather than invent details.

At the start of build work, read [RUNBOOK.md](RUNBOOK.md), [docs/PRODUCT.md](docs/PRODUCT.md) and [docs/WORKING-AGREEMENT.md](docs/WORKING-AGREEMENT.md). The repository is durable memory; chat is not.

## Names

- Product: **Skill Trail**. Repository: `divanchyshyn/skill-trail` (local checkout `D:\Repositories\skill-trail`). Web: `skilltrail.divanchyshyn.com`.
- Code, identifiers and technical notes are English. The child UI is Norwegian Bokmål (default) or American English; the adult UI is English only. Do not reuse the old `skills…`/`skill-progress` names.

## Intended layout and stack

Status is **definition/scaffold**; no application code exists yet. Planned layout:

```text
api/                     Rust service: Cargo.toml, src/, migrations/, tests/, Dockerfile
web/                     React + TypeScript + Vite frontend
docs/                    product, working agreement, learning notes and later docs
spikes/cloud-run-neon/   historical spike — evidence, not the app skeleton
RUNBOOK.md               operator procedures
AGENTS.md                these project rules
```

One Rust service (Axum, Tokio, SQLx, Postgres) is meant to serve both the frontend production build and `/api/*`; there is no Worker proxy or separate frontend host by default. The hosting direction is Cloud Run + Neon. Do not build on the spike or create empty planning docs. Production hosting must be in Europe and follow RUNBOOK §4; the spike's US regions are not approved for real child data.

## Code ownership and explanations

**DSH writes essentially all code; I review and am not expected to write Rust at this stage.** The working assumption is DSH writes 99%+ of application code. The user owns product decisions, constraints, review and verification; DSH owns implementation.

- When a new tool, crate, command or syntax appears, give brief in-context orientation to the tooling, ecosystem and syntax: what it is, why it is here, and one small example from the change.
- No exercises, quizzes, prediction prompts, "write the first attempt" steps or coding work unless the user explicitly asks for hands-on mode. Never withhold a working implementation to test the user, or require them to write or reproduce code.
- [docs/LEARNING.md](docs/LEARNING.md) is optional running notes, not a graded log. Offer a closer read-only orientation only when the user asks.

## Working constraints

- Work in bounded slices. For architecture, auth, data shape or multi-file work, inspect first and give a short plan before editing: files, behaviour, tests, unfamiliar tools/syntax, risks. Make the smallest coherent change; if the plan is wrong, stop and explain before widening scope.
- Verify with evidence: run relevant checks, report exact commands and actual results, and state what was not verified. Add tests, update docs for user-visible or structural changes, record consequential choices, and keep changes related.
- Routine Git and GitHub mechanics are delegated to DSH for an approved change unless the user says otherwise: inspect state, use a short-lived branch, stage only intended files, commit, push and open a PR, then report the commit/PR and checks. Never force-push or rewrite shared history. Merging needs explicit user authorization and green required checks; deploying or creating cloud resources needs a separate explicit request. "Never ask" is an approval policy, not a sandbox.
- Family-only product, no public registration. Privacy by default: minimise child data, no third-party analytics or ad trackers, and no real child data until the family access gate and export/deletion safeguards exist and are tested.
- New dependencies need a reason: explain the need and alternative before adding a crate, npm package, DSH plugin or cloud service. Stay within the free tier with explicit cost guardrails: cap instances, keep the minimum at zero, run no keep-warm traffic, and treat budget alerts as tripwires, not caps. A paid-tier choice must be conscious.
- Secrets never enter Git, chat or images, and agents do not get production secrets. Do not read production secrets locally; use disposable test/build credentials and revoke temporary logins. Only placeholder examples may be committed. If a secret leaks, rotate it; deleting a message is not enough.
- Production uses a different Google account from the spike. Never reuse the spike's account, project, resources, billing identity or credentials; put no account addresses or billing IDs in the repo.
- Stay independent from learn-and-play: separate repo, data, accounts, cloud resources and credentials. Only the `divanchyshyn.com` domain on Cloudflare is shared.
- Never add a Windows Application Control exception for Cargo. Run Rust checks and builds in the Linux toolchain container per RUNBOOK §3.3; never disable the security feature.

## Commands are not created yet — add them with the code

No app scaffold, build, test, lint, migration, start or deploy command exists yet. Do not invent commands or present expected gates as working. When the code adds real commands, update this section and [README.md](README.md) in the same change with the exact working commands and one documented startup path (frontend dev server + API + local database). Replace RUNBOOK expectations with what works. Until then the expected gates — Rust formatting, tests, Clippy with warnings denied and a release/Docker build; frontend typecheck, lint, tests and production build; a real local Postgres database test — are expectations, not created commands. Report only commands actually run and their real results.
