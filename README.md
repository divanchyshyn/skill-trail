# Skill Trail

Skill Trail is a small, private, family-only web app for recording and visualizing a child's reading and writing progress. The learning happens in ordinary books and notebooks; the adult records what happened, and the child can see progress over time. It is a record-and-visualize tool, not a practice app: it supplies no lessons, exercises, reading texts or marking.

The first version is for one adult and one child, used in a browser on a phone, tablet or desktop. Both interfaces are available in Norwegian Bokmål and American English. The child defaults to Norwegian Bokmål and the adult to American English; each account remembers its own choice. Skill Trail is independent of learn-and-play, with its own repository, data, accounts and cloud resources.

## Status

**First reading loop complete; first guarded production release live at its custom domain.** The local slice now has the private family gate, separate adult and child passwords, books, manual readings, the stopwatch and confirmation step, shared progress with the aggregate time-per-page calculation and reading streak, and the child's saved Bokmål/English choice. It was independently reviewed and merged after the required checks passed; the user accepted the rendered adult and child screens. The first guarded release completed on 2026-12-22. The first-version scope is still incomplete: no family accounts have been initialized for production, writing, finished books and milestone recognition remain missing, and reading soft deletion exists but is not backup erasure. Current production state and procedures are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

The adult can correct book titles and readings, soft-delete a reading so it no longer appears in progress or totals, export the active data as one ZIP archive containing CSV files and a complete JSON copy, change the child's display name in the Child profile panel, and save English or Norwegian as their own interface language. Soft-deleted readings remain in the database for direct recovery and are omitted from the export; the previous display name is overwritten. Writing records, finished books and milestone recognition are not in this slice. The live release contains these safeguards. No family accounts have been initialized and no real child data is stored; account creation and real data use remain separate operator actions, not deployment tests. The production service is live in the European regions at <https://skilltrail.divanchyshyn.com/> as recorded in [docs/OPERATIONS.md](docs/OPERATIONS.md).

The adult workspace is split into Record, Progress, History, Books and Settings. Record leads with the stopwatch; History holds corrections and past-reading entry; Settings holds export and the child's name. The stopwatch survives section changes in the open page, and the chart and History page large histories. The child view and sign-in gate remain unchanged for now.

## Run it locally

Prerequisites: Docker Desktop with Linux containers, Docker Compose, and PowerShell. Run these commands from the repository root.

```powershell
Copy-Item .env.example .env
docker compose up -d --build
docker compose run --rm api skill-trail accounts init
```

The last command applies the database migrations and asks for the child's display name, the adult password and the child password, without echoing the passwords. Each password needs at least 8 characters. Setup is one-time: it refuses to overwrite accounts that already exist. Open <http://127.0.0.1:5173/> and sign in as Grown-up or Child. Keep using that exact address because `PUBLIC_ORIGIN` in `.env` must match the browser's origin.

The single development stack is the Vite dev server, API and local Postgres in `compose.yaml`. `.env` contains deliberately non-secret local defaults and is ignored by Git. The API health check is <http://127.0.0.1:8080/api/health>.

Stop the stack with `docker compose down`; this keeps local database volumes. `docker compose down -v` also deletes local database volumes and is destructive and intentional. Source changes are built into the images, so rerun `docker compose up -d --build` after changing API or web source. There is no source mount or live reload.

Schema changes are explicit; the server does not migrate on startup. In a fresh local database `accounts init` includes the migrations. After pulling a new migration into an existing local stack, run:

```powershell
docker compose run --rm api skill-trail migrate
```

An operator can reset one account's password with `docker compose run --rm api skill-trail accounts reset-password adult` (or `child`). That also signs out the account's existing sessions. There is no self-service recovery screen.

After signing in, the adult can change the child's display name in the Child profile panel. This overwrites the previous name and does not change the child's password, language or sessions.

The local commands above are not the production procedure. For the live Cloud Run service, follow [production account operations](docs/ACCOUNT-OPERATIONS.md). It runs the same CLI in a one-off Cloud Run Job, supplies credentials through a short-lived mounted Secret Manager file rather than an argument, environment variable or log, and removes the temporary resources. Do not point the local commands at production or add an account-creation HTTP route.

## Checks

All commands below were run from the repository root. Rust runs in Linux, never with the Windows host Cargo build. The test profile uses its own Postgres service and volume, not the development database.

