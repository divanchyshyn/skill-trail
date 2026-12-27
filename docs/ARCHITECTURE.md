# Architecture

How the current code works. [PRODUCT.md](PRODUCT.md) says what is still planned.

## Shape

- `api/` is one Rust service (Axum, SQLx). It owns login, all writes and every calculation. Migrations are in `api/migrations/`.
- `web/` is React, TypeScript and Vite, with no router, state library or CSS framework. The browser displays what the server calculates.
- Locally, `compose.yaml` runs Postgres, the API and the Vite dev server, which forwards `/api`. In production the Rust service serves the built frontend too. Unknown page addresses return `index.html`; unknown API paths return a JSON 404.
- Files in `/assets/` have names that change with their contents, so browsers keep them for good, and the image holds a compressed copy of each. `index.html` is never kept, so a release or a rollback takes effect at the next opening.
- `web/public/manifest.webmanifest` and the icons let Android put the app on the home screen and open it without the browser's bars. There is no service worker: the app needs a connection to open, but not to keep a finished page.
- Settings come from the environment: `DATABASE_URL` and `PUBLIC_ORIGIN` (required), `COOKIE_SECURE` (default true), `BIND_ADDR`, `STATIC_DIR`, `RUST_LOG`, `MAIL_TOKEN`, the secret for sending email, and `CONTACT`, who runs the app, as `Name <address>`. Without the token the app works, but sends no links.

## Data

| Table | Holds |
| --- | --- |
| `accounts` | One row for each reader: email address, Argon2id password hash, language, whether it is the administrator, when it was made or blocked, and about when it was last used (the day of signing in or of the last renewal) |
| `sessions` | The account, the SHA-256 hash of each session token and its expiry, 30 days after signing in or the last renewal. For the administrator also until when the admin area is open there |
| `books` | The account, the title (unique in the account, ignoring case) and an optional finish date |
| `book_covers` | For a book with a cover: the JPEG picture itself, at most 128 KB, and how many pages that edition has, if the library knows |
| `reading_records` | The account, book, date, whole pages, active seconds, `updated_at`, `deleted_at`, and an optional `request_id` |
| `submarine` | One row for each account, with the same number: the submarine's name, if it has one, and the parts chosen in the Workshop, in order |
| `traffic` | How many bytes the server has sent on each day, and nothing about who asked |
| `email_links` | The links sent by email. What has ended is removed at the next sign-in or email: the SHA-256 hash of the secret in each, what it is for, where it went, the account (none for an invitation), the language and when it ends |
| `sent_emails` | When an email was sent, of which kind and for which account, for a month. Never to which address |
| `admin_authenticator` | The secret that the administrator's authenticator app shares with the server, when a code from it was first used, and the last half minute whose code was used |
| `security_events` | What has happened to accounts: when, what and to which account, by number. No email addresses. What a reader can do again and again is only noted five times a day |

The database repeats the important rules: valid language, non-empty titles, positive pages and seconds, a book of the same account, and a short name for the submarine. Deleting an account's row removes everything that belongs to it.

## Login and security

