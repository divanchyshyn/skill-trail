# Skill Trail: rules for agents

Skill Trail is a private web app for one family. It turns everyday reading into a dive: each page read takes a research submarine 10 m deeper. [docs/PRODUCT.md](docs/PRODUCT.md) says what it should do, what exists today and what is still open.

Read `docs/PRODUCT.md` and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) before building. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing the API or data, and [docs/OPERATIONS.md](docs/OPERATIONS.md) before touching production. The repository is the project's memory; chat is not.

## How we work

- The user owns product decisions, looks and releases. The agent writes the code and handles Git. The user is not expected to write code; explain a new tool or piece of syntax briefly when it first appears.
- This is a hobby project for one family. Choose the simple solution. No scaling, multi-user or marketing work.
- Nothing is sacred. If a rule or an earlier choice gets in the way, say so and propose a change.
- For visual work, show it early: a screenshot or a private page, with two or three versions when the direction is open.
- Work on a short-lived branch, with tests and a pull request. Merge when the checks are green. Only changes to login, stored data or migrations need an extra review. Details are in `docs/DEVELOPMENT.md`.
- Merging is not releasing. A production release needs the user's explicit request.

## Hard limits

- **The repository is public.** Never put anything about the child in it: no name, age, abilities, interests, photos or reading history. This covers code, tests, docs, commits and pull requests. Use made-up data.
- **Secrets never enter Git, chat or images.** Agents do not read production secrets or passwords. If one leaks, rotate it.
- **Stay free.** No paid services, no minimum instances, no keep-warm traffic. Explain any new dependency or service before adding it.
- **Family data stays in Europe**, behind the password. No analytics, trackers or third-party scripts, fonts or images at runtime.
- **Never bypass Git hooks, push to `main` or force-push.** `core.hooksPath` must be `.githooks`.
- **Never edit an applied migration.** Its exact bytes, including CRLF line endings, are checked at release.
- **Run Rust only in the Linux containers.** Windows Application Control blocks host Cargo; never add an exception for it.
- Keep this project separate from learn-and-play: its repository, data, accounts, cloud resources, Docker images and volumes.

## Layout

```text
api/        Rust service (Axum, SQLx): src/, migrations/, tests/
web/        React + TypeScript + Vite: src/, e2e/ (Playwright)
docs/       product, workflow, architecture, operations
.github/    CI, release and rollback workflows
.githooks/  guards for main
spikes/     old hosting experiment, due to be deleted
```

One Rust service serves both the built frontend and `/api/*`. Production is Cloud Run in Finland with a Neon Postgres database in Frankfurt.

## Commands

Run these from the repository root. [README.md](README.md) covers first-time setup and the browser tests.

| What | Command |
| --- | --- |
| Start locally | `docker compose up -d --build`, then open <http://127.0.0.1:5173/> |
| Apply new migrations locally | `docker compose run --rm api skill-trail migrate` |
| API format | `docker compose run --rm --no-deps api cargo fmt --all --check` |
| API lint | `docker compose run --rm --no-deps api cargo clippy --all-targets --all-features --locked -- -D warnings` |
| API tests | `docker compose --profile test run --rm api-test cargo test --locked` |
| Web checks | `docker compose run --rm --no-deps web pnpm typecheck` (also `lint`, `test`, `build`) |
| Release image | `docker build --target runtime -t skill-trail:local .` |
| Release script tests | `node --test .github/scripts/release/*.test.mjs` |

Source is copied into the images, so rebuild after changing it. Report what you actually ran and what you could not check.
