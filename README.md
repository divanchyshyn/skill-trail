# Skill Trail

Skill Trail is a small, private, family-only web app for recording and visualizing a child's reading and writing progress. The learning happens in ordinary books and notebooks; the adult records what happened, and the child can see progress over time. It is a record-and-visualize tool, not a practice app: it supplies no lessons, exercises, reading texts or marking.

The first version is for one adult and one child who share one workspace, used in a browser on a phone, tablet or desktop. The interface is available in Norwegian Bokmål and American English. One saved app language applies to the whole workspace; it defaults to American English and is shared by everyone who signs in. Skill Trail is independent of learn-and-play, with its own repository, data, cloud accounts and resources.

## Status

**First reading loop complete; first guarded production release live at its custom domain.** The current code has one shared password-protected workspace, books with optional finish dates, manual readings, the stopwatch and confirmation step, shared progress with the aggregate time-per-page calculation, reading streak and all-time finished-book count, and one saved app-wide Bokmål/English language choice. It was independently reviewed and merged after the required checks passed; the user accepted the rendered first-slice screens. The first guarded release completed on 2026-12-22 and predates the single shared-access change and the finished-books change. The first-version scope is still incomplete: the last recorded production state has not initialized family access and holds no real child data; writing and milestone recognition remain missing; and reading soft deletion exists but is not backup erasure. Current production state and procedures are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

Anyone who signs in can mark a book finished with a finish date, change that date or mark it unfinished; correct book titles and readings; soft-delete a reading so it no longer appears in progress or totals; export the active data as one ZIP archive containing CSV files and a complete JSON copy; and change the one saved interface language. There are no accounts, roles, read-only child view, child profile or display names. Soft-deleted readings remain in the database for direct recovery and are omitted from the export. Writing records and milestone recognition are not in this slice. The export JSON is format version 3: books carry `finishedOn` (null when unfinished), and `books.csv` has a final `finished_on` column whose value is empty for unfinished books. `settings.language` remains and there is no `profile` object. No real child data is stored; setting the access password and entering real data remain separate operator actions, not deployment tests. The production service is live in the European regions at <https://skilltrail.divanchyshyn.com/> as recorded in [docs/OPERATIONS.md](docs/OPERATIONS.md).

The shared workspace is split into Record, Progress, History, Books and Settings. Record leads with the stopwatch; History holds corrections and past-reading entry; Books holds title editing and the inline finish-date form; Progress shows the all-time Books finished count; Settings holds export. The stopwatch survives section changes in the open page, and the chart and History page large histories. The sign-in gate asks only for the shared password, plus the existing language switch; its local language choice is not saved until sign-in. There are no roles, child view, child profile or display-name editing.

## Run it locally

Prerequisites: Docker Desktop with Linux containers, Docker Compose, and PowerShell. Run these commands from the repository root.

```powershell
Copy-Item .env.example .env
docker compose up -d --build
docker compose run --rm api skill-trail access init
```

The last command applies the database migrations and asks twice for the shared app password, without echoing it. It needs at least 8 characters. Setup is one-time: it refuses to overwrite an existing password. Open <http://127.0.0.1:5173/> and sign in with that password. A new workspace's saved app language starts as American English. Keep using that exact address because `PUBLIC_ORIGIN` in `.env` must match the browser's origin.

The single development stack is the Vite dev server, API and local Postgres in `compose.yaml`. `.env` contains deliberately non-secret local defaults and is ignored by Git. The API health check is <http://127.0.0.1:8080/api/health>.

Stop the stack with `docker compose down`; this keeps local database volumes. `docker compose down -v` also deletes local database volumes and is destructive and intentional. Source changes are built into the images, so rerun `docker compose up -d --build` after changing API or web source. There is no source mount or live reload.

Schema changes are explicit; the server does not migrate on startup. In a fresh local database `access init` includes the migrations. After pulling a new migration into an existing local stack, run:

```powershell
docker compose run --rm api skill-trail migrate
```

An operator can reset the shared password with `docker compose run --rm api skill-trail access reset-password`. That signs out every existing session. There is no self-service recovery screen.

Both access commands accept `--stdin` for scripted use: send exactly one LF-terminated password line and nothing else. There is no child name, second password or role argument, and no child profile or display-name editor.