- Every reader has an account with an email address, a password and their own records. One account is the administrator's. `skill-trail admin init` makes it in an empty database and `skill-trail admin reset` gives it a new address and password. Neither can be done over HTTP.
- Every query about records is limited to the account of the session, `CurrentSession` in `api/src/auth.rs`. The number of somebody else's book or reading gives the same 404 as one that does not exist. `api/tests/accounts.rs` tries every route with another account's numbers and without a session; add new routes there.
- A blocked account cannot sign in, and its sessions stop working at once.
- A password has 15 to 256 characters, with no rules about which, but well-known ones, and those with the address in them, are refused. At most two are checked at the same time, because each check needs 19 MB of memory (`api/src/passwords.rs`).
- A wrong password and an unknown address get the same answer after the same work.
- Changing the password or the address and deleting the account ask for the password again, because somebody may have picked up a device that is signed in. A new password signs out the other devices. The administrator's account cannot be deleted.
- The session token lives only in an `HttpOnly`, `SameSite=Lax` cookie. Over HTTPS it is called `__Host-skill_trail_session`, which no other site under the same domain can set. The old name, `skill_trail_session`, is accepted as well, so that devices from before stay signed in. Remove that after 2027-01-26, 30 days after the release that brought accounts: by then every session in use has the new name. `skill-trail admin reset` signs the administrator out everywhere.
- Using the app renews the login: `GET /api/progress` moves the expiry and the cookie to 30 days ahead, at most once a day. A device that is not used for 30 days has to sign in again. Otherwise only signing out, a new password, a block or too many other devices ends the login on a device in use. `web/src/api.ts` notices when the server no longer accepts a session and tells the app once, which then asks to sign in.
- Wrong passwords slow down whoever guesses (`api/src/limits.rs`). For one account from one network address, five are allowed and then one a minute. One address may miss 30 times over all accounts, and then once every 30 seconds. One account may be missed 100 times from everywhere together, and then once every 6 seconds. So a stranger at one address cannot keep an owner from signing in, but somebody with many addresses can. Devices that are signed in go on, but what asks for the password again, such as the admin area, has to wait as well. The counters are held in memory, which is enough with a single instance.
- The network address is the last one in `X-Forwarded-For`, the one Google adds. IPv6 addresses count as one when their first 56 bits are the same, as they are for one home line. Whatever stands before it comes from the sender and is ignored.
- One network address gets 600 requests at once and then 10 a second. It can load 300 MB at once, and that amount grows back within a day.
- All visitors together get 2 GB a day, counted as the bytes leave (`api/src/traffic.rs`). After that the files of the app go only to devices that are signed in, until midnight in Oslo. The page itself and the API always answer, and the page has a line of text for when the app does not load. The amount is stored after every 5 MB, because an instance that goes to sleep forgets the rest. A stranger with several addresses can use up a day on purpose. Then nobody can start on a new device before midnight, but the bill stays small.
- These limits bound the data, not the number of requests: Google counts a refused request too.
- An account has room for 1,000 books, 50,000 readings (deleted ones count), 1,000 of them stored within a day, and 50 signed-in devices; one more signs out the one unused for longest. It can put 60 questions to the library at once and then one every 20 seconds, and make 5 exports at once and then one an hour. Only one export is in memory at a time, until it has been sent. The numbers are in `api/src/limits.rs`.
- Every change must come from the configured origin. The content security policy allows scripts, images and connections from the app's own origin only, and camera and microphone are turned off.

## Links by email

There is no public sign-up. Somebody gets an account by an invitation, chooses a new password by a link when the old one is forgotten, and confirms a new address by a link to it. `api/src/links.rs` makes and redeems these links, `api/src/letters.rs` has the texts, and `api/src/mail.rs` hands them to Lettermint, a service in the Netherlands.

- A link has a random secret of 256 bits behind the `#`, where browsers do not send it to the server and no log sees it. Only its hash is stored. The address in front of it is `PUBLIC_ORIGIN`, never what a request claims.
- An invitation is good for seven days, the others for one hour, each for one use. A newer one replaces it. A new password or address ends all links of the account, and so does `skill-trail admin reset`.
- Opening a link shows what it is for. Only the button uses it up, because some email programs open every link to check it.
- A link to a new address works only for somebody who is signed in to that account. Otherwise a typing error would give the account to a stranger.
- Asking for a new password gives the same answer after three seconds, whether there is an account or not, and also when the email could not be sent. So does asking for an address that somebody else has, except while the email service has trouble. What went wrong is in the log, without the address. The work behind these answers uses one database connection at a time, so that many requests for one account slow nobody else down.
- After a new password, a new address or a deletion, an email tells the owner; about a new address, at the old one.
- At most 250 emails go out in 31 days, because 300 a month are free. At most 150 of them are links for forgotten passwords, so strangers cannot use up the rest. The last 30 are for what the administrator sends and is told, so no reader can use up all of them. One account gets three links of each kind and ten notices a day, and in the month at most thirty notices and thirty links to a new address. One visitor can ask ten times at once and then every two minutes. Somebody who knows an address can use up its three links. The administrator can still send one.
- Whoever changes an account together with its links or emails locks the row of the account first (`lock_account`), so that two of them never wait for each other.
- There is room for 25 accounts, open invitations included.
- Every email ends with a link to the privacy page.
- `MAIL_ORIGIN` sends the letters to a stand-in instead. Tests always use one. Do not set it in production.

## Admin area

The administrator invites people and helps them with their accounts at `#/admin` (`api/src/admin.rs`). It shows email addresses, when somebody joined and about when they last used the app, but nothing about what they read.

