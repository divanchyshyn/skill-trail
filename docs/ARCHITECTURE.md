# Architecture — reading loop, data safeguards and shared access

> Local slice, data-safety changes and single shared access · 2026-12-23. This records the implementation choices behind the first vertical slice in [`PRODUCT.md`](PRODUCT.md) §5, the subsequent safeguards and the shared-access change. The user accepted the first slice's visual character on 2026-12-21. It is not a production deployment plan.

## Shape

- `api/` is one Rust/Axum service. It owns sessions, access checks, all database writes and every progress calculation. SQLx talks to PostgreSQL; migrations are in `api/migrations/`.
- `web/` is React + TypeScript + Vite. It has no state library, router, CSS framework or chart library. The progress chart is an inline SVG, paired with the readable reading list.
- During local development `compose.yaml` runs Postgres, the API and the Vite dev server. Vite proxies `/api` to the API; the browser sees one origin. The release image builds `web/` and `api/` and the same Rust service serves the built frontend and `/api/*`. A missing client route returns `index.html` with 200; unknown API paths are JSON 404; missing `/assets/*` files are 404.
- `api/src/export.rs` builds the signed-in export ZIP in memory from one database snapshot. It uses the Rust `zip` crate with default features disabled and stores entries without compression; the archive is small and no decompression code is needed. The alternative was several unrelated downloads, which would not be one consistent snapshot and would avoid no dependency only by moving the inconsistency to the user.
- Configuration is environment-driven: `DATABASE_URL` (required), `PUBLIC_ORIGIN` (required), `COOKIE_SECURE` (default true), `BIND_ADDR` (default `127.0.0.1:8080`), `STATIC_DIR` (optional) and `RUST_LOG`. `.env.example` is local and non-secret. The server does not migrate at startup.
- The `skill-trail migrate-status` operator command compares the compiled migration list and checksums with SQLx history without writing. An absent history means all compiled migrations are pending; a failed, changed, out-of-order or unknown applied migration makes it exit unsuccessfully. It is not an HTTP endpoint and is used by the guarded release workflow, not at server startup.

## Data

The current schema is the result of four migrations. Migration 4 creates `app_access`, copies the main password hash and saved language (English when null), deletes all sessions, drops `sessions.account_role` and then drops `accounts`, removing both display names. It does not alter `books` or `reading_records`, so all readings and soft-deleted rows survive. If no main credential existed, `app_access` stays empty; the former child password is not promoted. The current tables are:

- `app_access`: a singleton row (`id` fixed at 1 by a check) stores an Argon2id password hash, one app-wide language (`nb` or `en`) and creation time. The operator's `access init` creates it with language `en` only if no row exists. Migration 4 copies the existing adult password hash and `COALESCE(language, 'en')`; a database with no adult row stays unconfigured.
- `sessions`: a SHA-256 hash of an opaque 256-bit session token is the key, with expiry (30 days) and no role column. The raw token exists only in the browser's `HttpOnly`, `SameSite=Lax` cookie. `Secure` is on unless local configuration explicitly turns it off. Logout, expiry and password reset remove sessions. Migration 4 deletes all old sessions before removing `sessions.account_role`.
- `books`: identity, trimmed title, creation time. A case-insensitive unique index prevents indistinguishable duplicate titles. A signed-in user can correct a title; books are not deleted. No author, level, length or other metadata is stored.
- `reading_records`: identity, book reference, activity date, positive whole pages, positive active seconds, creation time and nullable `updated_at` and `deleted_at` timestamps. Activity is date-only; timestamps are only audit data. Corrections overwrite the editable fields and set `updated_at`; deletion sets both timestamps and leaves the row in place. No version history is kept. There are no writing or finished-book tables in this slice.

The database repeats the important constraints: a singleton `app_access` row with a non-empty password hash and valid language, non-empty trimmed titles, positive pages and seconds, unique book titles and a book foreign key. Each save is one statement/transaction; a rejected request leaves no partial record.

## Access and security

