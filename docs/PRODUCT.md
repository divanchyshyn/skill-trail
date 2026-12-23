# Skill Trail — product definition

> First version · 2026-12-21; single shared-access and finished-books revisions · 2026-12-23. This document defines behaviour and boundaries, not implementation. Open points are listed in §6.

## 1. Problem and users

Skill Trail makes progress in reading and writing visible. The learning itself happens in ordinary books and notebooks, away from the screen. That progress is slow and easy to miss from one day to the next. Skill Trail is where the adult records what happened, so both can see that effort accumulates and skills change over time.

It is a **record-and-visualize** tool, not a practice app. It does not supply exercises, reading texts, lessons or marking. Its value is remembering, showing and celebrating what happened outside it.

**Users in the first version**

- **One adult — the family organiser.** Sets the shared password, usually adds and corrects records, marks books finished, exports data and observes the work, and supplies any judgement in a count. There is no separate administrator login: anyone who signs in can use every workspace feature.
- **One child — the learner.** A beginning reader who reads slowly, often letter by letter, and can get through roughly two pages of a beginner's book. Uses the same shared password and workspace as the adult. There is no read-only child view, child account or child profile; anyone who signs in can use every feature. He uses it with the adult now; the experience should not prevent him from using it more independently later.
- There are no roles and no public registration.

Both use the same responsive web application in a browser on a **smartphone, tablet or desktop**. The interface is available in **American English** (the default saved app language) and **Norwegian Bokmål**, with one saved language choice for the whole workspace. There is no native app. Because the child is still learning to read, learner-facing text must be short, concrete and legible. That is not a reason to make the product childish; see §3.8. There is no spoken support.

## 2. Real scenarios

1. **A timed reading at the table.** The child reads a physical book. The adult opens the book in Skill Trail on a phone or tablet, starts the stopwatch, pauses if they are interrupted, resumes and stops at the end. The adult confirms the active time and enters the whole pages read. Saving updates the time-per-page history and reading streak.
2. **Entering an earlier reading.** The adult records a reading from yesterday or months ago: date, book, whole pages and elapsed time. This has the same standing as a timed record. It shows up in the history and can contribute to the current streak.
3. **A finished book.** On the day the child finishes a book, the adult marks it finished and records that date. No timed session is needed. The book joins the count of books finished and its completion is acknowledged. If the child rereads it later, it is not counted again.
4. **Writing in a notebook.** The child writes in his notebook; the app is not open for the writing. The adult later enters the date, the number of words and the number of sentences. The writing totals increase. No time, correctness mark or text is recorded.
5. **Looking at progress together.** The child opens the shared workspace and sees the reading streak, growing totals and how time per page has changed. The language switch changes the whole interface at once; the one saved choice applies to everyone who signs in. There is no comparison with anyone else and no separate read-only view: anyone who signs in has the same controls.

## 3. Agreed rules and definitions

### 3.1 Dates and scope

- A record is dated with the calendar date on which the activity happened. Past dates are allowed, and several records may share a date. Date only; time of day is not recorded.
- The first-version skills are **reading** and **writing**. Arithmetic is for a later version.
- There are no difficulty ratings, levels or grades for books or tasks. Results are descriptions of recorded activity, not standardised tests.
- Every progress comparison is against the child's own records. There is no leaderboard, rank or comparison with other children.

### 3.2 Reading and books

**The activity** is reading a physical book. Skill Trail supplies no reading text.

**A book** is identified by a title only. Author, difficulty, reading level and page length are not part of the record.

**A reading record** contains:

- the activity date;
- the book it belongs to;
- the number of **whole pages** read;
- the **active reading time** in seconds.

Pages must be a positive whole number; partial pages are not supported. Each reading record belongs to one book.

**The stopwatch** is used only for reading. It starts, pauses, resumes and stops. Paused time does not count. After stopping, a confirmation step shows the active elapsed time and asks for the pages (and book and date) before saving. The adult can correct the time and amount at this point. Only a confirmed reading becomes a record.

**Manual readings** use the same fields for historical readings or readings that were not timed. A manual record is not a different kind of record: it has the same meaning in totals and streaks.

**Time per page** is:

> active reading seconds ÷ whole pages read.