- It is locked twice: with the password, and with six digits from an authenticator app (`api/src/totp.rs`, RFC 6238). They open it for 15 minutes and on that device only.
- The password alone is enough to add the app the first time, so do that right after setting up the administrator. An email tells the administrator about it. After that only `skill-trail admin reset` removes the app, for example when the phone is lost.
- A code counts for the half minute it belongs to and the ones before and after, and opens the area once. Five wrong codes are allowed, then one every five minutes, and never more than 20 in a day. After the fifth in a day an email tells the administrator, because whoever tries codes has the password. `skill-trail admin reset` starts the count over.
- The secret of the app is stored as it is, because the server has to calculate with it. It is not in the export or the backup.
- The administrator's own account cannot be blocked, signed out or deleted there. Nobody can become administrator over HTTP.
- Blocking ends the sessions of the account and its links at once. The records stay until the account is deleted.
- `api/src/events.rs` writes down what happens to accounts and in the admin area. The log is kept for 90 days, at most 10,000 lines, and what is older goes at the next sign-in. A new kind also needs a text in `web/src/i18n.ts`.

## Covers

A grown-up can look a title up in the open catalogue of the National Library of Norway, which is free and needs no key. `api/src/library.rs` does this on the server, so the browser still talks to nobody else.

- Only the words of the title are sent, with a neutral client name. The library sees the server's address, not the family's.
- The browser gets and returns the library's name for a picture, such as `URN:NBN:no-nb_digibok_…_C1`, never an address. The server checks the name and builds the address itself; the library's two hosts are fixed in the code. Redirects are not followed.
- Each request has five seconds. Answers over 1 MB and pictures over 128 KB are refused, and so is anything that is not a whole JPEG of a sensible size. Nothing is decoded or changed on the server.
- The picture is fetched once, when somebody picks it, and stored in our own database. The library's small size, 200 pixels high, is used because larger ones are not open for newer books.
- When the library does not answer, nothing else stops working.
- Real covers are copyrighted. They belong in the database only, never in Git, tests, pull requests or published pages.
- `LIBRARY_ORIGIN` sends the questions to a stand-in instead. Tests always use one. Do not set it in production.

## API

JSON fields are camelCase and dates are `YYYY-MM-DD`. Everything needs a session except health, the contact, `login`, `logout`, `forgot-password` and the links other than `email`. Unknown fields are rejected.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Database check |
| `GET /api/contact` | `{name, email}` of whoever runs the app, or `null` in both |
| `POST /api/auth/login` | `{email, password}`, returns the session and sets the cookie |
| `POST /api/auth/logout` | Ends the session |
| `GET /api/auth/session` | `{accountId, email, admin, language}`, or 401 |
| `POST /api/auth/forgot-password` | `{email}`. The answer never says whether there is an account |
| `POST /api/links/open` | `{token}`, returns `{purpose, email, language}`; `purpose` is `invite`, `password` or `email` |
| `POST /api/links/join` | `{token, password, language}`, makes the account, returns the session and sets the cookie |
| `POST /api/links/password` | `{token, password}`, sets a new password and signs out everywhere |
| `POST /api/links/email` | `{token}`, gives the account its new address and returns the session |
| `PUT /api/account/password` | `{password, newPassword}` |
| `POST /api/account/email` | `{email, password}`, sends a link to the new address |
| `POST /api/account/sign-out-others` | Signs out the other devices, returns `{signedOut}` |
| `POST /api/account/delete` | `{password}`, removes the account and everything in it |
| `GET /api/admin` | For the administrator: `{hasAuthenticator, secondsLeft}`; `secondsLeft` is `null` when the admin area is closed |
| `POST /api/admin/authenticator` | `{password}`, returns `{secret, link}` for the authenticator app, until a code from it has been used |
| `POST /api/admin/open` | `{password, code}`, opens the admin area and returns the same as `GET /api/admin` |
| `POST /api/admin/close` | Closes it |
| `GET /api/admin/overview` | Only while it is open, like all below: `{accounts, invitations, events}`, with the newest 100 events |
| `POST /api/admin/invitations` | `{email, language}`, sends an invitation |
| `POST /api/admin/invitations/cancel` | `{email}` |
| `POST /api/admin/accounts/{id}/…` | `block`, `unblock`, `sign-out`, `password-link` or `delete` |
| `PATCH /api/settings/language` | `{language: "nb" or "en"}`, returns the session |
| `GET`, `POST /api/books` | List, or add `{title}`. A book is `{id, title, finishedOn, cover, pages}`; `cover` is the address of its picture or `null` |
| `PATCH /api/books/{id}` | Correct the title |
| `PUT`, `DELETE /api/books/{id}/finish` | Set `{finishedOn}`, or clear it |
| `POST /api/covers/search` | `{title}`, returns `{editions}`: at most six with a cover, or none |
| `GET /api/books/{id}/cover?v=…` | The picture. The address changes with the picture, so a browser may keep it |
| `PUT`, `DELETE /api/books/{id}/cover` | Fetch and store the picture of a found edition, `{picture, pages}`, or remove it; both return the book |
| `POST /api/readings` | `{bookId, activityDate, pages, activeSeconds}` and an optional `requestId` |
| `PATCH`, `DELETE /api/readings/{id}` | Correct, or hide |
| `GET /api/progress` | `{today, summary, readings, submarine}` |
| `POST /api/submarine/parts` | `{part}`, mounts one of the offered parts and returns `submarine` |
| `PUT /api/submarine/name` | `{name}`, or `null` for no name; returns `submarine` |
| `GET /api/export` | ZIP file |

