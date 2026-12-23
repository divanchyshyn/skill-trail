# Learning notes (optional)

Optional running notes about tools, crates, syntax and commands met in Skill Trail. Nothing here is required or graded. Copy the template for each note you want to keep.

## Note template

**Tool / crate / syntax:**

**Where it appears:**

**What it does:**

**Still unfamiliar:**

**Notes:**

---

**Tool / crate / syntax:** SQLx migrations and `#[sqlx::test]`

**Where it appears:** `api/migrations/0001_initial.sql`, `api/src/db.rs`, and `api/tests/`.

**What it does:** SQLx is the Rust PostgreSQL client. A migration is a numbered SQL file applied once and recorded in a database table; `sqlx::migrate!` embeds the files in the binary. `#[sqlx::test]` gives a test its own temporary database with the migrations applied, so tests prove real SQL and constraints rather than an in-memory mock.

**Still unfamiliar:** the production migration gate and rollback limits are recorded in [OPERATIONS.md](OPERATIONS.md); a successful deploy is not proof that a migration is safe to reverse.

**Notes:** our server does not run migrations at startup. The explicit commands are `skill-trail migrate` and, for first setup, `skill-trail access init`.

---

**Tool / crate / syntax:** Argon2id and opaque session cookies

**Where it appears:** `api/src/auth.rs`, `api/src/db.rs`.

**What it does:** Argon2id turns a password into a salted, deliberately expensive hash. The database stores that hash, not the password. A successful login creates a random token; only its SHA-256 hash is stored in `sessions`. The browser receives the raw token in an `HttpOnly` cookie, which JavaScript cannot read. The server checks the cookie on each request and loads the one shared language setting.

**Still unfamiliar:** production-scale login rate limiting; this slice's backoff is a small in-process guard.

**Notes:** no JWTs here: a server-side session can be deleted immediately on logout or password reset.

---

**Tool / crate / syntax:** Axum extractors and `middleware::from_fn_with_state`

**Where it appears:** `api/src/api.rs`, especially `CurrentSession` in `api/src/auth.rs`.

**What it does:** An extractor is typed request data that Axum prepares before calling a handler. `CurrentSession` reads the session cookie, checks the session and rejects the request with 401 before the handler body runs. In a handler such as `create_book(session: CurrentSession, State(state): ..., ApiJson(body): ...)`, the first argument proves the session and the last parses JSON. Middleware wraps every route: it checks unsafe requests' `Origin` and adds security headers to the response.

**Still unfamiliar:** the exact order and error behaviour of all built-in extractor rejections; we use our small `ApiJson` wrapper to keep JSON errors consistent.

**Notes:** a valid session grants the same access to every feature; no role comes from this extractor or from a JSON field the caller could supply.

---

**Tool / crate / syntax:** Playwright

**Where it appears:** `web/e2e/reading-loop.spec.ts` and `.github/workflows/ci.yml`'s `browser` job.

**What it does:** Playwright drives a real headless browser against the running app: it fills labels, clicks buttons, waits for visible results, reloads the page and measures viewport overflow. The tests run in order against an isolated Compose project with a disposable password and data, so they exercise the browser, Vite proxy, HTTP API and Postgres together.

**Still unfamiliar:** real-device browser differences; the suite checks Chromium at 360, 768 and 1280 CSS px.

**Notes:** screenshot/visual-character acceptance is still the user's review; a test cannot decide whether the app feels considered and non-childish.