| Check | Command |
| --- | --- |
| API formatting | `docker compose run --rm --no-deps api cargo fmt --all --check` |
| API lint, warnings denied | `docker compose run --rm --no-deps api cargo clippy --all-targets --all-features --locked -- -D warnings` |
| API unit and real-Postgres tests | `docker compose --profile test run --rm api-test cargo test --locked` |
| Frontend typecheck | `docker compose run --rm --no-deps web pnpm typecheck` |
| Frontend lint | `docker compose run --rm --no-deps web pnpm lint` |
| Frontend tests | `docker compose run --rm --no-deps web pnpm test` |
| Frontend production build | `docker compose run --rm --no-deps web pnpm build` |
| Release Docker build | `docker build --target runtime -t skill-trail:local .` |
| Release policy tests | `node --test .github/scripts/release/*.test.mjs` |
| Browser acceptance tests | see below; CI runs them in the `browser` job |

The CI workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the `api`, `web`, `image`, `browser` and `release-checks` jobs on pull requests and on `main`. It uses a throwaway local Postgres service, an isolated local Compose project and no repository or cloud secrets. The active `main` ruleset requires all five checks once the release-policy job exists on `main`. Passing CI does not release a change: CI has no cloud identity and does not publish its image. On `main` it keeps the CI-built image for the separately dispatched, protected workflow in [docs/OPERATIONS.md](docs/OPERATIONS.md#automated-release); setup is in [Automated release setup](docs/OPERATIONS.md#automated-release-setup).

### Browser acceptance tests

These run against a fresh, isolated Compose project on different ports, so they can run beside the development stack. They use only disposable test accounts and data. Node 24 and pnpm 11.28.5 are needed (the same versions as CI); on a machine using the bundled DSH runtime, run the same steps through its Node/pnpm.

```powershell
$env:API_PORT = '18080'
$env:WEB_PORT = '15173'
$env:PUBLIC_ORIGIN = 'http://127.0.0.1:15173'
$env:COOKIE_SECURE = 'false'
$env:E2E_BASE_URL = 'http://127.0.0.1:15173'
docker compose -p skill-trail-e2e down -v
docker compose -p skill-trail-e2e up -d --build
"Testleser`nSkillTrailAdult!2026`nSkillTrailChild!2026" | docker compose -p skill-trail-e2e run --rm -T api skill-trail accounts init --stdin
pnpm --dir web install --frozen-lockfile
pnpm --dir web exec playwright install chromium
pnpm --dir web test:e2e
docker compose -p skill-trail-e2e down -v
```

The passwords in that block are disposable test values, not secrets. The browser suite covers the private gate, adult manual entry and stopwatch flow, aggregate arithmetic, the streak, read-only child access, full interface language switching and persistence, adult corrections and soft deletion, an actual export download, the child display-name change, and the complete path at 360, 768 and 1280 CSS px. Visual character (acceptance criterion 8) is a human review, not an automated assertion.

## How changes are delivered

Every change goes through a short-lived feature branch, a pull request and self-review. A PR whose complete diff contains any non-Markdown file gets one independent fresh-context review by default and automatic resolution of findings; an extra review is requested only for an exceptional severe risk, an unresolved disagreement or a user request. A Markdown-only documentation PR skips that review and may be finalized directly after required checks pass; its PR records the docs-only exception. DSH handles the Git/GitHub mechanics and squash-merges at the applicable gate; the user owns product decisions, scope changes and deployment. The repository is public, so no secrets, real child data or unnecessary personal data belong in commits, pull requests, issues or logs.

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) is the full binding workflow. [AGENTS.md](AGENTS.md) is the short entry point for agents.

## Project documents

- [docs/PRODUCT.md](docs/PRODUCT.md) — the accepted first-version product definition: behaviour, rules, scope, non-goals, first slice and open decisions.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — the local slice's data model, access rules, API, calculation rules and stopwatch decisions.
- [docs/OPERATIONS.md](docs/OPERATIONS.md) — current production state, deployment strategy, guarded release setup and use, manual fallback and rollback procedures, troubleshooting and dated records.
- [docs/ACCOUNT-OPERATIONS.md](docs/ACCOUNT-OPERATIONS.md) — the sensitive operator procedures for production account setup and password reset.
- [docs/WORKING-AGREEMENT.md](docs/WORKING-AGREEMENT.md) — working constraints, code ownership, how DSH is used and the optional Rust-familiarity approach.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — the delivery contract: branches, PRs, one independent fresh-context review by default for non-Markdown changes with exceptional follow-ups only, the docs-only exception, automatic finding resolution, merge gates and CI.
- [spikes/cloud-run-neon/RESULTS.md](spikes/cloud-run-neon/RESULTS.md) — what the disposable hosting spike proved, its raw evidence, limitations and cleanup. It used US regions and a different Google account; those are historical and must not be reused for production. Real child data must be hosted in Europe.
- [docs/LEARNING.md](docs/LEARNING.md) — optional running notes for tools, crates and syntax encountered in the project.
- [AGENTS.md](AGENTS.md) — the project rules that guide DSH in this repository.