A client that may have to send a reading again puts the same `requestId` on every attempt. The first one stores it (201); later ones return the stored reading (200), so a page is never stored twice. The answer shows the reading as it is now, also when it was corrected or deleted in the meantime; a repeat changes nothing. Different data needs a new id. The id is a technical key: it is not in any response or in the export.

Errors look like `{error: {code, message}}`: 401 not signed in, 403 wrong origin, a blocked account, a wrong password or code from somebody who is signed in, or the admin area when it is closed or for others, 404 not found, 409 duplicate title, a part that is not offered, an address that is taken, or no room for more, 410 a link that is used or too old, 422 invalid input, 429 too many requests, login attempts or emails, 502 the library or the email service did not answer, 503 no more files today.

## Calculations

- `submarine` is `{name, parts, waiting, offer}`. Only the name and the chosen parts are stored. Every ten pages give one choice; `waiting` is what is earned and not yet chosen, and `offer` holds the three parts to choose from. The rules and the list of parts are in `api/src/workshop.rs`.
- The parts wait in a fixed queue. The three first ones are offered; the chosen one leaves the queue and the other two go to the end, so every part is shown once before any comes back.
- A chosen part is never taken away. When pages are corrected or deleted, the next choice comes once the pages have caught up.
- Choosing the same part again changes nothing, so the app can safely repeat a request. A row lock keeps two devices from using the same choice.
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

- `skill-trail.json`: `formatVersion: 5`, export time, language, the submarine's name and parts, books with `finishedOn` and their covers as Base64 text, and readings;
- `books.csv` and `reading_records.csv` for spreadsheets. Cells that could be read as a formula get a leading apostrophe.

It holds the records of one account, and never the email address, the password hash, sessions or deleted readings. New kinds of data must be added to it, and to the restore below.

`skill-trail backup <folder>` writes all accounts into one ZIP file, named after the time in UTC:

- `accounts.json`: `formatVersion: 1`, and for each account its number, email address, whether it is the administrator's, when it was made or blocked and the day it was last used;
- `accounts/<number>/skill-trail.json`: the records of that account, in the same format as an export.

It has no password hashes and no links. The command never replaces a file, reads the result back and checks that a restore would accept it. If anything is wrong it ends with an error.

`skill-trail restore <file>` reads back a backup, an export or the `skill-trail.json` inside one. It is an operator command, not an API route.

- It works only when the administrator's is the only account and has no books or readings, not even deleted ones, and the submarine has no name or parts.
- An export goes into that account. A backup brings back all accounts with their numbers. The administrator keeps the address and password just given to `skill-trail admin init`; the others have no password until they choose a new one, and nobody is signed in.
- The file is checked before anything is written, with the same rules as the API, and it must have exactly the fields of its format version. Versions 3 to 5 are read; version 4 is from before there were covers, and version 3 from before the Workshop. When one of the two formats changes, keep reading the older versions too, or old backups become useless.
- A part that this version of the app does not know is kept, not refused: it may come from a later version.
- Everything is written in one transaction, so a failure leaves no data behind. Two books with the same title, for example, are only found by the database.
- Accounts, books and readings keep their numbers, because the order of readings on the same day depends on them. New ones continue after the highest restored number.
- The export has no created or changed times. Restored readings get the day they were read, and the other rows the time of the restore; no screen shows it.
- Error messages name records by number and never quote titles, email addresses or the submarine's name, because they can end up in cloud logs.

## Frontend