The local commands above are not the production procedure. For the live Cloud Run service, follow [production access operations](docs/ACCOUNT-OPERATIONS.md). It runs the same CLI in a one-off Cloud Run Job, supplies the password through a short-lived mounted Secret Manager file rather than an argument, environment variable or log, and removes the temporary resources. Do not point the local commands at production or add an access-password HTTP route.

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

These run against a fresh, isolated Compose project on different ports, so they can run beside the development stack. They use only one disposable test password and synthetic data. Node 24 and pnpm 11.28.5 are needed (the same versions as CI); on a machine using the bundled DSH runtime, run the same steps through its Node/pnpm.

```powershell
$env:API_PORT = '18080'
$env:WEB_PORT = '15173'
$env:PUBLIC_ORIGIN = 'http://127.0.0.1:15173'
$env:COOKIE_SECURE = 'false'
$env:E2E_BASE_URL = 'http://127.0.0.1:15173'
$env:E2E_APP_PASSWORD = 'SkillTrailApp!2026'
docker compose -p skill-trail-e2e down -v
docker compose -p skill-trail-e2e up -d --build
$env:E2E_APP_PASSWORD | docker compose -p skill-trail-e2e run --rm -T api skill-trail access init --stdin
pnpm --dir web install --frozen-lockfile
pnpm --dir web exec playwright install chromium
pnpm --dir web test:e2e
docker compose -p skill-trail-e2e down -v
```

The password in that block is a disposable test value, not a secret. The browser suite covers the password-only gate and its language switch, manual entry and the stopwatch flow, aggregate arithmetic, the streak, marking a book finished, changing its date and marking it unfinished without requiring a reading, the all-time finished-book count, one saved app-wide language choice and its persistence, corrections and soft deletion, an actual export download, neutral shared-workspace naming and removal of the child-profile controls, and the complete path at 360, 768 and 1280 CSS px. Visual character (acceptance criterion 8) is a human review, not an automated assertion.

## How changes are delivered

Every change goes through a short-lived feature branch, a pull request and self-review. A PR whose complete diff contains any non-Markdown file gets one independent fresh-context review by default and automatic resolution of findings; an extra review is requested only for an exceptional severe risk, an unresolved disagreement or a user request. A Markdown-only documentation PR skips that review and may be finalized directly after required checks pass; its PR records the docs-only exception. DSH handles the Git/GitHub mechanics and squash-merges at the applicable gate; the user owns product decisions, scope changes and deployment. The repository is public, so no secrets, real child data or unnecessary personal data belong in commits, pull requests, issues or logs.

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) is the full binding workflow. [AGENTS.md](AGENTS.md) is the short entry point for agents.

## Project documents

- [docs/PRODUCT.md](docs/PRODUCT.md) — the accepted first-version product definition: behaviour, rules, scope, non-goals, first slice and open decisions.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — the current data model, access rules, API, progress rules, export format and interface decisions.
- [docs/OPERATIONS.md](docs/OPERATIONS.md) — current production state, deployment strategy, guarded release setup and use, manual fallback and rollback procedures, troubleshooting and dated records.
- [docs/ACCOUNT-OPERATIONS.md](docs/ACCOUNT-OPERATIONS.md) — the sensitive operator procedures for production shared-access setup and password reset.
- [docs/WORKING-AGREEMENT.md](docs/WORKING-AGREEMENT.md) — working constraints, code ownership, how DSH is used and the optional Rust-familiarity approach.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — the delivery contract: branches, PRs, one independent fresh-context review by default for non-Markdown changes with exceptional follow-ups only, the docs-only exception, automatic finding resolution, merge gates and CI.
- [spikes/cloud-run-neon/RESULTS.md](spikes/cloud-run-neon/RESULTS.md) — what the disposable hosting spike proved, its raw evidence, limitations and cleanup. It used US regions and a different Google account; those are historical and must not be reused for production. Real child data must be hosted in Europe.
- [docs/LEARNING.md](docs/LEARNING.md) — optional running notes for tools, crates and syntax encountered in the project.
- [AGENTS.md](AGENTS.md) — the project rules that guide DSH in this repository.
