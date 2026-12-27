# Skill Trail

A private web app for one family, and a few people they invite, that makes everyday reading visible. Each page read in a real book takes a research submarine 10 m deeper into the ocean. [docs/PRODUCT.md](docs/PRODUCT.md) has the direction and the current state.

It is a hobby project, not a product. There is no public sign-up.

## Run it locally

You need Docker Desktop and PowerShell. From the repository root:

```powershell
Copy-Item .env.example .env
docker compose up -d --build
docker compose run --rm api skill-trail admin init
```

The last command prepares the database and asks for an email address and a password of at least 15 characters, which can be a few words. It makes the administrator's account. It runs only once and never changes an account that is there already. Then open <http://127.0.0.1:5173/>. Use that exact address, because it must match `PUBLIC_ORIGIN` in `.env`.

| What | Command |
| --- | --- |
| Rebuild after changing code | `docker compose up -d --build` |
| Apply new migrations | `docker compose run --rm api skill-trail migrate` |
| Restore an export or a backup into an empty copy | `docker compose run --rm -v "$HOME\Downloads:/restore:ro" api skill-trail restore /restore/skill-trail-export.zip` |
| Give the administrator a new address and password | `docker compose run --rm api skill-trail admin reset` |
| Stop and keep the data | `docker compose down` |
| Stop and **delete the local data** | `docker compose down -v` |

Before restoring, check that the file is the newest one: browsers save a second download as `skill-trail-export (1).zip`. The command prints when the export was made.

These commands are for the local copy only. For the live site, see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## On an Android phone or tablet

Open the app's address in Chrome, sign in, and choose **Add to Home screen** in the menu with three dots. It then opens from its own icon, without the browser's bars.

## Checks

Rust runs in containers, never with Cargo on Windows. The tests use their own database. The code is copied into the containers, so rebuild after changing it.

| Check | Command |
| --- | --- |
| API format | `docker compose run --rm --no-deps api cargo fmt --all --check` |
| API lint | `docker compose run --rm --no-deps api cargo clippy --all-targets --all-features --locked -- -D warnings` |
| API tests | `docker compose --profile test run --rm api-test cargo test --locked` |
| Web types | `docker compose run --rm --no-deps web pnpm typecheck` |
| Web lint | `docker compose run --rm --no-deps web pnpm lint` |
| Web tests | `docker compose run --rm --no-deps web pnpm test` |
| Web build | `docker compose run --rm --no-deps web pnpm build` |
| Release image | `docker build --target runtime -t skill-trail:local .` |
| Release script tests | `node --test .github/scripts/release/*.test.mjs` |

### Browser tests

They run against a separate stack on other ports, with made-up data, a throwaway account, and stand-ins for the National Library and the email service. You need Node 24 and pnpm 11.28.5.

```powershell
$env:API_PORT = '18080'
$env:WEB_PORT = '15173'
$env:PUBLIC_ORIGIN = 'http://127.0.0.1:15173'
$env:COOKIE_SECURE = 'false'
$env:COMPOSE_PROFILES = 'e2e'
$env:LIBRARY_ORIGIN = 'http://library:8090'
$env:MAIL_ORIGIN = 'http://mail:8091'
$env:E2E_BASE_URL = 'http://127.0.0.1:15173'
$env:E2E_ADMIN_EMAIL = 'admin@example.test'
$env:E2E_ADMIN_PASSWORD = 'three blue whales'
docker compose -p skill-trail-e2e down -v
docker compose -p skill-trail-e2e up -d --build
$env:E2E_ADMIN_EMAIL, $env:E2E_ADMIN_PASSWORD | docker compose -p skill-trail-e2e run --rm -T api skill-trail admin init --stdin
pnpm --dir web install --frozen-lockfile
pnpm --dir web exec playwright install chromium
pnpm --dir web test:e2e
docker compose -p skill-trail-e2e down -v
```

GitHub runs all of these on every pull request.

## Documents

- [docs/PRODUCT.md](docs/PRODUCT.md): what we are building and why
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): how a change is made
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code works
- [docs/OPERATIONS.md](docs/OPERATIONS.md): the live site, releases, rollback, backups and the administrator's account
- [AGENTS.md](AGENTS.md): rules for AI agents
