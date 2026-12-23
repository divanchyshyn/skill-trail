# Skill Trail — working agreement

> Companion to [`DEVELOPMENT.md`](DEVELOPMENT.md) and [`OPERATIONS.md`](OPERATIONS.md). Those
> documents contain the binding workflow and live procedures; this file records the constraints and
> habits behind them. Last revised 2026-12-23.

## 1. Outcomes and fixed choices

Three outcomes, in order:

1. A small tracker and practice site that you and your son actually use.
2. You become comfortable directing DeepSeek Harness: stating an outcome, planning when useful and
   checking evidence.
3. Along the way, you get familiar with Rust's tooling, ecosystem and syntax. This is a supporting
   goal, not the main focus, and it does not require you to write code.

**Code ownership:** DSH writes essentially all application code (the working assumption is 99%+).
You own the product decisions, constraints, review and verification. At this stage you do not intend
to write Rust yourself; the learning goal is familiarity, not becoming the implementer.

Agreed for the first usable version:

- **Name and home:** Skill Trail, at `skilltrail.divanchyshyn.com`, in the public repository
  `divanchyshyn/skill-trail` (created 2026-12-21; local checkout `D:\Repositories\skill-trail`).
- **Audience: family only.** You and your son; one shared password-protected family workspace, not
  public registration. The operator sets one shared password. There are no separate adult and
  child accounts, roles, read-only child view, child profile or display-name fields, and anyone
  who signs in can use every workspace feature.
- **Languages: Norwegian and English.** The app must support both with one saved app-wide language
  choice; code, identifiers and technical notes stay in English. The language choice belongs in
  the first UI slice.
- **Independent from learn-and-play.** Separate GitHub repo, data, accounts, cloud resources and
  credentials. The only shared thing is the `divanchyshyn.com` domain on Cloudflare.
- **Preferably free.** No surprise bills. New services need an explicit free-tier fit and
  guardrails.
- **Privacy for a child's data.** Collect only what the tracker needs; no third-party analytics or
  ad trackers by default. Decide export and deletion before real data is stored.
- **Production Google account:** you intend to use a different Google account from the one used
  for the disposable spike. Do not copy the spike's account, billing identity, project or
  credentials into production. Account details belong in the operator's local session, not in the
  repository.

The agreed product definition is in [`docs/PRODUCT.md`](PRODUCT.md), including the single
shared-access and finished-books decisions and its remaining open points in §6. Implementation
details beyond those decisions belong to the build design.

## 2. Technology choice in one paragraph

We tested **one ordinary Rust service** (Axum, Tokio, SQLx, Postgres) on **Cloud Run** (`us-central1`)
with **Neon Postgres** (`aws-us-east-2`), reached through **Cloudflare-managed DNS** at
`skilltrail.divanchyshyn.com`. The service can serve both the frontend and `/api/*`; there is no
Worker proxy or separate frontend host by default. This is a conventional Rust stack with a broad
ecosystem to become familiar with, and it uses accounts you already have. The disposable spike
passed once; its measurements, caveats and cleanup are in
[`spikes/cloud-run-neon/RESULTS.md`](../spikes/cloud-run-neon/RESULTS.md).