- The sign-in gate asks only for the one shared password; there are no usernames, email addresses or roles. `skill-trail access init [--stdin]` runs the migrations and creates the singleton access row only if none exists, hashes the password with Argon2id and sets the app language to `en`; `skill-trail access reset-password [--stdin]` replaces the hash and deletes every session. Both validate the 8–256 character password rule. `--stdin` reads one LF-terminated password line. There is no public signup or self-service recovery route.
- Passwords are never stored or logged in clear. Password verification runs off the async executor. All sign-in attempts share one in-process async lock and one failure bucket before verification, so a concurrent burst cannot bypass the failure count. Five failed attempts trigger a short, process-local backoff (HTTP 429 with `Retry-After`); successful login clears it. The throttle is not a distributed rate limiter.
- A valid session is the only access boundary: it grants the same access to every workspace route. There are no roles, role-based authorization, read-only child view or child-specific endpoints; role fields sent with login are rejected as unknown input. A signed-in user can create books and readings, correct a reading or book title, soft-delete a reading, export the active data and save the one app-wide language. All data routes require a session, and cookie-authenticated mutations require the configured origin.
- Cookie-authenticated mutations are JSON and must carry the configured `Origin`; there is no CORS allowance. Successful login creates a fresh random session. Responses carrying API data are `Cache-Control: no-store`. The built page has a same-origin CSP, frame denial, nosniff and a no-referrer policy. Public assets, fonts and scripts are local; there is no analytics or audio.
- The in-memory per-process throttle, lack of a job for periodic expired-session cleanup and single-instance assumptions are acceptable limits for this local slice, not a production security claim.

## API

