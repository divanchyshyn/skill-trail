# How a change is made

## The short version

1. Update `main`, then create a branch: `feat/…`, `fix/…`, `refactor/…`, `docs/…` or `chore/…`.
2. Make the smallest change that works, with tests.
3. Run the checks that matter for it and read your own diff.
4. Open a pull request and wait for the five checks.
5. Squash-merge, delete the branch, update local `main`, and tell the user what changed.

The user does not need to approve each merge, but can ask to hold any of them. A release to production is always a separate request; see [OPERATIONS.md](OPERATIONS.md).

## Before you start

- `git status` must be clean. If there is work you did not make, stop and ask; never stash, reset or discard it.
- `git config --local --get core.hooksPath` must print `.githooks`. In a fresh clone, set it with `git config --local core.hooksPath .githooks`.
- For anything large, agree on a plan first: what changes for the user, which parts are touched, how it is tested.

## Tests and docs

- New behaviour comes with tests, and a bug fix with a test that would have caught it.
- Database tests run against a real Postgres. Browser tests cover the main path at phone, tablet and desktop width.
- Before adding a test, look whether another already proves the same. Rules are tested where they are written; one test through the API or the app shows that they are used.
- Tests cannot judge looks. Show the user the result. `pnpm --dir web build:demo` builds the whole app with made-up records into one file, `web/dist/demo/index.html`. It needs no server and loads nothing, so it can go on a private page and be opened on a phone.
- Update a document only when it would otherwise be wrong. Do not write history into docs; Git has it.

## Pull requests

Keep one outcome per pull request. The description says what changed and why, what was checked and what was not. The title becomes the commit title, for example `feat: keep the timer after a reload`.

These always need a **second review by a fresh agent** before merging, because mistakes there are hard to undo:

- accounts, login, sessions or passwords;
- migrations or stored data, including export, restore and deletion.

Fix what the review finds and note it in the pull request. If you disagree with a finding that matters, ask the user.

## Protection on `main`

A GitHub ruleset requires a pull request, squash merging and five green checks: `api`, `web`, `image`, `browser` and `release-checks`. The hooks in `.githooks/` stop accidental commits and pushes to `main`. Never use `--no-verify`, force-push or weaken a check to get it green. To undo a merged change, open a revert pull request.

CI has no access to the cloud and does not deploy. On `main` it keeps the built image for 14 days so a release can use exactly that image. Third-party GitHub Actions are pinned to a commit.

## Migrations

- The server does not migrate on startup. Migrations run as an explicit command, locally and during a release.
- Never edit or reformat an applied migration, and never touch the `_sqlx_migrations` table. Checksums cover the exact bytes, and `.gitattributes` pins these files to CRLF. In an older clone with LF files, delete and restore them: `rm api/migrations/*.sql && git checkout -- api/migrations/*.sql`.
- A migration must work with the version currently serving, because that version keeps running until the switch.

## Disk space on the development PC

Docker's data disk is on D: and does not shrink by itself; browser downloads go to C:.

- Check free space before heavy builds. Below 10 GB on either drive, tell the user; below 5 GB, do not start.
- Give test stacks their own Compose project name, such as `docker compose -p skill-trail-e2e …`.
- Afterwards, stop and remove only what this session created. Never run a blanket `docker system prune`, and leave `learn-and-play*` and `lap-*` alone.