The spike's US locations are historical evidence, not the production plan. Real child data must be
hosted in Europe; the production settings and live resources are recorded in
[`OPERATIONS.md`](OPERATIONS.md#production-settings).

Alternatives considered and why they were not chosen first:

| Option | Fit and trade-off |
|---|---|
| Cloud Run + Neon | Validated once. Conventional Rust; billing account and setup overhead exist, so stay inside the documented free allowance. |
| Cloudflare Workers Rust/Wasm + D1 | Single provider and simpler deployment, but `workers-rs`, WebAssembly, D1 SQL and a 10 ms Free CPU limit teach a narrower Rust stack and leave Neon unused. |
| Fly.io + Neon | Normal Rust containers with a simpler deploy; `$5` monthly usage credit after adding a card is less predictable than the Cloud Run always-free allowance. |
| Render Free + Neon | Normal Rust containers, but free services sleep after 15 minutes and can take about a minute to wake. Poor fit for a child opening the site spontaneously. |

Cloudflare proxying worked after the Cloud Run certificate was ready. We use DNS-only first during
certificate provisioning. Proxying can be enabled later as a deliberate, tested change; certificate
renewal behind the proxy has not yet been observed.

## 3. How to work in DeepSeek Harness

DSH is effective at exploring a repo, using tools, running checks and carrying a task through many
steps. One long chat is a poor source of truth because context is compacted and fresh sessions
start without it. **The repository is durable memory; sessions are short-lived work areas.**

When the project repo exists, keep the always-loaded context small:

- `AGENTS.md` — short, stable project rules: stack, exact commands, conventions, safety/cost
  boundaries, definition of done, code ownership and explanation preferences.
- `docs/DEVELOPMENT.md` — the binding delivery workflow: branches, PRs, independent review,
  automatic finding resolution and merge gates.
- `README.md` — the human entry point and links.
- `docs/PRODUCT.md` — agreed requirements, definitions and non-goals.
- `docs/LEARNING.md` — optional running notes: tools, crates, commands and syntax you encounter,
  what they do and what still feels unfamiliar.
- `docs/WORKING-AGREEMENT.md` — this file, once copied into the repository.
- `docs/OPERATIONS.md` — live production state, deployment model, release and recovery procedures.
- `docs/ACCOUNT-OPERATIONS.md` — sensitive production shared-access password setup and reset
  procedures.
- `docs/ARCHITECTURE.md`, `docs/DECISIONS.md` — add only when there is real content. Do not create
  empty paperwork.

DSH discovers the project root through `.git` and loads `AGENTS.md` from the root downward
automatically. A changed instruction file becomes visible on the next filesystem touch or session
resume; starting a fresh session is the simplest way to be sure. Keep `AGENTS.md` to roughly two
pages — it is paid for in attention every session. GitHub issues are optional; a clear task in a
prompt is enough at first.

### Which DSH feature for what

| Mechanism | Use it for | Avoid |
|---|---|---|
| Normal session | One bounded task, question or review | “Build the whole website” in one run |
| `/plan` | Design-heavy change: explore and produce a plan for review before implementation | Treating plan mode as a security boundary; it guides but does not restrict tools |
| Goal | One bounded multi-turn outcome with a testable finish line | “Learn Rust”, unrelated objectives, vague work |
| Project skills: `.agents/skills/<name>/SKILL.md` | `deliver-change` for every change and `review-change` for independent reviews; add others only once a procedure is stable | Ad-hoc workflows that skip the delivery gates |
| Subagent with fresh context | One independent read-only review by default for every PR that contains a non-Markdown file; an exceptional follow-up only under DEVELOPMENT.md §5. Markdown-only PRs skip this review and may be finalized directly | Author self-review, `subagent_fork`, or routine repeated reviews as the independent review |
| Workflows / many agents | Later, only for genuinely independent fan-out work | Not needed for the first milestones |

`/plan` is the Web UI plan-mode command in the installed DSH version. If the current preset does not
expose it, use the same prompt without the slash and say “do not edit yet”. A plan review is a
conversation checkpoint, separate from the tool-approval policy.

### Default session rhythm

1. **Frame — human, about two minutes.** State outcome, acceptance check, non-goals and whether
   this is a build, optional orientation or review session. Reference files with `@path` only when
   helpful. Unless you explicitly ask otherwise, DSH implements the code.
2. **Investigate and plan — DSH.** Ask for a short plan: files, behaviour, tests, unfamiliar
   tools/syntax and risks. Approve or redirect before edits on architecture, auth, data shape or
   multi-file work.
3. **Branch and build the smallest coherent slice.** DSH creates a short-lived branch from
   up-to-date `main`; one behaviour end to end beats five half-built layers.
4. **Verify with evidence.** DSH reports exact commands and results. “Should work” is not evidence.
5. **Independent review when required — DSH.** DSH opens a PR with the template. If the complete
   diff contains any non-Markdown file, one fresh-context reviewer subagent reviews the exact pushed
   head. Do not launch a second reviewer by default, even for sensitive changes. A Markdown-only
   documentation PR skips that review and is finalized directly after self-review and required
   checks; a reviewer is optional. You may read the PR and ask for explanations. DSH briefly
   explains unfamiliar tools, crates or syntax in context when you ask; you are not expected to write
   or reproduce code.
6. **Resolve and close — DSH.** For reviewed PRs, DSH fixes valid blockers and should-fix
   findings, records each disposition and evidence, pushes, and reruns the relevant checks. A routine
   fix does not trigger another review. DSH requests one extra review only for a severe issue such
   as a security, privacy or data-loss risk, an unresolved disagreement over a finding, or your
   explicit request; it records the reason. If a blocker remains after that extra review, DSH stops
   and asks you. Findings are handled automatically unless a product, scope or risk decision is
   needed. Once required checks are green and all findings are resolved, DSH squash-merges without
   a separate approval, cleans up and reports the PR, review status (or docs-only exception), checks
   and merge commit. CI must be green once it exists.

The full gate is in [`docs/DEVELOPMENT.md`](DEVELOPMENT.md). You can ask to hold any change;
deployment still needs its own explicit request and production gate. DSH stops and reports
unexpected Git state, missing review capability or missing enforcement rather than bypassing a
hook, force-pushing, rewriting shared history or merging without the gates. CI verifies changes
but does not deploy them; the current manual model and its trade-offs are in
[`docs/OPERATIONS.md`](OPERATIONS.md#deployment-model).

## 4. Rust familiarity — optional and agent-led

**Default:** DSH writes the code. You do not need to write any Rust at this stage, and no task should
be turned into a coding exercise unless you explicitly ask for one. Your familiarity goal is to
recognise the tooling, ecosystem and syntax as they show up in the real project.

What you will gradually encounter, in context:

- **Tooling:** `rustc`, `cargo` (build, test, run, add), `rustfmt`, Clippy, `Cargo.toml` vs
  `Cargo.lock`, Docker for the Windows Application Control workaround, and the Cloud Run deploy
  commands.
- **Ecosystem:** crates, modules, dependency versions, Axum (HTTP), Tokio (async runtime), SQLx
  (Postgres queries and migrations), Serde (JSON), tracing, and the frontend toolchain.
- **Syntax and idioms:** `let`/`fn`, structs, enums and `match`, `Option`/`Result` and `?`, ownership
  and borrowing, iterators/closures, modules, `async`/`await`, and traits/generics when they appear.

How the familiarity happens by default:

- When a new tool, crate, command or syntax appears, DSH gives a **brief explanation in context**:
  what it is, why it is here, and one small example from the change. No generic Rust course.
- You can ask “what is this?”, “why is this command needed?”, or “what happens if I run it?” at
  any time, including during implementation. The agent should answer without taking you away from
  the main task or expecting you to produce code.
- The agent may note the term in `docs/LEARNING.md`: what it is, where it appears, and what to look
  at next time. Your own notes are optional.
- For a closer look, ask for a read-only **orientation session**: it walks through one real file,
  command or crate, its role in the workflow, and the syntax visible there. No edits, no quiz and
  no coding assignment.
- If you later want hands-on practice, say so explicitly (for example, “hands-on mode: I will write
  this slice”). Only then should the agent switch to exercises, prediction prompts or holding back
  implementation for you.

Useful questions to ask while reviewing: What is this file? What is a crate? Why do we need a
migration? What does `?` do here? Why does Cargo run in Docker on this PC? What happens when the
service scales to zero? The goal is confidence in reading and working with the project, not Rust
mastery before the site exists.

## 5. Guardrails and definition of done

- **“Never ask” is an approval policy, not a sandbox.** DSH will not pause before commands. Plan mode
  is guidance, not enforcement. Real boundaries are the branch rules and review requirements,
  separate accounts and credentials, budget limits, product and risk decisions, and the production
  deploy gate.
- **The repository is public.** Secrets, production credentials, real child data and unnecessary
  personal information never enter commits, PRs, issues, logs or the working tree. The `main`
  ruleset and local hooks enforce the branch workflow; never bypass them.
- **Agents do not get production secrets.** Test and build with disposable credentials. Do not read
  production secrets locally, commit them, paste them into chat, or write them into images. Put
  production secrets in a secret manager; revoke temporary logins when done.
- **Use the production Google account only for production.** Verify the active account before
  creating any resource; never reuse the spike's identity or resources. Do not store account
  addresses or billing IDs in this repo.
- **Secrets never enter Git.** Commit `.env.example`/`.dev.vars.example` placeholders only. Ignore
  `.env`, `.dev.vars`, local credential files and build outputs from day one. If a secret leaks,
  rotate it; deleting a message is not enough.
- **New dependencies need a reason.** The agent explains the need and alternative before adding a
  crate, npm package, DSH plugin or cloud service.
- **Keep the cost guardrails explicit.** Budget alerts are tripwires, not hard caps. Scale to zero,
  cap instances, keep no keep-warm job, clean up images, check billing monthly. A feature requiring
  a paid tier is a conscious decision.
- **Privacy by default for a child's data.** Minimise data; no analytics or ad trackers by default;
  plan export/deletion before launch. Do not load real child data before the family access gate
  exists.
- **No Windows Application Control exception for Cargo.** Freshly built unsigned Cargo/build-script
  binaries are blocked on this machine (`os error 4551`). Run Rust checks/builds in the Linux
  container. Use the official toolchain container; never disable the security feature.

Definition of done for a change:

- delivered on a short-lived branch and merged through a PR after required checks are green; a PR
  containing any non-Markdown file also needs one fresh-context independent review by default, with
  every blocker and should-fix finding resolved with evidence. An extra review is exceptional under
  DEVELOPMENT.md §5. A Markdown-only docs PR is finalized directly and records that review was not
  required;
- acceptance criteria met; working tree contains only related changes;
- appropriate tests added; relevant checks pass and exact commands/results are reported;
- user-visible or structural changes update docs; consequential choices are recorded;
- no secret, unnecessary personal data or production credential is added to repo or session;
- any new dependency or cost/service impact is explained;
- DSH briefly explains unfamiliar tools or syntax in context if you ask; you are not required to
  write or reproduce any code.

## 6. Why the first proposal changed

The first version repeated learn-and-play's documentation as proof, before it had a real
deployment. It also assumed a Worker proxy, public multi-user accounts and a large process upfront.
It also expected you to write Rust every milestone; that was not the right default. DSH now owns
the code and Rust familiarity is optional and agent-led. We corrected those assumptions, tested the
hosting path with a disposable spike, and reduced the process to the steps you will actually use. See
[`spikes/cloud-run-neon/RESULTS.md`](../spikes/cloud-run-neon/RESULTS.md) for evidence and
[`OPERATIONS.md`](OPERATIONS.md) for current production state and procedures.