- `#/` is the dive, `#/read` the reading screen, `#/workshop` the Workshop and `#/station` one station. The grown-up area has `#/history`, `#/books`, `#/progress` and `#/settings`, with `#/notebook` behind History and `#/account` and `#/admin` behind the settings. The logbook of finds and stations is `#/logbook`. The reading screen is open exactly while the clock runs (`web/src/useRoute.ts`), so the phone's back button pauses.
- `web/src/readingSession.ts` holds the running clock and every finished page the server has not confirmed. Both are one value in local storage (`web/src/device.ts`), so "Side ferdig" keeps the page and stops the clock in one step, and a reload loses neither. Every page is started by hand.
- `web/src/useRecords.ts` sends waiting pages one at a time and keeps trying. A page leaves the device only after the server has answered with its number. Sending and reading never overlap, so no page counts twice in the depth.
- Depth is `(pages on the server + waiting pages) × 10`. Each device remembers the depth it showed last; a greater one plays as a descent.
- Lines typed on the notebook page (`web/src/notebook.ts`) are kept on the device too, and go to the server as waiting pages.
- The links in emails open `#/join/…`, `#/new-password/…` and `#/new-email/…` (`web/src/emailLink.ts`, `web/src/components/LinkPage.tsx`). Opening the page uses nothing up; pressing the button does. The secret stays in the address until then, because a phone may load the page again when somebody comes back from a password manager, and leaves the address and the history entry afterwards.
- Signing out removes what the device remembers about reading. The choice to hide the clock stays. The device also remembers whose reading it holds: when another account signs in, everything is removed first, so waiting pages never reach somebody else's records (`web/src/App.tsx`). If the server does not have some of those pages yet, the device asks before that.
- `#/privacy` is the privacy page, for everybody. Its texts are in `web/src/privacy.ts`: change them together with what is stored, who keeps it and for how long. Who runs the app comes from the variable `CONTACT`, because this repository is public.
- The admin page (`web/src/components/AdminPage.tsx`) takes everything off the screen when the 15 minutes are over, and asks the server again when a phone wakes up.
- `web/src/dive/` draws the submarine with three.js. `web/src/components/DiveScene.tsx` downloads it after sign-in, only for the dive. It is built in short slices so the page stays responsive; until it is ready, or without WebGL, the last picture or plain water is shown.
- The Workshop (`web/src/components/WorkshopScreen.tsx`) lies over the running dive, so there is only ever one 3D scene. It tells the dive which part to try on and what the camera should turn to. Trying on is not stored.
- Each part is one file in `web/src/dive/parts/`. A new one also needs its id at the end of `PARTS` in `api/src/workshop.rs` and its name and sentence in `web/src/i18n.ts`. Never rename an id or change the order: both decide what has already been chosen and what is offered next.
- `web/src/stations.ts` works out from the books and readings where every station stands. The dive is told about one station at a time: the one at the boat's depth, or the one being visited. A visit moves the boat with a cut and is not remembered as a depth.
- `web/src/dive/stationInWater.ts` builds the station when the first one is needed, after the boat is on the screen, and then only changes its place and its cover. Its shape is `habitat.ts`, its materials and lights are `station.ts`.
- `web/src/discoveries/` holds the finds: their catalogue, photos, screens and own texts. What is found follows from the depth and is never stored; only which finds this device has shown is kept, in local storage. `sources.ts` records where every depth, fact and photo comes from, and tests check that none is missing. `passers.ts` and `passerSources.ts` do the same for the animals that swim by, `companions.ts` and `companionSources.ts` for schools and jellyfish. `visitors.ts` puts them all in the order in which they come.
- All animals are built in 3D by the code itself; there are no model files. `web/src/dive/creatures/` describes each large one by cross-sections, fins and a painted skin, under the same id as in `passers.ts`, and `web/src/dive/passer.ts` lets it swim by. `shoal.ts` and `jellies.ts` draw the schools and the jellyfish, as many copies of one body in one draw call. The graphics chip moves them all. `visits.ts` lets one of them in at a time and decides how long the water stays empty in between (`QUIET`).
- `web/src/dive/water.ts` turns a depth into colours and light, and says where that departs from the truth. The lamps of the boat are in `lamps.ts`, `hullLights.ts` and the parts; `LAMP_COUNT` in `waterShader.ts` is the most that can shine at once, and every one more costs time in each picture.
- After a new title, `web/src/components/NewBookScreen.tsx` offers the covers the library has. The book is already stored then, so skipping, finding nothing or an error leads straight on to the dive. The books page finds, changes and removes covers later.
- The demo and the browser tests use made-up books with drawn covers from `web/src/demo/covers/`. `web/e2e/library.mjs` stands in for the National Library, and `web/e2e/mail.mjs` for the email service: it keeps the letters in memory and shows them at `/letters`.
- `web/src/i18n.ts` holds both languages with the same shape. Server messages are never shown directly.
- `web/src/useOsloDate.ts` refreshes the date at midnight in Oslo and when the page returns to view.
