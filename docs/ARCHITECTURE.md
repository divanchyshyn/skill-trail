# Architecture

How the current code works. The new screens described in [PRODUCT.md](PRODUCT.md) are not built yet.

## Shape

- `api/` is one Rust service (Axum, SQLx). It owns login, all writes and every calculation. Migrations are in `api/migrations/`.
- `web/` is React, TypeScript and Vite, with no router, state library or CSS framework. The browser displays what the server calculates.
- Locally, `compose.yaml` runs Postgres, the API and the Vite dev server, which forwards `/api`. In production the Rust service serves the built frontend too. Unknown page addresses return `index.html`; unknown API paths return a JSON 404.
- Settings come from the environment: `DATABASE_URL` and `PUBLIC_ORIGIN` (required), `COOKIE_SECURE` (default true), `BIND_ADDR`, `STATIC_DIR` and `RUST_LOG`.

## Data

| Table | Holds |
| --- | --- |
| `app_access` | One row: the Argon2id password hash and the saved language |
| `sessions` | SHA-256 hash of each session token and its expiry, 30 days after login |
| `books` | Title (unique, ignoring case) and an optional finish date |
| `reading_records` | Book, date, whole pages, active seconds, `updated_at`, `deleted_at`, and an optional `request_id` |

The database repeats the important rules: valid language, non-empty titles, positive pages and seconds, and an existing book.

## Login and security

- One shared password opens everything. There are no roles. The password is set and reset with the `skill-trail access` commands, never over HTTP.
- The session token lives only in an `HttpOnly`, `SameSite=Lax` cookie. A password reset signs everyone out.
- Five wrong passwords in a row block login for 30 seconds. The counter is held in memory, which is enough with a single instance.
- Every change must come from the configured origin. The content security policy allows scripts, images and connections from the app's own origin only, and camera and microphone are turned off.

## API

JSON fields are camelCase and dates are `YYYY-MM-DD`. Everything except health, login and logout needs a session. Unknown fields are rejected.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Database check |
| `POST /api/auth/login` | `{password}`, returns `{language}` and sets the cookie |
| `POST /api/auth/logout` | Ends the session |
| `GET /api/auth/session` | `{language}`, or 401 |
| `PATCH /api/settings/language` | `{language: "nb" or "en"}` |
| `GET`, `POST /api/books` | List, or add `{title}` |
| `PATCH /api/books/{id}` | Correct the title |
| `PUT`, `DELETE /api/books/{id}/finish` | Set `{finishedOn}`, or clear it |
| `POST /api/readings` | `{bookId, activityDate, pages, activeSeconds}` and an optional `requestId` |
| `PATCH`, `DELETE /api/readings/{id}` | Correct, or hide |
| `GET /api/progress` | `{today, summary, readings}` |
| `GET /api/export` | ZIP file |

A client that may have to send a reading again puts the same `requestId` on every attempt. The first one stores it (201); later ones return the stored reading (200), so a page is never stored twice. The answer shows the reading as it is now, also when it was corrected or deleted in the meantime; a repeat changes nothing. Different data needs a new id. The id is a technical key: it is not in any response or in the export.

Errors look like `{error: {code, message}}`: 401 not signed in, 403 wrong origin, 404 not found, 409 duplicate title, 422 invalid input, 429 too many login attempts.

## Calculations

- Average time per page is total seconds divided by total pages.
- Oslo decides the calendar day. The streak counts distinct dates ending today or yesterday. A finish date alone is not a reading day.
- The clock can be replaced in tests, so midnight is testable.

## Deleting and restoring

Deleting a reading sets `deleted_at`. It disappears from the app, the totals and the export, but the row stays. To bring one back, directly in the database:

```sql
UPDATE reading_records SET deleted_at = NULL, updated_at = now() WHERE id = <reading id>;
```

Corrections overwrite the old values; no history is kept.

## Export

`GET /api/export` reads everything from one consistent snapshot and returns `skill-trail-export.zip`:

- `skill-trail.json`: `formatVersion: 3`, export time, language, books with `finishedOn`, and readings;
- `books.csv` and `reading_records.csv` for spreadsheets. Cells that could be read as a formula get a leading apostrophe.

It never contains the password hash, sessions or deleted readings. New kinds of data must be added to it, and to the restore below.

`skill-trail backup <folder>` writes the same ZIP file into a folder, named after the time in UTC. It never replaces a file, reads the result back and checks that a restore would accept it. If anything is wrong it ends with an error.

`skill-trail restore <file>` reads an export back, either the ZIP file or the `skill-trail.json` inside it. It is an operator command, not an API route.

- It works only when the password is set and there are no books or readings, not even deleted ones. It never changes the password or signs anyone out.
- The file is checked before anything is written, with the same rules as the API, and it must have exactly the fields of format version 3. When the format changes, keep reading the older version too, or old backups become useless.
- Everything is written in one transaction, so a failure leaves no data behind. Two books with the same title, for example, are only found by the database.
- Books and readings keep their numbers, because the order of readings on the same day depends on them. New ones continue after the highest restored number.
- The export has no created or changed times. Restored rows get the time of the restore; no screen shows it.
- Error messages name records by number and never quote titles, because they can end up in cloud logs.

## Frontend

- Five sections use hash addresses: `#/record`, `#/progress`, `#/history`, `#/books` and `#/settings`.
- `web/src/stopwatch.ts` is a small state machine based on clock time, so a sleeping tab loses nothing. The browser keeps it in local storage (`web/src/device.ts`), so a reload continues it. Signing out removes it.
- `web/src/i18n.ts` holds both languages with the same shape. Server messages are never shown directly.
- `web/src/useOsloDate.ts` refreshes the date at midnight in Oslo and when the page returns to view.
