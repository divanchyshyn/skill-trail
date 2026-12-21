# Skill Trail

Skill Trail is a small, private, family-only web app for recording and visualizing a child's reading and writing progress. The learning happens in ordinary books and notebooks; the adult records what happened, and the child can see progress over time. It is a record-and-visualize tool, not a practice app: it supplies no lessons, exercises, reading texts or marking.

The first version is for one adult and one child, used in a browser on a phone, tablet or desktop. The child-facing interface is available in Norwegian Bokmål (the default) and American English; the adult interface is English only. Skill Trail is independent of learn-and-play, with its own repository, data, accounts and cloud resources.

## Status

**Local foundation in progress.** The product definition is accepted and the agent-first delivery workflow is established. The repository now contains the local application foundation: a Rust/Axum API with a database health route, a React/Vite frontend, Postgres through Docker Compose, a PostgreSQL-backed Rust test, and CI jobs for the real checks. The private reading loop is not implemented yet, so this is not ready for real family use. No production cloud resources exist.

## Run it locally

Prerequisites: Docker Desktop with Linux containers, Docker Compose, and PowerShell. Run these commands from the repository root.

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```

Open <http://127.0.0.1:5173/> for the Vite dev page and <http://127.0.0.1:8080/api/health> for the API health check. The single development stack is the frontend dev server, API and local Postgres in `compose.yaml`. `.env` contains deliberately non-secret local defaults; it is ignored by Git. Do not enter real child data in this foundation.

Stop the stack with `docker compose down`. This keeps local database volumes. To delete the local database as well, run `docker compose down -v`; that is destructive and intentional.

Source changes are built into the container images; rerun `docker compose up -d --build` after changing API or web source. The current setup does not mount source for live reload.

## Checks

All commands below were run from the repository root. Rust runs in Linux, never with the Windows host Cargo build. The test profile uses its own Postgres service and volume, not the development database.

| Check | Command |
| --- | --- |
| API formatting | `docker compose run --rm --no-deps api cargo fmt --all --check` |
| API lint, warnings denied | `docker compose run --rm --no-deps api cargo clippy --all-targets --all-features --locked -- -D warnings` |
| API tests against real Postgres | `docker compose --profile test run --rm api-test cargo test --locked` |
| Frontend typecheck | `docker compose run --rm --no-deps web pnpm typecheck` |
| Frontend lint | `docker compose run --rm --no-deps web pnpm lint` |
| Frontend tests | `docker compose run --rm --no-deps web pnpm test` |
| Frontend production build | `docker compose run --rm --no-deps web pnpm build` |
| Release Docker build | `docker build --target runtime -t skill-trail:local .` |

The CI workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the API, web and image jobs on pull requests and on `main`. It uses a throwaway local Postgres service and no repository or cloud secrets. Required status check names are kept in step with the ruleset when those jobs exist.

## How changes are delivered

Every change goes through a short-lived feature branch, a pull request, independent fresh-context review by separate subagents, and automatic resolution of review findings. DSH handles the Git/GitHub mechanics and squash-merges after required checks and review are clean; the user owns product decisions, scope changes and deployment. The repository is public, so no secrets, real child data or unnecessary personal data belong in commits, pull requests, issues or logs.

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) is the full binding workflow. [AGENTS.md](AGENTS.md) is the short entry point for agents; the workflow is also recorded in [RUNBOOK.md](RUNBOOK.md) §3.4.

## Project documents

- [RUNBOOK.md](RUNBOOK.md) — the operator procedures and current next steps.
- [docs/PRODUCT.md](docs/PRODUCT.md) — the accepted first-version product definition: behaviour, rules, scope, non-goals, first slice and open decisions.
- [docs/WORKING-AGREEMENT.md](docs/WORKING-AGREEMENT.md) — working constraints, code ownership, how DSH is used and the optional Rust-familiarity approach.
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — the delivery contract: branches, PRs, independent fresh-context review, automatic finding resolution, merge gates and CI expectations.
- [spikes/cloud-run-neon/RESULTS.md](spikes/cloud-run-neon/RESULTS.md) — what the disposable hosting spike proved, its raw evidence, limitations and cleanup. It used US regions and a different Google account; those are historical and must not be reused for production. Real child data must be hosted in Europe.
- [docs/LEARNING.md](docs/LEARNING.md) — an optional, empty note template for tools, crates and syntax encountered in the project.
- [AGENTS.md](AGENTS.md) — the project rules that guide DSH in this repository.