The minutes-and-seconds display is rounded for presentation; calculations use the recorded seconds and pages. A total or period average is **total active seconds ÷ total pages**, not the average of the individual session ratios.

> Example: 10 minutes for 1 page is 10:00 per page (minutes:seconds). Eight minutes for 2 pages is 4:00 per page. Together they are 18 minutes for 3 pages, or 6:00 per page—not the average of 10:00 and 4:00.

Because no book difficulty is recorded, a lower time per page is evidence of a faster recorded reading, not proof that reading ability has improved on an equal-difficulty test. The product must not present it as a standardised score.

**Finished books** are marked explicitly with a finish date; a timed reading record is not required. A book has one current finish date at a time. Marking a finished book again or changing its date changes that same value and does not count the book again; marking it unfinished clears the date and keeps the book and its readings. There is no completion history. The **finished-book count** is the number of books with a finish date; it is all-time. Existing readings are never treated as finishes, adding readings before or after finishing changes neither the date nor the count, and rereading is not tracked. A finish date is date-only. When an unfinished book is first marked finished, the form defaults its date to today in Europe/Oslo; changing a finish date starts from the book's current date. Past dates are allowed and future dates are rejected.

Reading records do not measure accuracy, comprehension, fluency or mistakes. Skill Trail never listens, records audio or marks a reading.

### 3.3 Writing

Writing also happens outside the app, in a notebook. A writing record contains only the date, a word count and a sentence count, entered by the adult.

The counts include everything the child wrote, whether or not spelling or punctuation is correct. The adult judges what to count as a word or a sentence; the app applies no linguistic test and gives no correctness mark. No writing time, speed, sample, photograph or written text is stored.

Writing is followed through growing totals of words and sentences, not through speed.

### 3.4 Arithmetic — deferred

Arithmetic is not tracked in the first version. No operation set, number range, unit or timing rule is agreed yet. It remains a possible later skill, to be defined before implementation.

### 3.5 Progress, streaks and recognition

The real measurements and accumulated totals are the progress display; the product does not invent one overall skill score, level or currency. Progress is always shown against the child's own history.

Four kinds of progress deserve recognition:

- **Reading regularly** — the current reading streak and milestones at **7, 14 and 30 consecutive days**.
- **Personal improvement** — a truthful trend of time per page over the child's own history, with a new lowest recorded time per page highlighted.
- **Finished books** — the all-time count of books with a finish date, with each finished book's date shown in Books.
- **Growing writing** — cumulative word and sentence totals.

**A reading streak** counts consecutive calendar days for which at least one reading record exists. It is a daily goal, not a minutes or pages target. Several records on one day count as one day. A missed day breaks the streak; there are no freezes or repairs. Readings entered from history count exactly like new records and can create or extend the current streak. The current streak runs from today, or from yesterday when there is no reading today; once the latest reading is older than yesterday, it is zero. Writing does not count toward a reading streak, and a finish date alone does not make a reading day; only reading records do.

Streaks are recognized at 7, 14 and 30 days. The exact reward treatment is not yet chosen. The product has no reminders or notifications in its first version.

### 3.6 Language and access

- The interface exists completely in **Norwegian Bokmål** and **American English**.
- **American English is the default saved app language.** The preference is one app-wide setting stored in the shared workspace and remains after signing out and back in. A language switch is available on the sign-in gate and in the workspace. A choice made on the gate is local and is not saved until sign-in. After sign-in, the workspace's one saved choice applies to everyone who signs in and changes the entire interface at once. Interface copy is never mixed and labels are never repeated in both languages.
- English is only another interface language, not a practice subject. There is no spoken support in either language.
- **Access is one shared password set by the operator.** There are no adult and child accounts, no roles, no read-only child view, no child profile or display name and no child-specific endpoint. Anyone who signs in can use every feature. No public registration or self-service recovery screen exists.

### 3.7 Privacy, retention, export and deletion