All JSON fields are camelCase and dates are `YYYY-MM-DD`.

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /api/health` | public | `SELECT 1` database check; 503 reports database down |
| `POST /api/auth/login` | public gate | `{password}` → `{language}`; sets the session cookie |
| `POST /api/auth/logout` | session if present | deletes any matching session and clears the cookie |
| `GET /api/auth/session` | signed-in | `{language}` for the shared workspace |
| `PATCH /api/settings/language` | signed-in | `{language: "nb" | "en"}` → `{language}`; saves the one app-wide language |
| `GET /api/books` | signed-in | all books ordered by id |
| `POST /api/books` | signed-in | `{title}` → 201 book; duplicate title is 409 |
| `PATCH /api/books/{id}` | signed-in | `{title}` → corrected book; duplicate title is 409, missing book is 404 |
| `POST /api/readings` | signed-in | `{bookId, activityDate, pages, activeSeconds}` → 201 reading; manual and stopwatch saves use this same route |
| `PATCH /api/readings/{id}` | signed-in | the same fields → corrected active reading; missing or deleted reading is 404 |
| `DELETE /api/readings/{id}` | signed-in | soft-deletes an active reading → 204; missing or already deleted reading is 404 |
| `GET /api/progress` | signed-in | `{today, summary, readings}` for the shared workspace |
| `GET /api/export` | signed-in | one ZIP download containing the active-data JSON copy, books CSV and reading-records CSV; `Cache-Control: no-store` |

The removed `/api/auth/me`, `/api/me/language` and `/api/child-profile` routes are not registered and return the same JSON 404 as any other unknown `/api/*` path. Errors have `{error: {code, message}}`: 401 without a valid session or with a bad password, 403 for an untrusted origin, 404 for unknown API paths (including the removed routes), books, readings or deleted readings, 409 for duplicate titles, 422 for invalid input (including a role field) and 429 for the login backoff. Unknown fields are rejected. Malformed JSON, fractional pages, zero/negative counts, unknown books and future dates cannot create or correct records. No response includes a password, session token or connection string.

## Reading and progress rules

- The server computes progress; the browser only formats it. The summary is total active seconds, total whole pages, overall seconds per page (total seconds ÷ total pages, absent when there are no pages) and current streak. Each reading also carries its own seconds ÷ pages. Per-session ratios are never averaged.
- Presentation rounds to the nearest whole second and formats minutes:seconds, with minutes allowed above 59. For example 10:00 for one page and 8:00 for two pages combine to 18:00, 3 pages and 6:00 per page, not 7:00.
- Europe/Oslo decides the calendar day. A current streak counts consecutive distinct reading dates ending today, or yesterday when today has no reading yet. Once the latest reading is older than yesterday the current streak is zero. A gap breaks it; inserting the missing historical date can join the runs. Multiple readings on one date count once. Future dates are rejected. Clock injection makes midnight and date logic testable.
- The browser schedules a refresh for the next Oslo midnight, and also checks on focus/visibility return, then refetches progress when the date changes. A failed background refetch is non-destructive: the loaded workspace (and any stopwatch) stays in place while the retry banner appears. The manual form uses this Oslo date for its default/max even while a retry is pending. The Stop action reads the actual Oslo date at that moment and freezes the stopwatch confirmation's default to it; the maximum still follows the current day, so the confirmation is never silently redated across midnight.
- The trend shows each reading's seconds per page in date order with a note that a lower value means faster recorded reading, not a test score. There is no leaderboard, grade, level or combined score.

## Corrections, deletion and recovery

- The History page lists active readings newest-first, 20 per page, with an inline prefilled edit form and a confirmed delete action. Saving or deleting refetches progress and books so totals, the time-per-page trend and the current streak all reflect the active records. Editing changes only that reading; correcting a book title updates the title shown by its readings. Every signed-in user has the same editing controls; there is no separate read-only view or role check.
- A soft-deleted reading is excluded by the progress query, so it is hidden from everyone and from totals and streaks. The book remains. The row keeps all its fields and both timestamps, and no API restores it. An operator with direct database access can make it active again:

  ```sql
  UPDATE reading_records
  SET deleted_at = NULL, updated_at = now()
  WHERE id = <reading id>;
  ```

  Restoring does not recreate a book or recover an older version of a corrected reading. Edits overwrite the previous values.

## Export

- `GET /api/export` runs in one read-only `REPEATABLE READ` transaction, so the settings, books and reading records come from one point in time. It includes all books, active readings and the one saved app language, and excludes soft-deleted readings. It never includes password hashes, session tokens, connection details or deleted rows. The export is a data copy, not an import format.
- The download, named `skill-trail-export.zip`, contains three stored entries:
  - `skill-trail.json` — `formatVersion: 2`, `exportedAt` in UTC, `settings` (`language`), `books` (id and title) and `readingRecords` (id, book id/title, activity date, pages, active seconds and derived seconds per page). There is no `profile` object and no display name. It is the complete structured copy of the active data the app holds.
  - `books.csv` — `book_id,title`.
  - `reading_records.csv` — `reading_id,activity_date,book_id,book_title,pages,active_seconds,seconds_per_page`; the derived ratio is rounded to three decimals for display, while the JSON keeps the computed value.
- CSV files start with a UTF-8 byte-order mark, use CRLF line endings, quote text fields and double embedded quotes. Text cells beginning with a spreadsheet formula marker (`=`, `+`, `-`, `@`, tab, carriage return or line feed) are prefixed with an apostrophe before quoting, so an imported book title cannot become a formula. The raw title remains unchanged in the JSON.
- The workspace UI fetches the archive, creates a temporary object URL, clicks a hidden download link and releases the link and URL in a short later task, after Safari has had time to start the download. It shows pending, failure, session-expiry and start notices; the export control is available to every signed-in user. The route is a read, so it has no unsafe-method origin requirement.
- Writing records and finish dates are not modelled yet. The format is versioned so they can be added when those features exist; this slice does not call the archive a complete first-version backup in advance.

## Single-access migration and removed surfaces

- Migration `0004_single_access.sql` runs on upgrade. It creates singleton `app_access`, copies the main (Grown-up) password hash and saved language (or `en`), deletes all sessions, drops `sessions.account_role` and drops `accounts` after both account rows and their display names have been removed. Books and readings, including soft-deleted readings, are untouched. If no main credential existed, no `app_access` row is created; login then fails until the operator initializes access, and the former child password is never promoted.
- Existing sessions are deleted because they carried the old role model: a former child session must not gain write access through the migration. Migration 4 takes an exclusive lock on `sessions` before purging them, and the lock remains held through the schema change, so an old-server login cannot insert a session into the gap left by the purge. New sessions have no role and grant full workspace access.
- The old `GET /api/auth/me`, `PATCH /api/me/language` and `GET`/`PATCH /api/child-profile` routes are removed and return 404. Session responses carry only `language`; login accepts only `{password}`. The frontend removes the child workspace and Child profile panel, uses neutral workspace naming, and asks only for the password and language on the gate.

## Stopwatch and interface

- The stopwatch is available to every signed-in user and lives only in page memory. Start, pause, resume and stop are explicit; active time accumulates wall-clock spans, so throttled background tabs do not lose time and device sleep while the page stays open counts. Pause excludes its time. Displayed seconds truncate the sub-second remainder.
- Stopping only opens a confirmation form with editable minutes, seconds, whole pages, book and date. Confirm sends exactly those values to the shared readings endpoint. Its fields and Cancel lock while the request is in flight, so cancellation cannot race a save. Cancel discards the timer and saves nothing. A successful save resets it. Focus moves to the confirmation heading and returns to the stopwatch heading after cancel or save; the ticking clock is a non-live timer rather than a live status message. An unfinished timer warns with `beforeunload` on page leave, asks before an explicit sign-out discards it, and is discarded on reload or close; browsers may suppress the page-leave warning.
- The shared workspace has five destinations — Record, Progress, History, Books and Settings — backed by small hash routes (`#/record`, `#/progress`, `#/history`, `#/books`, `#/settings`). There is no router package. Unknown routes fall back to Record, direct links and reload restore the section, and back/forward update the active page. Each page change moves focus to its level-one heading. The stopwatch stays mounted above the page switch: on other sections it becomes a compact status link rather than resetting, including while a confirmation draft exists. The sign-in gate does not render workspace routes.
- The History page pages the full readings array at 20 per page. Progress keeps the same readings client-side and draws one window of 12 at a time, optionally filtered to all dates, 30 days, 3 months or 1 year using the server's Oslo "today". The all-time summary is never filtered. A period change resets to the newest chart window; data refreshes clamp an out-of-range page. The visible chart window also has a readable table, so its detail does not depend on hover titles. History and chart view state is held by the workspace shell, survives moving between sections and back/forward, and resets on reload. No progress API or calculation changes.
- The gate and workspace have complete Bokmål and American English dictionaries with the same shape. The one saved app language defaults to American English and lives in `app_access`; migration 4 carries over an existing Grown-up choice or falls back to English. The gate's local language switch is not saved until sign-in. After sign-in the saved language is authoritative, applies to everyone, changes the whole view at once without bilingual labels, and survives reload and a later sign-in. Feedback messages are stored as keys or booleans and rendered from the current dictionary; server validation prose is never shown directly. Language names on the switch are autonyms.
- Every signed-in user can add books, add manual readings, use the stopwatch, edit data, export and switch language; there is no read-only child view or separate child workspace. The gate and workspace share one light-blue token set and the same component styles, with navy text, white cards, blue primary controls, blue selection and feedback highlights, editorial headings and readable native controls. The browser theme colour is static, so the palette is already present on the signed-out gate and stays unchanged through sign-in, session expiry and sign-out. Layout classes do not change colour.
- On narrow screens the workspace menu is a five-item bottom bar; from 48rem it becomes a sticky side menu. Pages keep a single content column, expand the summary grid on wider screens and never scroll horizontally. Native labels, alert/status announcements, visible focus and 44px touch targets are checked. Visual character is reviewed by the adult; screenshots use synthetic data.

## Verification

- Rust unit tests cover aggregate arithmetic, rounding inputs, Oslo midnight, streak endings, duplicates, gaps, historical joins, migration ordering and CSV escaping. Integration tests use a fresh PostgreSQL database per test (`sqlx::test`) and cover migrations (including the single-access upgrade: password-hash and language preservation, all sessions removed, an old-server session insertion racing the purge, books and readings kept and the no-main-credential fallback), password-only sign-in, one saved app language, removed routes, session expiry, password reset revoking every session, the shared login throttle, origin checks, validation, persistence, corrections, book-title changes, soft deletion, direct-SQL recovery, export contents/exclusion, the read-only repeatable-read snapshot, credential exclusion and progress after a new sign-in.
- Frontend tests cover formatting, paging/range boundaries, the stopwatch state machine (including pause exclusion, confirmation and survival across workspace sections), dictionaries, the password-only gate and single saved app language, neutral workspace naming, hash navigation and focus, corrections and deletion in History, book-title correction, export download/error handling and the absence of child-profile controls. Playwright checks that the gate, all five workspace pages, mobile navigation and success feedback use the shared blue palette and that no removed warm or green colours appear; it also runs the full serial acceptance flow, including the password-only gate without role choices, stopwatch continuity, paged chart and History control with dozens of readings, an actual archive download and the complete path at 360, 768 and 1280 px on an isolated Compose project with one disposable password and synthetic data. CI runs the api, web, image, browser and release-checks jobs.

## Deliberate limits

Export covers the current reading history and the one saved app language. Writing, finished books and milestone recognition are not implemented, and the export must grow with those record types. Production hosting exists separately and is not changed by this slice; a merged safeguard is not deployed until a separate release. Soft deletion is recoverable hiding, not erasure of database backups. No third-party analytics or remote assets are used. The historical cloud-run/Neon spike remains evidence, not this application's infrastructure.