- The workspace stores only the records, book titles and finish dates, shared password hash, one app-wide language setting and session data needed for the tracker. No display name, birth date, photograph, child email address, location or free-text notes are collected.
- There are no public profiles, sharing features, third-party analytics or advertising trackers. Personal data is used only to provide Skill Trail to this family.
- **Retention:** all records are kept indefinitely. There is no automatic deletion for age or inactivity. Removal happens only by deliberate action.
- **Correction and deletion:** a signed-in user can correct records, and derived totals and streaks reflect the correction. Deletion is a soft delete so that a mistaken deletion can be reversed by direct database access. Not every administrative action needs a UI. Soft-deleted records are hidden from the app and excluded from totals and streaks; they remain recoverable through direct database access.
- **Export:** anyone who signs in can export the active data as spreadsheet-friendly CSV together with a complete JSON copy. The current export covers active reading records, their books and finish dates, and the one saved app language; writing records are not included because that feature is not implemented. The JSON copy is format version 3: book entries carry `finishedOn` (null when unfinished), `books.csv` has columns `book_id,title,finished_on` with an empty final field for unfinished books, `settings.language` remains instead of the removed child `profile` object, and there are no display names. Import is not part of the first version.
- **Hosting:** hosting must be within Europe, since the family is in Norway. The current production choices and their provider-documentation references are recorded in [OPERATIONS.md](OPERATIONS.md#production-settings): Cloud Run `europe-north1` (Finland) and Neon `aws-eu-central-1` (Frankfurt). The US locations used for the disposable spike are not approved for real child data. Confirm region and free-tier usage during setup; if these choices cannot meet the project's constraints, decide explicitly before storing real data.
- No real child data is stored until the family access gate exists and is tested. Export and a tested deletion path must exist before the family relies on a deployed service for real history.

### 3.8 Visual character

Skill Trail should look modern, considered and pleasant to use. It is a tool for a learner who does not like very childish things, so the interface must not be infantile: clarity for a beginning reader is not a reason for baby talk, cartoon mascots or toy-like decoration. Take the visual identity from the domain—books, reading, writing, time and visible progress—and make progress feel worth looking at. The shared workspace can be simple where that helps a beginning reader, but it should feel like a real product for the child, not a preschool game. This applies to wording, illustration, colour, typography and reward treatments.

### 3.9 Shared workspace

- The shared workspace has five destinations: **Record**, **Progress**, **History**, **Books** and **Settings**. Record is the default and puts the stopwatch first. The language switch and sign-out remain in the global top bar.
- The stopwatch continues to count while the user moves between these destinations, and an unfinished confirmation keeps its draft. It is still discarded on reload or close, as in §3.2. Correcting an existing reading and entering a past reading happen in History; the export lives in Settings.
- Books shows each book's finish state. An unfinished book can be marked finished from an inline form; a finished book shows “Finished” in English or “Fullført” in Norwegian with its date, and offers controls to change the date or mark it unfinished. When marking an unfinished book, the finish-date form defaults to today in Europe/Oslo; changing a date starts from the current date. Past dates are allowed and future dates are rejected. Progress shows a localized “Books finished” / “Fullførte bøker” stat card from the all-time count, including when it is zero or there are no readings; chart period filters and paging do not change it.
- Large reading histories stay navigable without changing what the totals mean. The all-time summary always covers all active readings and the finished-book count. The chart can be filtered by period (all dates, 30 days, 3 months or 1 year) and shows windows of up to 12 readings; History shows up to 20 readings per page. Both expose their current page, and the chart exposes the same detail as readable text for touch and assistive technology.
- The whole website has one modern light-blue identity: a cool blue-tinted canvas, white cards, navy text, blue primary controls and blue selected and highlight states, with restrained shadows and spacing. The sign-in gate and workspace use the same palette for every screen and state; no separate role or flow switches to the earlier warm paper or green treatment.

## 4. Scope and explicit non-goals

**First-version scope**

- one shared password-protected workspace, no roles or public signup;
- browser use on smartphone, tablet and desktop;
- reading records with book title, whole pages and active time; stopwatch with pause/resume and manual historical entry; finished-book marking and count;
- writing records with date, words and sentences;
- progress from the child's own history: time-per-page trend, totals, current reading streak with 7/14/30-day milestones, personal-best highlight, finished-book count and growing writing totals;
- interface in Bokmål or American English, with one saved app-wide choice;
- modern, domain-focused visual design, readable for a beginning reader without being childish;
- corrections, soft deletion and export described above;
- the privacy and hosting requirements above.

**Explicit non-goals**

- **Practice and teaching:** no reading passages, exercises, prompts, lessons, generated text or curriculum.
- **Automatic assessment:** no microphone or voice input, no listening, error marking, comprehension tests, fluency judgement, automatic scoring or diagnosis.
- **Arithmetic in the first version.** It is a later skill to consider, not part of this scope.
- **Book difficulty and reading levels.** No difficulty metadata or difficulty-adjusted score for now.
- **English practice.** English is only an interface translation.
- **Capture:** no photographs, OCR, uploaded writing or text samples.
- **Competition and social features:** no leaderboards, rankings, public profiles, sharing or comparison with other children.
- **Native apps.** A browser application only.
- **Advertising, third-party analytics or tracking.**
- **Reminders and notifications in the first version.**
- **Import.** Export exists; importing a backup is not part of the first version.

## 5. First vertical slice

> This section records the first vertical slice and its acceptance criteria. Later slices added export, deletion, single shared access and finished books; the current behaviour is defined in the sections above.

The first coding slice proves **one complete reading loop**. It is a small checkpoint, not the whole first-version scope.

- An operator can set one shared password; anyone who signs in can use the whole workspace. There is no public signup and no full access-management screen is required yet.
- A signed-in user can add a book by title, then save a reading record linked to it in either of two ways: a manual date/pages/time entry for a past reading, or the stopwatch with start, pause, resume, stop, and a confirmation step for active time and pages.
- The saved record appears in a shared progress view with a time-per-page trend, overall time per page, total reading time, total pages and current reading streak.
- The child can sign in to the same shared workspace and progress view with the one shared password. An obvious switch changes between Norwegian Bokmål and American English, and the one saved choice applies to the whole workspace.
- The reading loop works in a phone, tablet and desktop browser.

Writing records, marking books finished and counting them, streak milestones, recognition animations, export and deletion are **not** in this first slice. They remain in first-version scope and follow after the reading loop works. The slice may be tested locally with dummy data. Real family history must wait for the access gate and the export/deletion safeguards in §3.7.

### Observable acceptance criteria

1. **Private access.** A signed-out visitor sees a password-only sign-in gate, not progress. No public account creation is available. One shared password grants access to the workspace, and anyone who signs in can add, edit and delete records. There are no roles, read-only child view, child profile or display names.
2. **Book and manual record.** As a signed-in user, create a book with a title only. Save a past-dated reading record linked to it with whole pages and an elapsed time. After a reload and sign-in, the date, title, pages, time and time per page are still present. Fractional pages cannot be saved.
3. **Stopwatch.** Start it. Pause, wait, then resume; the displayed active time does not advance during the pause. Stop it. The confirmation step displays active elapsed time and lets the user change the time, pages, book and date before confirming. Cancelling leaves no saved record; confirming saves exactly the confirmed values.
4. **Correct arithmetic.** With recorded sessions of 10:00 for 1 page and 8:00 for 2 pages, the trend shows both results and the summary shows 18:00 total, 3 pages and 6:00 per page—not 7:00. Time is shown in minutes and seconds and persists after reload. No invented score or comparison with others appears.
5. **Streak.** Records dated today and yesterday show a streak of 2. A second record today still shows 2. A record dated the day before yesterday shows 3. A missing calendar day breaks the run. Adding a historical record can rebuild the current streak.
6. **Language.** The one saved app language starts as American English for a new workspace. The sign-in gate has a local language switch; its choice is not saved until sign-in. Switching after sign-in changes all labels at once with no bilingual labels. The choice survives reload and a later sign-in and applies to everyone who signs in. No audio is present.
7. **Devices.** The complete path—sign in, add a book, enter a reading, see progress—is usable at phone width (360 CSS px), tablet width (768 CSS px) and a desktop width. There is no horizontal page scroll in this flow and the controls are usable by touch.
8. **Visual character.** The gate and shared workspace screens have a coherent modern look and feel built around reading, writing and visible progress rather than a children's-game theme. Learner-facing wording and visuals are clear without baby talk, cartoon-mascot-led styling or toy-like decoration. The adult reviews the slice against §3.8 before accepting it.

## 6. Decisions and remaining open points

### Resolved for the first local slice — 2026-12-21

- **An unfinished stopwatch.** The stopwatch warns before the page is left and is discarded on reload or closing; nothing is saved before confirmation. While the page stays open, active wall-clock spans count, including device sleep; the adult can correct the time on the confirmation step. A browser may suppress the leave warning.
- **Calendar day boundary.** Europe/Oslo determines the calendar date used for today, the default reading date and the current streak. Records remain date-only.

### Resolved for the data-safety slice — 2026-12-22

- **Export of soft-deleted readings.** Export contains active books and records only. Soft-deleted records are hidden from the app and export but remain recoverable through direct database access. Restoring is not an app action.
- **What an export is.** The download is one ZIP containing spreadsheet-friendly CSV files and a versioned complete JSON copy of the active data the app holds. It is not an import format, and its guarantee grows with the data model: writing records and finish dates must be added when those features exist.
- **Backup erasure and full-history deletion.** Soft deletion and correction are not guarantees of erasure from database backups or write-ahead logs. Backup retention and any whole-history hard purge remain unsettled; no such UI or operator procedure is implemented.

### Resolved for the single shared-access change — 2026-12-23

- **One shared password-protected workspace.** This supersedes the 2026-12-21 two-account sign-in choice and every earlier rule built on separate adult and child credentials, roles, a read-only child view, a child profile or display name, or per-account languages. One password, set and reset by the operator, grants access to the whole workspace; anyone who signs in can use every feature. There are no roles, child-specific endpoints or public signup. The sign-in gate asks only for the password, plus the language switch.
- **Migration and credentials.** Database migration 4 creates the singleton `app_access` record with the password hash and one language. It copies the existing Grown-up password hash and saved language, or English when no language was saved. It deletes both accounts and their display names and all sessions, while preserving books and readings, including soft-deleted readings. If there was no main credential, access stays unconfigured and the former child password is not promoted.
- **One saved language.** The one saved app language belongs to the shared workspace and defaults to American English; an existing Grown-up saved choice is carried over. The language switch remains on the gate and in the workspace. A gate choice is local and is not saved until sign-in; a language change after sign-in is saved for the workspace and applies to everyone who signs in.
- **Export format version 2.** The complete JSON copy has `settings.language` instead of the removed child `profile` object and contains no display names. Books and readings data are unchanged. At that time writing records and finish dates were not yet included because those features were unimplemented; finished books were future work. That export format is superseded below by format version 3 with finish dates.
- **Operator commands.** Access is managed with `skill-trail access init [--stdin]` and `skill-trail access reset-password [--stdin]`. The commands take no child name, second password or role argument. Initialization refuses to replace an existing password; a reset signs out every session. `--stdin` takes one LF-terminated password line.

### Resolved for the finished-books change — 2026-12-23

- **One optional finish date per book.** A book has one current optional date-only finish date. A signed-in user can mark it finished with a required date, change that date, or mark it unfinished. Clearing the date keeps the book and its readings. Repeated marking changes the same date and a book is counted at most once. Existing readings are never inferred as finishes, and readings before or after finishing remain allowed without changing the finish date or the count.
- **Finished-book count and the streak.** The count is the all-time number of books with a finish date; it is independent of reading records and not affected by total time, pages, time per page or chart period filters. It is shown on Progress even at zero or with no readings. A finish date alone does not create a reading day or extend the reading streak; this resolves the previously open finished-books/streak question.
- **Date rules and migration.** Marking an unfinished book defaults its finish date to today in Europe/Oslo, and changing a finish date starts from the current date. Past dates are allowed and future dates are rejected. Migration 5 only adds the nullable `books.finished_on` column; existing books start unfinished and existing rows are not inferred or modified. No completion history is stored.
- **Export format version 3.** `skill-trail.json` book entries include `finishedOn` (null when unfinished); `books.csv` columns are `book_id,title,finished_on`, with an empty final field for unfinished books. Everything else matches format version 2. Finish dates are included in the complete export; writing records remain unimplemented.

### Still open

1. **Writing count fields.** Must every writing record fill both the word and sentence count? The draft assumes both are required whole numbers and that zero is allowed; the app will not infer one from the other.
2. **Reward design.** The visual metaphor (for example chart, growing tree or stars), the look of a streak milestone and any additional animation or acknowledgement for a finished book are not chosen. Finished books currently show a date and an all-time count; the required outcomes are in §3.5, and the visual character must follow §3.8.
