# Skill Trail — operator runbook

> **Version 5.0 · 2026-12-21.** This file is the procedure to follow. The reasoning, DSH working habits and optional Rust-familiarity approach are in [`docs/WORKING-AGREEMENT.md`](docs/WORKING-AGREEMENT.md). The binding delivery workflow is in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). The already-completed hosting spike and its raw evidence are in [`spikes/cloud-run-neon/RESULTS.md`](spikes/cloud-run-neon/RESULTS.md).
>
> **Production Google account:** production must use a **different Google account** from the disposable spike. The spike's resources are gone, its CLI login was revoked, and nothing from its account, project, billing account or credentials should be reused. Enter the new account and billing ID only in your local terminal — never in this file or Git.
>
> **Code ownership:** DSH writes essentially all application code (working assumption: 99%+). You own product decisions, constraints, review and verification. Rust familiarity is a supporting goal — **you do not plan to write code at least in the beginning**. Expect brief explanations of tools, ecosystem and syntax as they appear, not coding assignments.
>
> **Git and GitHub:** every change after the workflow setup commit goes through a short-lived feature branch, pull request and self-review. A PR whose complete diff contains any non-Markdown file also gets independent fresh-context subagent review and automatic finding resolution; a Markdown-only documentation PR skips that review and may be finalized directly once required checks pass. DSH handles the mechanics and squash-merges at the applicable gate; you are notified and can ask to hold a change. You still decide product/scope changes and deployment. The repository is public, and a GitHub ruleset plus local hooks protect `main`. Never force-push; see §3.4 and [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).
>
> **Where we are:** the public GitHub repository `divanchyshyn/skill-trail` is cloned at `D:\Repositories\skill-trail`. The bootstrap documentation and agent-first delivery workflow are committed and pushed to `main`; §2 is complete, with the `main` ruleset and local hooks in place. The hosting spike is done and cleaned up. `docs/PRODUCT.md` is written and accepted as the first-version product definition. §3 is complete and accepted: the local first reading loop is merged, all required checks were green, and the user accepted its visual character on 2026-12-21. §4 is complete: the dedicated Google Cloud and Neon production foundation exists in the approved European regions. §§5–6 are complete and their record is in [docs/OPERATIONS.md](docs/OPERATIONS.md): the service is reachable at <https://skilltrail.divanchyshyn.com/> with a valid certificate and the database up, and every mapping record is DNS-only. There are no family accounts or real child data, and export/deletion safeguards are missing, so it is not ready for family history. Future service changes, rollback and cleanup use §7.

This runbook is written for Windows PowerShell and assumes the working folder is the current checkout, `D:\Repositories\skill-trail`.

## 0. Before a DSH session

- Start a **new** session for a new bounded task. Do not continue the long setup chat.
- §§4–6 are complete. The custom domain is attached with a valid certificate, but the service is still not ready for real child data: family accounts have not been initialized and export and deletion safeguards are missing. Use §7 for routine changes, rollback and cleanup. The earlier setup prompts remain as records.
- The repository is durable memory; chat is not. Once the repo exists, DSH loads `AGENTS.md` automatically. Read it, `docs/DEVELOPMENT.md`, `docs/PRODUCT.md` and this runbook at the start of build work.
- Tools that need a human input (Google sign-in, Neon login, a browser authorization step) belong to you. Never paste passwords, tokens, connection strings or authorization codes into chat. If a credential is printed by accident, rotate it.
- DSH handles routine Git and GitHub mechanics end to end — branch, commit, push, PR, review where the diff requires it, finding fixes and gated squash merge (§3.4). Markdown-only PRs are finalized directly without reviewer dispatch. You are notified; you still decide product/scope/risk and deployment.
- Check the current state before a step that creates or deletes something. Do not rerun a partly completed step blindly.
- On this PC, **never add a Windows Application Control exception for Cargo**. Run Rust checks/builds in Linux Docker as described in §3 and the spike README. The local `cargo`/`rustc` executables work for formatting; fresh build scripts are blocked.

## 1. Product definition — completed

**Completed 2026-12-21.** The product interview is recorded in [`docs/PRODUCT.md`](docs/PRODUCT.md). That file is the product agreement; §6 records the first-slice choices already resolved and the points that remain open. Do not repeat this stage or settle the remaining open points without the user. The prompt below is retained only as the record of how the definition was produced.

```text
We are defining Skill Trail, not implementing it yet.

Read RUNBOOK.md, docs/WORKING-AGREEMENT.md and spikes/cloud-run-neon/RESULTS.md first.
Do not write application code, edit other project files, run Git commands, call any cloud provider, install packages, or change any cloud resource in this session.

Interview me one topic at a time about:
1. who uses Skill Trail and on which devices;
2. the child-facing language behaviour (Norwegian and English);
3. the exact skills and measurement rules — reading speed, writing, arithmetic;
4. scoring, progress and motivation, without assuming leaderboards;
5. privacy, retention, export and deletion;
6. the single smallest useful first flow and explicit non-goals.

Ask only questions whose answers affect the design. Explain a question briefly when needed. When we have enough, draft docs/PRODUCT.md containing:
- problem and users;
- real scenarios;
- agreed definitions and rules for each skill and measurement;
- scope and explicit non-goals;
- the first vertical slice with observable acceptance criteria;
- unresolved decisions.

Show me the draft and ask me to correct it. Do not write any other project file in this session.
```

**Done when:** `docs/PRODUCT.md` has been read and accepted; guesses are listed as open questions rather than presented as facts. Completed. Do not start coding before the product definition is accepted. If the scope is too large, cut the first slice rather than inventing details.

## 2. Bootstrap docs and make the first commit — completed

**Completed 2026-12-21.** DSH wrote the bootstrap docs and handled the Git/GitHub steps. The first commit, `docs: bootstrap Skill Trail`, is on `main`; the repository now contains the bootstrap documentation plus the retained historical spike, with no application code or cloud resources. The prompts below are retained as a record; the current delivery workflow is in §3.4 and [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

### 2.1 Bootstrap docs — original prompt (completed)

This prompt was used before routine Git was delegated to DSH, so its instruction not to run Git commands is historical and is not a current rule.

```text
Bootstrap the Skill Trail repository documentation. Do not add application code, dependencies, CI, cloud resources, or run Git commands; I will handle Git myself.

Read RUNBOOK.md, docs/WORKING-AGREEMENT.md, docs/PRODUCT.md and spikes/cloud-run-neon/RESULTS.md.

Create only:
- .gitignore for Rust (target/), Node/Vite (node_modules/, dist/), local env/secrets (.env, .env.* except examples, .dev.vars), editor and OS files;
- README.md — what Skill Trail is, current status as "definition/scaffold", links to RUNBOOK.md, docs/PRODUCT.md, docs/WORKING-AGREEMENT.md and the spike result; do not document commands that do not exist yet;
- AGENTS.md — at most two pages: purpose, names, constraints from docs/WORKING-AGREEMENT.md, intended layout (api/ for the Rust service, web/ for the frontend), code ownership ("DSH writes essentially all code; I review and am not expected to write Rust at this stage"), explanation preference (brief in-context orientation to tooling, ecosystem and syntax; no exercises unless I ask), and a clear "Commands are not created yet — add them with the code" section;
- docs/LEARNING.md — an empty optional note template with "Tool / crate / syntax / Where it appears / What it does / Still unfamiliar / Notes".

Do not edit RUNBOOK.md unless a statement is factually wrong. Report files created and any assumption you had to make. Stop before committing or pushing.
```

`docs/PRODUCT.md` was present and accepted before this stage ran.

### 2.2 First commit, push and main protection — completed by DSH

DSH confirmed `gh` was authenticated as the intended account, inspected the files for secrets and unintended content, staged only the bootstrap files and checked the staged diff. It then committed and pushed `main` to `origin` with upstream tracking, and verified the remote commit and clean working tree.

**Main is now protected.** On 2026-12-21 the repository was made public, which makes GitHub Free repository rulesets available. DSH configured and verified the active `main` ruleset: a pull request is required with squash-only merges and linear history, review threads must be resolved, force pushes and deletion are blocked, and there are no bypass actors. Local hooks are a second, local-only backstop. The workflow setup commit was the final direct change to `main`; the full contract is [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) and §3.4. The first real CI jobs now exist and the active ruleset requires their names: `api`, `web`, `image` and `browser`. Secret scanning, push protection, Dependabot alerts and security updates are enabled; non-provider patterns and validity checks remained disabled on the current plan.

**Done when:** `origin/main` contains the bootstrap files, local `main` tracks it, the working tree is clean, and `main` protection is active and verified. Met on 2026-12-21. No app code or cloud resource exists yet.

## 3. Build the first vertical slice locally — completed 2026-12-21

**Do this first.** The product agreement is [`docs/PRODUCT.md`](docs/PRODUCT.md); the delivery rules are [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) and [`AGENTS.md`](AGENTS.md). Complete this section before touching any cloud resource.

### 3.1 Start the build session

1. In a fresh DSH session opened at `D:\Repositories\skill-trail`, paste the **Start a build session** prompt from §8 and fill it in:
   - **Outcome:** the first vertical slice in [`docs/PRODUCT.md`](docs/PRODUCT.md) §5.
   - **Acceptance:** its eight observable acceptance criteria.
   - **Non-goals:** writing records, finished-book marking and counting, streak milestones, recognition animations, export and deletion, and anything else outside that slice.
2. Read DSH's short plan. Approve it or correct it before edits begin. Answer product questions as they arise; you do not write the code.
3. After approval, DSH follows [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md): branch, implement, verify, open a PR, get independent fresh-context review, fix findings, get re-review and squash-merge when the gates are clean. You receive the PR, review, check and merge report.
4. Ask for a brief in-context explanation when DSH introduces a tool, crate or syntax you do not recognise. Ask DSH to add useful notes to [`docs/LEARNING.md`](docs/LEARNING.md).

### 3.2 Local completion checks

**Completed 2026-12-21.** The foundation PR [#2](https://github.com/divanchyshyn/skill-trail/pull/2) landed as `8bdbb5d`; the private reading-loop PR [#3](https://github.com/divanchyshyn/skill-trail/pull/3) landed as `9597c55`. Its exact head was clean after the review rounds required by the delivery contract, including the user-approved extra round for one remaining date edge. The final exact-head run passed all four required checks; a fresh checkout followed the README startup path and passed the browser suite; the local suite had 20 Rust tests, 20 frontend tests and 7 Playwright scenarios. The user accepted the rendered adult and child screens at 360, 768 and 1280 CSS px on 2026-12-21. No production resource was created.

- [x] All eight acceptance criteria in [`docs/PRODUCT.md`](docs/PRODUCT.md) §5 are met.
- [x] A fresh checkout can follow the single startup path documented in [`README.md`](README.md): frontend dev server, API and local Postgres.
- [x] The real local commands are recorded in [`README.md`](README.md) and [`AGENTS.md`](AGENTS.md) and cover Rust formatting, tests, Clippy with warnings denied and a release/Docker build; frontend typecheck, lint, tests and production build; and at least one real database test against a **local** Postgres container.
- [x] A CI workflow runs those real checks on pull requests. Its check names are required in the `main` ruleset and the latest runs are green.
- [x] [`RUNBOOK.md`](RUNBOOK.md), [`README.md`](README.md) and [`AGENTS.md`](AGENTS.md) contain the real commands and any changed facts. No production credentials are used locally.

### 3.3 Run Cargo checks inside Linux on this PC

Never add a Windows Application Control exception for Cargo. The project's Compose services use a Linux Rust image with rustfmt and Clippy and carry the real commands in [README.md](README.md) and [AGENTS.md](AGENTS.md). Run them from the repository root, for example:

```powershell
docker compose run --rm --no-deps api cargo fmt --all --check
docker compose run --rm --no-deps api cargo clippy --all-targets --all-features --locked -- -D warnings
docker compose --profile test run --rm api-test cargo test --locked
```

Do not weaken host security or substitute host Cargo builds.

**Local disk check:** Docker Desktop stores these images, the build cache and test volumes on C:, even though the checkout is on D:. Before a build-heavy verification, record C: free space and `docker system df`. With less than 10 GB free, tell the user and clean or stop before building; never start with less than 5 GB free. Treat cleanup as part of handoff and follow [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#local-disk-and-resource-hygiene): stop only stacks this session started, remove only session-owned Docker and browser-cache artifacts explicitly, preserve shared learn-and-play resources, and report free space, Docker state and any unfinished VHDX compaction. Do not leave a multi-GB build footprint for the user to discover.

### 3.4 Working on a change after bootstrap

[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) is the binding delivery contract; [`AGENTS.md`](AGENTS.md) is the short agent entry point and `.agents/skills/deliver-change/SKILL.md` is the operational checklist. The normal flow is:

1. DSH checks the working tree, branch and hooks, updates `main` by fast-forward, creates a short-lived branch and implements the smallest coherent change. For architecture, auth, data shape or multi-file work, DSH gives a short plan before editing and waits for approval. DSH owns Git mechanics; the user does not type Git commands.
2. DSH runs the relevant checks, self-reviews the diff, stages only intended files, commits, pushes and opens a PR using `.github/PULL_REQUEST_TEMPLATE.md` with the outcome, acceptance criteria, changes, exact verification results, gaps and risks.
3. A PR whose complete diff contains any non-Markdown file gets independent fresh-context review: DSH launches `subagent` reviewer(s), never `subagent_fork`, following `.agents/skills/review-change/SKILL.md` and tied to the exact pushed head. Sensitive changes get a second independent reviewer, launched in parallel; see [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). A Markdown-only (`*.md`) documentation PR skips that review and may be finalized directly after self-review and green required checks; DSH records `Independent review: not required — Markdown documentation only` in it. Never split code from its docs to use this exception.
4. For reviewed PRs, DSH resolves findings automatically: it verifies every finding, fixes valid blockers and should-fix findings with tests, records every disposition in the PR, reruns checks, pushes and gets a new fresh-context review of the new head. A push invalidates the old verdict. Stop for product/scope/risk decisions; after three review rounds escalate remaining blockers to the user. If a required fresh review is unavailable, do not merge.
5. With required checks green, the branch including current `main`, and — for a non-Markdown PR — the latest review of the current head clean (a Markdown-only PR records the direct-finalization exception), DSH squash-merges without a separate per-PR approval, deletes the branch, updates local `main`, verifies the merge and reports the PR, review status, checks and merge commit. The user can ask to hold any change. Roll back through a revert PR. Deployment needs its own explicit request and the production gate.

The repository is public. GitHub's active `main` ruleset has no bypass actors and requires a PR with squash-only merges and linear history, requires review-thread resolution, and blocks force pushes and deletions. It requires the real checks `api`, `web`, `image` and `browser`. Local `pre-commit` and `pre-push` hooks block commits and pushes to `main` and non-fast-forward pushes from this checkout (`core.hooksPath=.githooks`). Never bypass hooks or the ruleset. Full detail, including review rounds and security settings, is in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

**Done when:** every item in §3.2 is checked and the slice is merged into `main`. Do not provision production merely to discover local build problems.

## 4. Prepare production — completed 2026-12-21

**Completed 2026-12-21.** The dedicated Google Cloud project `skill-trail-prod` is active under the new production account, with billing linked, the required APIs enabled, a project-scoped 10 NOK budget alert, Artifact Registry repository `skill-trail`, and runtime service account `skill-trail-run` with no user-managed key. The Neon project `Skill Trail` is on the Free plan in `aws-eu-central-1` and has the database `skill_trail`. Secret Manager holds `skill-trail-database-url` with user-managed replication only in `europe-north1`; the runtime service account is its only secret-level accessor. No application image, Cloud Run service, domain mapping, DNS record, migration or real child data was created. §5 had not started at that checkpoint.

The rest of this section records the procedure used. Keep the user present for sign-in prompts. Before every create, check whether the resource already exists; if it does, stop and inspect rather than repeating the step. Never reuse the spike's Google account, project, billing identity, credentials or US resources.

Use one PowerShell window for §§4–6. Set these values at its start; fill `<...>` locally and never commit them. Keep Cloud Run in `europe-north1` and Neon in `aws-eu-central-1`. If either region is unavailable or the free-tier fit is not acceptable, stop before storing real child data and decide explicitly. A Neon project's region is fixed at creation.

```powershell
$gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
$env:Path = "$(Split-Path $gcloud);$env:Path"

$env:ST_GOOGLE_ACCOUNT = '<new-production-google-email>'
$env:ST_BILLING_ACCOUNT = '<new-production-billing-account-id>'
$env:ST_GITHUB_REPO     = 'divanchyshyn/skill-trail'
$env:ST_DOMAIN          = 'skilltrail.divanchyshyn.com'
$env:ST_GCP_PROJECT     = 'skill-trail-prod'   # must be globally unique; change if create fails
$env:ST_GCP_REGION      = 'europe-north1'
$env:ST_NEON_REGION     = 'aws-eu-central-1'
$env:ST_SERVICE         = 'skill-trail'
$env:ST_ARTIFACT_REPO   = 'skill-trail'
$env:ST_RUNTIME_SA      = 'skill-trail-run'
```

### 4.1 Sign in to the production Google account and check it

1. Run:

```powershell
& $gcloud auth login
& $gcloud auth list --filter=status:ACTIVE --format='value(account)'
& $gcloud billing accounts list --filter=open=true --format='table(name,displayName,open)'
```

2. In the browser choose the **new production Google account**. Copy its email and an open billing-account ID from the output into `ST_GOOGLE_ACCOUNT` and `ST_BILLING_ACCOUNT` above. Do not use the old spike sign-in.
3. Run this guard before every following command:

```powershell
$active = (& $gcloud auth list --filter=status:ACTIVE --format='value(account)' | Select-Object -First 1).Trim()
if ($active -ne $env:ST_GOOGLE_ACCOUNT) { throw "Wrong Google account active: $active" }
if (-not $env:ST_BILLING_ACCOUNT -or $env:ST_BILLING_ACCOUNT -match '<') { throw 'Set ST_BILLING_ACCOUNT' }
Write-Output "Production account: $active"
```

4. Continue only if it prints `Production account: <new account>`. Otherwise stop. The Cloudflare and Neon accounts may stay the same.

### 4.2 Create the project, enable APIs and add a budget alert

Run:

```powershell
& $gcloud projects create $env:ST_GCP_PROJECT --name='Skill Trail'
& $gcloud billing projects link $env:ST_GCP_PROJECT --billing-account=$env:ST_BILLING_ACCOUNT
& $gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com siteverification.googleapis.com billingbudgets.googleapis.com --project=$env:ST_GCP_PROJECT
```

Create the budget alert. Confirm the billing account's currency in the console; `10` means 10 units of that currency. Alerts are tripwires, not hard spending caps.

```powershell
& $gcloud billing budgets create `
  --billing-account=$env:ST_BILLING_ACCOUNT `
  --billing-project=$env:ST_GCP_PROJECT `
  --display-name='Skill Trail production guard' `
  --budget-amount=10 `
  --filter-projects="projects/$env:ST_GCP_PROJECT" `
  --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0
```

**Check:** `gcloud projects describe $env:ST_GCP_PROJECT --format='value(projectId,lifecycleState)'` shows `ACTIVE`; the budget appears under Billing → Budgets & alerts; the active-account guard still passes. Stop if any check fails.

### 4.3 Artifact Registry and the least-privilege runtime identity

Run:

```powershell
& $gcloud artifacts repositories create $env:ST_ARTIFACT_REPO `
  --repository-format=docker --location=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT --description='Skill Trail images'
& $gcloud iam service-accounts create $env:ST_RUNTIME_SA `
  --display-name='Skill Trail runtime' --project=$env:ST_GCP_PROJECT
$runtimeSa = "$env:ST_RUNTIME_SA@$env:ST_GCP_PROJECT.iam.gserviceaccount.com"
```

**Check:** both resources exist. Do not create a service-account JSON key; the runtime account receives only the database-secret access added in §4.4.

### 4.4 Create the Neon production project and store its URL as a secret

Run these in order. The Neon login opens a browser; never print the connection string. Confirm that `neon projects create --help` lists `--no-secrets` before creating the project; that option keeps the new credential out of the output.

```powershell
npx.cmd -y neon@latest login
$neonRaw = npx.cmd -y neon@latest projects create --name 'Skill Trail' `
  --region-id $env:ST_NEON_REGION --database skill_trail --no-secrets --output json
$neon = $neonRaw | ConvertFrom-Json
if (-not $neon.id) { throw 'No Neon project ID returned' }
$env:ST_NEON_PROJECT_ID = $neon.id
Write-Output "Neon project: $env:ST_NEON_PROJECT_ID"
```

**The database URL is handled only by the human operator in their own terminal.** Do not ask an agent to run the block below or share its output. If another shell created the project, set `$env:ST_NEON_PROJECT_ID` to the printed project ID first; it is not a secret. The block retrieves the URL without displaying it, writes a BOM-less file with no trailing newline (a newline would corrupt `DATABASE_URL`), uploads that file, and always removes it.

```powershell
$secretFile = Join-Path $env:TEMP ("skill-trail-db-url-" + [guid]::NewGuid().ToString('N') + '.txt')
try {
  $dbUrl = (npx.cmd -y neon@latest connection-string main --project-id $env:ST_NEON_PROJECT_ID `
    --database-name skill_trail --ssl require 2>$null |
    Where-Object { $_ -match '^postgres(ql)?://' } | Select-Object -Last 1).Trim()
  if (-not $dbUrl -or $dbUrl -match '\s') { throw 'No usable Neon connection string returned' }
  [IO.File]::WriteAllText($secretFile, $dbUrl, [Text.UTF8Encoding]::new($false))
  & $gcloud secrets create skill-trail-database-url --data-file=$secretFile `
    --replication-policy=user-managed --locations=$env:ST_GCP_REGION `
    --project=$env:ST_GCP_PROJECT
  if ($LASTEXITCODE -ne 0) { throw 'Secret creation failed' }
}
finally {
  if (Test-Path -LiteralPath $secretFile) { Remove-Item -LiteralPath $secretFile -Force }
  Remove-Variable dbUrl -ErrorAction SilentlyContinue
}
```

After the secret exists, grant access with the following. It uses metadata only and does not retrieve the secret payload:

```powershell
& $gcloud secrets add-iam-policy-binding skill-trail-database-url `
  --member="serviceAccount:$runtimeSa" --role='roles/secretmanager.secretAccessor' `
  --project=$env:ST_GCP_PROJECT --quiet
```

**Check:** the Neon project is in `aws-eu-central-1` (Frankfurt), `skill-trail-database-url` exists with user-managed replication in `europe-north1`, and the runtime service account has `secretAccessor` on it. The database URL must have been removed from the shell and temporary file and be stored in Secret Manager for the runtime account. Do not use `gcloud secrets versions access` to verify it. Do not load real child data yet: the family access gate and privacy rules in [`docs/PRODUCT.md`](docs/PRODUCT.md) must exist first.

**If you must retry after the secret exists:** the human operator adds a new version with `gcloud secrets versions add skill-trail-database-url --data-file=...`; do not create the secret again. If a database URL was displayed in a terminal or chat, rotate the Neon credential and add the new secret version.

**Done when:** the project is `ACTIVE` under the new account, the APIs are enabled, the budget alert is visible, the Artifact Registry repository and runtime service account exist with no JSON key, the Neon project is in Frankfurt, the database URL is stored in Secret Manager with access for the runtime account and replication confined to Europe, and no real child data has been loaded.

## 5. Deploy the app manually — completed 2026-12-21

**Completed 2026-12-21.** The migration gate passed before the first deploy, and the service is live at its temporary `run.app` URL with the database up. The deployed commit, image, migration execution, revision, limits and checks are in [docs/OPERATIONS.md](docs/OPERATIONS.md). No custom domain, DNS record, account or real child data existed at that checkpoint; §6 had not started.

The rest of this section records the procedure used.

**Do this only after §3 and §4 are complete**, and only after the user explicitly requests the deployment and confirms the active production Google account and project. The commands use the non-secret values from §4. A new shell can set them without re-entering account or billing details:

```powershell
$gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
$env:Path = "$(Split-Path $gcloud);$env:Path"
$env:ST_GCP_PROJECT = 'skill-trail-prod'
$env:ST_GCP_REGION = 'europe-north1'
$env:ST_SERVICE = 'skill-trail'
$env:ST_ARTIFACT_REPO = 'skill-trail'
$env:ST_DOMAIN = 'skilltrail.divanchyshyn.com'
$runtimeSa = 'skill-trail-run@skill-trail-prod.iam.gserviceaccount.com'
$migrationJob = "$env:ST_SERVICE-migrate"
```

Before creating or updating any resource, show the active gcloud account and `$env:ST_GCP_PROJECT` and wait for the user to confirm they are the intended production values. If sign-in is needed, the user does it in their own browser; never ask for a password or authorization code. The commands assume the merged app has a root `Dockerfile` with a `runtime` target and `/api/health`; if its real Dockerfile, migration command, health route or environment-variable names differ, update this section and the app docs before continuing. The limits below are the ones validated in the spike.

1. Build and push the image from the repository root:

   ```powershell
   $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
   $image = "$env:ST_GCP_REGION-docker.pkg.dev/$env:ST_GCP_PROJECT/$env:ST_ARTIFACT_REPO/app:$stamp"
   & $gcloud auth configure-docker "$env:ST_GCP_REGION-docker.pkg.dev" --quiet
   docker build --target runtime -t $image .
   docker push $image
   Write-Output $image
   ```

2. Pass the migration gate before the first deploy. The app's schema command is `skill-trail migrate`, documented in [README.md](README.md); the server does not migrate on startup. Run that existing command in the runtime image as a Cloud Run Job, not from this PC and not inside the web service. The job has no URL and no idle instance; it is reused for later releases:

   ```powershell
   & $gcloud run jobs deploy $migrationJob `
     --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
     --image=$image --command=/usr/local/bin/skill-trail --args=migrate `
     --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=300s `
     --cpu=1 --memory=512Mi --service-account=$runtimeSa `
     --set-secrets='DATABASE_URL=skill-trail-database-url:latest' --quiet
   & $gcloud run jobs execute $migrationJob `
     --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --wait
   ```

   The job uses the same runtime service account, which already has access to the database secret. The secret is available as `DATABASE_URL` only inside the job. Do not retrieve it, put its value in a shell variable or file, or add a new identity, public access, a schedule or a VPC connector.

   Cloud Run Jobs retry failed tasks by default; `--max-retries=0` turns that off. SQLx's migrator records applied migrations and takes its own lock, so a deliberate rerun after understanding a failure is safe. If the execution fails, stop and read its status and logs before changing anything or rerunning. Do not edit an applied migration, retry automatically or deploy the service. Migrations and backups are a release gate.

   Confirm that the latest execution succeeded with one succeeded task and no failed task, then read the job logs and require `Migrations applied.`:

   ```powershell
   $execution = (& $gcloud run jobs executions list --job=$migrationJob `
     --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT `
     --limit=1 --format='value(metadata.name)' | Select-Object -First 1).Trim()
   & $gcloud run jobs executions describe $execution `
     --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT `
     --format='value(status.succeededCount,status.failedCount)'
   & $gcloud run jobs logs read $migrationJob `
     --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --limit=20
   ```

   The migration can run before the service exists. `accounts init` also applies migrations, but it prompts for account credentials and creates accounts; it is not this gate and is not run during §5.

3. Deploy:

   ```powershell
   & $gcloud run deploy $env:ST_SERVICE `
     --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --platform=managed `
     --image=$image --allow-unauthenticated --port=8080 `
     --cpu=1 --memory=512Mi --concurrency=20 --min-instances=0 --max-instances=1 --timeout=60 `
     --service-account=$runtimeSa `
     --set-secrets='DATABASE_URL=skill-trail-database-url:latest' `
     --set-env-vars="PUBLIC_ORIGIN=https://$env:ST_DOMAIN,RUST_LOG=info" --quiet

   $serviceUrl = (& $gcloud run services describe $env:ST_SERVICE --region=$env:ST_GCP_REGION `
     --project=$env:ST_GCP_PROJECT --format='value(status.url)' | Select-Object -Last 1).Trim()
   Write-Output $serviceUrl
   & curl.exe -sS -I "$serviceUrl/"
   & curl.exe -sS "$serviceUrl/api/health"
   ```

4. Check the result before exposing the domain. Run the log check:

   ```powershell
   & $gcloud run services logs read $env:ST_SERVICE --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --limit=50
   ```

   Then confirm:
   - `$serviceUrl` is printed and the request to it loads.
   - The health response reports that the database is up.
   - Logs show no errors.
   - `gcloud run services describe` shows 1 vCPU / 512 MiB / concurrency 20 / max 1, with the minimum left at 0.

   `PUBLIC_ORIGIN` is the not-yet-attached custom domain, so signed-in requests through the temporary `run.app` host will fail their origin check until §6. Do not change it to the `run.app` URL, and do not create accounts to test this step.

   If the deploy fails or a check fails, read the logs above, stop and report the error before trying an alternative. If the health route or env names differ, fix the deployment command and this section before continuing. Do not set a minimum instance or add keep-warm traffic. Do not expose the domain or load real child data until the checks pass.

5. Record the deployed revision and timestamp for rollback (find the revision with the command in §7). Continue to §6 only when step 4 passes. The public web service must never accept real child data before the family access gate is implemented and tested.

**Done when:** the service runs in `europe-north1`, `run.app` loads, health reports the database is up, logs show no errors, the deployed limits match, the revision is recorded, and no real child data is loaded.

## 6. Attach `skilltrail.divanchyshyn.com` — completed 2026-12-21

**Completed 2026-12-21.** Domain ownership is verified under the production account, the Cloud Run domain mapping reports `Ready=True` and `CertificateProvisioned=True`, and <https://skilltrail.divanchyshyn.com/> loads over valid HTTPS in a fresh browser with the database up. All four A and four AAAA records are DNS-only, the verification TXT remains, and the release revision and settings are unchanged. The deployment record and the authorized override used for a pre-existing mapping are in [docs/OPERATIONS.md](docs/OPERATIONS.md). There are no family accounts or real child data.

The rest of this section records the procedure used.

**Do this only after §5 passes.** Use the production Google account and the same PowerShell window. Verify domain ownership again under that account; do not reuse the spike account's Search Console property or verification. Do not edit the existing `play2learn`, portfolio or other DNS records.

1. Start verification while signed in as the production account:

   ```powershell
   & $gcloud domains verify $env:ST_DOMAIN --project=$env:ST_GCP_PROJECT
   ```

   In the browser, check the Google account is the new production account. Choose **Any DNS provider** (not the Cloudflare.com automatic option — it previously wrote the TXT at the zone root and failed for the subdomain). Copy the TXT value shown for `skilltrail.divanchyshyn.com`.

2. In Cloudflare → `divanchyshyn.com` → **DNS → Records → Add record**:
   - Type `TXT`; Name `skilltrail`; Content = the token from Search Console; TTL Auto; DNS only.
   - Save, return to Search Console and click **Verify**. Expect **Ownership verified**.
   - **Keep this TXT record** for the life of the production property. Remove only if you deliberately remove the property.
   - Do not edit the existing `play2learn`, portfolio or other DNS records.

3. Create the Cloud Run mapping and read the records Google requires:

   ```powershell
   & $gcloud beta run domain-mappings create --service=$env:ST_SERVICE `
     --domain=$env:ST_DOMAIN --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT
   & $gcloud beta run domain-mappings describe --domain=$env:ST_DOMAIN `
     --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --format=json
   ```

   If `beta` is missing, use the install workaround in §9. The description's `status.resourceRecords` lists addresses. In the spike there were four A and four AAAA records.

4. In Cloudflare add **each returned address** as its own record: Name `skilltrail`, Type `A` or `AAAA`, Content = the listed address, Proxy status **DNS only** (grey cloud), TTL Auto. Wait for Google to provision the certificate:

   ```powershell
   $m = (& $gcloud beta run domain-mappings describe --domain=$env:ST_DOMAIN `
     --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --format=json) | ConvertFrom-Json
   $m.status.conditions | Select-Object type,status,reason,message
   ```

   Do not keep changing the DNS records while it is pending; rerun the describe command every couple of minutes. Continue only when `Ready` and `CertificateProvisioned` both show `True` (it took several minutes in the spike).

5. Verify HTTPS in a fresh browser window and with the API:

   ```powershell
   & curl.exe -sS -I "https://$env:ST_DOMAIN/"
   & curl.exe -sS "https://$env:ST_DOMAIN/api/health"
   ```

   The page must load over valid HTTPS and health must confirm the production database is up. If your browser or terminal has a stale DNS result, wait for the TTL or use `curl.exe --resolve` to test a known address. Do not change to proxied mode to "fix" a pending certificate.

6. **Leave every mapping record DNS-only for the first launch.** Never switch to Proxied while the certificate is pending. Proxied mode is optional and not part of this launch procedure: certificate renewal behind it has not been tested, and Cloudflare's “Always use HTTPS” setting can interfere with validation. If you consider proxying later, make it a separate deliberate change with a test.

7. After the smoke test, write a dated deployment record in the repository (start `docs/OPERATIONS.md` with the first real deployment). Record the project ID, budget alert, resource limits, deployed commit and revision, deploy timestamp, certificate state, domain mode and any deviation from this runbook. Do not record the Google account address or billing ID. Check billing and usage. There is no automated backup yet: take a Neon manual snapshot before risky schema changes and never edit an applied migration.

**Done when:** `Ready` and `CertificateProvisioned` are both `True`, `https://skilltrail.divanchyshyn.com/` loads in a fresh browser with a valid certificate, `/api/health` reports the database is up, the verification TXT record remains, the deployment record is written, and every mapping record is DNS-only. Then complete the Production readiness checklist in §9.

## 7. Routine changes, rollback and cleanup

Commands in this section use `$gcloud`, `$env:ST_*`, `$runtimeSa` and `$serviceUrl` from §§4–5. If the original PowerShell window was closed, re-run the setup block at the start of §4 and the `$runtimeSa` assignment in §4.3 before running them. Never save those values in Git.

### Change loop

1. Start a fresh DSH session and describe one bounded outcome, acceptance criteria and non-goals (use the prompts in §8). DSH follows [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) and §3.4: branch, PR, fresh-context independent review when the diff contains any non-Markdown file, automatic finding fixes and re-review, then squash merge when the gates are clean. A Markdown-only documentation PR skips reviewer dispatch and is finalized directly after required checks. You may review the PR; say so if you want it held.
2. Keep `main` deployable by the §5 procedure. CI is in place and the active `main` ruleset requires `api`, `web`, `image` and `browser`; keep these names and the exact recorded commands in step with the real jobs.
3. To release a merged change, explicitly request deployment and work through §5. Record the deployed commit and revision. Merging never deploys automatically.
4. Revert a bad change through a revert PR; never push directly to `main` or force-push. Keep migrations backward-compatible with the previous running revision; restore a bad migration from a Neon snapshot, branch or manual dump, never by editing applied migration history.

### Roll back a Cloud Run deploy

1. With the §4 variables set, list the revisions and copy the last known-good revision name:

```powershell
& $gcloud run revisions list --service=$env:ST_SERVICE --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT
```

2. Set `$previousRevision` to that name, send 100% of traffic to it and read the service URL:

```powershell
$previousRevision = '<PREVIOUS_REVISION>'
& $gcloud run services update-traffic $env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --to-revisions="${previousRevision}=100"
$serviceUrl = (& $gcloud run services describe $env:ST_SERVICE --region=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT --format='value(status.url)' | Select-Object -Last 1).Trim()
Write-Output $serviceUrl
```

3. Check `$serviceUrl/` and `$serviceUrl/api/health`, record which revision is now serving traffic, and confirm the logs show no errors. If the check fails, stop and inspect before trying another revision.

### Run account operations in production

The deployed service has no account-creation or password-reset HTTP route. Use the existing CLI in a one-off Cloud Run Job instead. Cloud Run Jobs have no interactive terminal, so the credentials go into a short-lived, randomly named Secret Manager secret and are mounted read-only as a file. The job redirects that file to the CLI's existing standard-input mode. The password is never a command argument, an environment variable, a log line or a repository file.

This procedure uses the image already serving production. Do not build or deploy another image for an account operation, and do not change the service or the migration job. The image has already passed the migration gate. `accounts init` also invokes the migration runner; it is safe here only because this procedure pins the already-migrated live image. A newer image is not a way to apply schema changes.

The human operator enters the child label and passwords in their own terminal and signs in through the normal website. DSH may perform the non-secret resource work below, but must not receive or read the credential file, secret payload, passwords or a copy of the sign-in request.

The display name stored in the child profile is real child data. Until export and deletion safeguards exist, use a non-identifying bootstrap label such as `Leser` (Norwegian for “reader”), not the child's real name. The rest of this procedure calls it the child label. Do not enter a real name, history or other child data.

The input is UTF-8 without a byte-order mark. For initial setup it has exactly three LF-terminated lines: the child label, the adult password and the child password. The label is trimmed by the application; passwords are used exactly as entered and must not be trimmed. Values must be single-line. The application retains its existing 8–256 character password rule. `accounts reset-password ROLE --stdin` instead takes one LF-terminated line containing the new password; `adult` or `child` is the only role argument.

Start a production PowerShell session, as in §4:

```powershell
$gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
$env:Path = "$(Split-Path $gcloud);$env:Path"
$env:ST_GCP_PROJECT = 'skill-trail-prod'
$env:ST_GCP_REGION = 'europe-north1'
$env:ST_SERVICE = 'skill-trail'
$operatorSa = 'skill-trail-accounts@skill-trail-prod.iam.gserviceaccount.com'

$active = (& $gcloud auth list --filter=status:ACTIVE --format='value(account)' | Select-Object -First 1).Trim()
if (-not $active) { throw 'No active Google Cloud account.' }
Write-Output "Active Google account: $active"
Write-Output "Target: $env:ST_GCP_PROJECT / $env:ST_GCP_REGION"
```

Confirm with the user that these are the intended production account and project, and confirm the Google sign-in prompt yourself. Never print credentials in that conversation.

#### Prepare the account-operator identity

This identity is used only by these jobs. It has no key and no project-level role. It can read the database URL secret, and each short-lived credential secret is shared with it individually. Do not give the public service identity access to the credential secret.

```powershell
& $gcloud iam service-accounts describe $operatorSa `
  --project=$env:ST_GCP_PROJECT --format='value(email,disabled)'
```

Create it only if that lookup reports that it is absent; stop and inspect any other error:

```powershell
& $gcloud iam service-accounts create skill-trail-accounts `
  --display-name='Skill Trail account operator' --project=$env:ST_GCP_PROJECT
```

Allow that identity to read the existing database URL secret at the secret level:

```powershell
& $gcloud secrets add-iam-policy-binding skill-trail-database-url `
  --member="serviceAccount:$operatorSa" --role='roles/secretmanager.secretAccessor' `
  --project=$env:ST_GCP_PROJECT --quiet
```

Do not add a JSON key or another role. Do not grant project-wide Secret Manager access.

#### Pin the already-migrated image

The image must be the 100-percent traffic revision's resolved image digest, not a tag that may later move:

```powershell
& $gcloud run services describe $env:ST_SERVICE `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
  --format='table(status.latestReadyRevisionName,status.traffic[].revisionName,status.traffic[].percent)'
$revision = '<the revision shown with 100 percent traffic>'
$imageDigest = (& $gcloud run revisions describe $revision `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
  --format='value(status.imageDigest)' | Select-Object -Last 1).Trim()
if ($imageDigest -notmatch '@sha256:[0-9a-f]{64}$') { throw 'No resolved image digest.' }
Write-Output "$revision`n$imageDigest"
```

Stop unless there is one traffic revision, it is the latest ready revision, and the runbook and `docs/OPERATIONS.md` record that this image passed the migration gate. Do not substitute a locally built image or a tag.

#### Load the masked-prompt helper

Both initial setup and password reset use this helper. Define it once in the PowerShell session; it performs no cloud or database operation and prints nothing. It reads one line without echo.

```powershell
function Read-StHiddenText([string]$Prompt) {
    $secure = Read-Host -AsSecureString $Prompt
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    }
    finally { $secure.Dispose() }
}
```

#### Create the short-lived input secret

This prompts without echo and repeats the masked values. It keeps passwords exactly, adds only the required LF separators and a final LF, writes a BOM-less UTF-8 temporary file, uploads it, and removes the file in `finally`. It does not print the values. Keep this session open: `$inputSecretName` is a non-sensitive resource name used by the next step.

```powershell
$childName = $null
$childNameRepeat = $null
$adultPassword = $null
$adultRepeat = $null
$childPassword = $null
$childRepeat = $null
$payload = $null
$credentialFile = Join-Path $env:TEMP ('skill-trail-account-input-' + [guid]::NewGuid().ToString('N') + '.txt')
$inputSecretName = 'skill-trail-account-input-' + [guid]::NewGuid().ToString('N')
$inputSecretVersion = '1'
$jobName = $null
try {
    $childName = (Read-StHiddenText 'Neutral child label, not the real name (hidden): ').Trim()
    $childNameRepeat = (Read-StHiddenText 'Repeat neutral child label (hidden): ').Trim()
    $adultPassword = Read-StHiddenText 'Adult password (hidden): '
    $adultRepeat = Read-StHiddenText 'Repeat adult password (hidden): '
    $childPassword = Read-StHiddenText 'Child password (hidden): '
    $childRepeat = Read-StHiddenText 'Repeat child password (hidden): '
    if ($childName -cne $childNameRepeat) { throw 'The child labels did not match.' }
    if ($adultPassword -cne $adultRepeat) { throw 'The adult passwords did not match.' }
    if ($childPassword -cne $childRepeat) { throw 'The child passwords did not match.' }
    if ([string]::IsNullOrWhiteSpace($childName) -or $childName -match '[\r\n]') {
        throw 'The child label must be a non-empty single line.'
    }
    foreach ($value in @($adultPassword, $childPassword)) {
        if ([string]::IsNullOrEmpty($value) -or $value -match '[\r\n]') {
            throw 'Passwords must be non-empty single lines.'
        }
    }
    $payload = $childName + "`n" + $adultPassword + "`n" + $childPassword + "`n"
    [IO.File]::WriteAllText($credentialFile, $payload, [Text.UTF8Encoding]::new($false))
    & $gcloud secrets create $inputSecretName --data-file=$credentialFile `
      --replication-policy=user-managed --locations=$env:ST_GCP_REGION `
      --project=$env:ST_GCP_PROJECT --quiet
    if ($LASTEXITCODE -ne 0) { throw "Could not create the temporary secret $inputSecretName." }
    Write-Host "Temporary secret created: $inputSecretName (version 1). Destroy it after use."
}
finally {
    if (Test-Path -LiteralPath $credentialFile) { Remove-Item -LiteralPath $credentialFile -Force }
    Remove-Variable childName, childNameRepeat, adultPassword, adultRepeat, childPassword, childRepeat, payload, value -ErrorAction SilentlyContinue
}
```

If the upload fails, do not reuse that random secret name. Check whether Secret Manager created the partially reported secret and destroy/delete it if so. The values above have already been removed from the shell and file, so retrying means entering new masked input with a new secret name.

Give only the operator identity access to this one secret:

```powershell
& $gcloud secrets add-iam-policy-binding $inputSecretName `
  --member="serviceAccount:$operatorSa" --role='roles/secretmanager.secretAccessor' `
  --project=$env:ST_GCP_PROJECT --quiet
if ($LASTEXITCODE -ne 0) { throw 'Could not let the operator identity read the temporary secret.' }
```

If that binding or any later step fails before the execute command has been invoked, use the pre-execution cleanup below. Do not continue to execution with the temporary secret still present.

#### Run initial account setup once

This creates one temporary job. Its command has no credentials: it only starts `/bin/sh` with a fixed script that opens the mounted file as standard input for the existing CLI. The database URL remains a secret reference, as it is for the service and migration job. Automatic retries are disabled because a job result must be inspected, not repeated blindly.

```powershell
$jobName = 'skill-trail-account-init-' + (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$stdinScript = 'exec /usr/local/bin/skill-trail accounts init --stdin < /mnt/skill-trail/account-input'
$secretMapping = "DATABASE_URL=skill-trail-database-url:latest,/mnt/skill-trail/account-input=${inputSecretName}:${inputSecretVersion}"
& $gcloud run jobs create $jobName `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
  --image=$imageDigest --command=/bin/sh "--args=-c,$stdinScript" `
  --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=300s `
  --cpu=1 --memory=512Mi --service-account=$operatorSa `
  "--set-secrets=$secretMapping" --quiet
if ($LASTEXITCODE -ne 0) { throw 'Job creation failed; no account operation ran.' }
```

If job creation fails, or if the configuration inspection below does not pass, the execution has not been started. Use this pre-execution cleanup branch instead of the execution cleanup later, because there may be no `$execution` value. It permanently removes the input even when only a partially created job exists:

```powershell
# Pre-execution cleanup only. Do not use after invoking jobs execute.
& $gcloud secrets versions destroy $inputSecretVersion --secret=$inputSecretName `
  --project=$env:ST_GCP_PROJECT --quiet
if ($LASTEXITCODE -ne 0) { throw 'Version destruction failed. Inspect this exact version and job before continuing.' }
$versionState = (& $gcloud secrets versions describe $inputSecretVersion --secret=$inputSecretName `
  --project=$env:ST_GCP_PROJECT --format='value(state)' | Select-Object -Last 1).Trim()
if ($LASTEXITCODE -ne 0 -or $versionState -ne 'DESTROYED') { throw "Could not verify DESTROYED state (got '$versionState')." }
& $gcloud secrets delete $inputSecretName --project=$env:ST_GCP_PROJECT --quiet
if ($LASTEXITCODE -ne 0) { throw 'Secret deletion failed after its version was destroyed; finish this cleanup before continuing.' }
$remainingSecret = & $gcloud secrets list --project=$env:ST_GCP_PROJECT `
  --filter="name~$inputSecretName" --format='value(name)'
if ($LASTEXITCODE -ne 0 -or $remainingSecret) { throw 'Could not verify that the temporary secret is absent.' }
if ($jobName) {
    $remainingJob = & $gcloud run jobs list --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
      --filter="metadata.name=$jobName" --format='value(metadata.name)'
    if ($LASTEXITCODE -ne 0) { throw 'Could not check for a partially created job.' }
    if ($remainingJob) {
        & $gcloud run jobs delete $jobName `
          --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --quiet
        if ($LASTEXITCODE -ne 0) { throw 'Input is destroyed, but the partially created job still needs cleanup.' }
        $remainingJob = & $gcloud run jobs list --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
          --filter="metadata.name=$jobName" --format='value(metadata.name)'
        if ($LASTEXITCODE -ne 0 -or $remainingJob) { throw 'Could not verify that the temporary job is absent.' }
    }
}
```

If no `$jobName` was assigned, no job-create call was made. The input is still destroyed and its absence verified. Do not proceed to execute; resolve the failure and, if appropriate, start again with a new input secret and job.

Before running it, inspect the created job (this is configuration metadata, not secret payload) and require all of the following: one task and no retries; the pinned image digest and operator identity; arguments exactly `-c` and the fixed script; the database URL supplied as a secret reference; the account input mounted read-only at the stated path; and no password or child label in an argument or environment variable. Do not proceed if the configuration differs.

```powershell
& $gcloud run jobs describe $jobName `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION
```

Only after that inspection passes, start it once with waiting:

```powershell
& $gcloud run jobs execute $jobName `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --wait
```

`gcloud` may return an error when the task fails. Read the execution result and the matching log line before deciding what happened:

```powershell
$executions = @(& $gcloud run jobs executions list --job=$jobName `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
  --limit=1 --format='value(metadata.name)')
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect executions. Keep the job and secret until this is resolved.' }
$execution = $executions | Select-Object -First 1
if ($execution) {
    & $gcloud run jobs executions describe $execution `
      --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
      --format='value(status.succeededCount,status.failedCount,status.completionTime)'
    & $gcloud run jobs logs read $jobName `
      --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --limit=20
}
else { Write-Output 'No execution exists. Do not retry this job.' }
```

When an execution exists, success requires one succeeded task, no failed task, and the generic line `Created the adult and child accounts.` The CLI never prints the input values. An account operation could commit and then fail before printing; in that ambiguous case do not clear or overwrite anything. Sign-in shows the state. A new, deliberate initialization with a new job and a new input secret can also show that the accounts already exist, but only after the old job and secret are cleaned up. That is not a retry of the old job. The initializer is transactional and refuses to overwrite an existing account pair.

#### Clean up in every outcome

Do this before asking the user to sign in, and never leave the temporary secret or job behind, whether the task succeeded or failed. A successful account operation still needs cleanup. The job must not be retried.

First inspect the execution, if one exists. Never destroy the version while it can still be read:

```powershell
if ($execution) {
    & $gcloud run jobs executions describe $execution `
      --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
      --format='value(status.runningCount,status.succeededCount,status.failedCount,status.cancelledCount,status.completionTime)'
}
```

If that shows it is still running, cancel it and observe it until no task is running and it has a completion time. If no execution exists, skip cancellation:

```powershell
& $gcloud run jobs executions cancel $execution `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --quiet
if ($LASTEXITCODE -ne 0) { throw 'Cancellation failed. Keep the secret and resolve the execution before continuing.' }
& $gcloud run jobs executions describe $execution `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
  --format='value(status.runningCount,status.succeededCount,status.failedCount,status.cancelledCount,status.completionTime)'
```

Repeat the `describe` command until `completionTime` is present and `runningCount` is `0`. Then verify the exact names are the temporary job and secret created above. Destroy the exact input version first and check that it is `DESTROYED` before losing its readable metadata. Destroying a version immediately removes its credential bytes. `gcloud secrets delete` also destroys all versions, but checking the explicit version state first makes a failed destruction visible. Do not rely on recoverability.

```powershell
& $gcloud secrets versions destroy $inputSecretVersion --secret=$inputSecretName `
  --project=$env:ST_GCP_PROJECT --quiet
if ($LASTEXITCODE -ne 0) { throw 'Version destruction failed. Keep the job and secret and inspect this exact version before continuing.' }
$versionState = (& $gcloud secrets versions describe $inputSecretVersion --secret=$inputSecretName `
  --project=$env:ST_GCP_PROJECT --format='value(state)' | Select-Object -Last 1).Trim()
if ($LASTEXITCODE -ne 0 -or $versionState -ne 'DESTROYED') { throw "Could not verify DESTROYED state (got '$versionState')." }
& $gcloud secrets delete $inputSecretName --project=$env:ST_GCP_PROJECT --quiet
if ($LASTEXITCODE -ne 0) { throw 'Secret deletion failed after its version was destroyed. Keep resolving cleanup before continuing.' }
& $gcloud run jobs delete $jobName `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --quiet
if ($LASTEXITCODE -ne 0) { throw 'Version is destroyed but the job still exists. Resolve the job cleanup before continuing.' }
```

If any command fails, stop at that step and resolve it before continuing. A command failure does not prove that the operation failed, and it must not be ignored. Once those commands succeed, verify absence:

```powershell
$remainingJob = & $gcloud run jobs list --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
  --filter="metadata.name=$jobName" --format='value(metadata.name)'
if ($LASTEXITCODE -ne 0) { throw 'Could not verify that the job is absent.' }
$remainingSecret = & $gcloud secrets list --project=$env:ST_GCP_PROJECT `
  --filter="name~$inputSecretName" --format='value(name)'
if ($LASTEXITCODE -ne 0) { throw 'Could not verify that the secret is absent.' }
if ($remainingJob -or $remainingSecret) { throw 'Cleanup verification still found the temporary job or secret.' }
```

Both lists must be empty. The per-secret IAM binding goes away with the secret; the operator identity's access to the database secret remains for the documented reset path. The local input file was already removed by `finally`.

After cleanup, ask the user to open <https://skilltrail.divanchyshyn.com/> and sign in themselves as Grown-up and as Child. Do not request their passwords. Successful sign-in for both, the child's Norwegian default and empty progress views verify the accounts. Do not add or enter a book, reading, writing or any other real child history. Nothing after sign-in is part of this procedure.

#### Password reset

A reset is a separate operation, never a way to test initial setup. It uses a new input secret and new job, never a previous job or input secret. Use it only when the operator deliberately wants a new password for one role. The existing reset changes that role's hash and revokes that role's sessions in one transaction; it does not change the other role or any records.

For a fresh session, run **Start a production PowerShell session**, **Prepare the account-operator identity** (check it; do not create it again), **Pin the already-migrated image** and **Load the masked-prompt helper**. Do not run **Create the short-lived input secret** or any of the initial-setup job blocks. The role is read at the console and validated; it is not secret. Only the new password goes into the secret, as one LF-terminated line.

```powershell
$resetRole = (Read-Host 'Role to reset (adult or child): ').Trim().ToLowerInvariant()
if ($resetRole -notin @('adult', 'child')) { throw 'The role must be adult or child.' }

$newPassword = $null
$newPasswordRepeat = $null
$payload = $null
$credentialFile = Join-Path $env:TEMP ('skill-trail-account-input-' + [guid]::NewGuid().ToString('N') + '.txt')
$inputSecretName = 'skill-trail-account-input-' + [guid]::NewGuid().ToString('N')
$inputSecretVersion = '1'
$jobName = $null
try {
    $newPassword = Read-StHiddenText "New $resetRole password (hidden): "
    $newPasswordRepeat = Read-StHiddenText 'Repeat new password (hidden): '
    if ($newPassword -cne $newPasswordRepeat) { throw 'The new passwords did not match.' }
    if ([string]::IsNullOrEmpty($newPassword) -or $newPassword -match '[\r\n]') {
        throw 'The new password must be a non-empty single line.'
    }
    $payload = $newPassword + "`n"
    [IO.File]::WriteAllText($credentialFile, $payload, [Text.UTF8Encoding]::new($false))
    & $gcloud secrets create $inputSecretName --data-file=$credentialFile `
      --replication-policy=user-managed --locations=$env:ST_GCP_REGION `
      --project=$env:ST_GCP_PROJECT --quiet
    if ($LASTEXITCODE -ne 0) { throw "Could not create the temporary secret $inputSecretName." }
    Write-Host "Temporary secret created: $inputSecretName (version 1). Destroy it after use."
}
finally {
    if (Test-Path -LiteralPath $credentialFile) { Remove-Item -LiteralPath $credentialFile -Force }
    Remove-Variable newPassword, newPasswordRepeat, payload -ErrorAction SilentlyContinue
}
& $gcloud secrets add-iam-policy-binding $inputSecretName `
  --member="serviceAccount:$operatorSa" --role='roles/secretmanager.secretAccessor' `
  --project=$env:ST_GCP_PROJECT --quiet
if ($LASTEXITCODE -ne 0) { throw 'Could not let the operator identity read the reset secret.' }

$jobName = 'skill-trail-reset-' + (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$stdinScript = "exec /usr/local/bin/skill-trail accounts reset-password $resetRole --stdin < /mnt/skill-trail/account-input"
$secretMapping = "DATABASE_URL=skill-trail-database-url:latest,/mnt/skill-trail/account-input=${inputSecretName}:${inputSecretVersion}"
& $gcloud run jobs create $jobName `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION `
  --image=$imageDigest --command=/bin/sh "--args=-c,$stdinScript" `
  --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=300s `
  --cpu=1 --memory=512Mi --service-account=$operatorSa `
  "--set-secrets=$secretMapping" --quiet
if ($LASTEXITCODE -ne 0) { throw 'Reset job creation failed; no password changed.' }
```

If creating the reset secret returns an error, it may nevertheless have created the secret or version. Do not continue to the access binding or job creation, and do not retry with the same name. Inspect that exact `$inputSecretName`. If version 1 exists, run the pre-execution cleanup branch above while `$jobName` is still `$null`: it destroys the version, checks `DESTROYED`, deletes the secret and verifies absence. If the secret exists without a version, delete that empty secret and verify its absence. If the lookup says the secret does not exist, distinguish that from a failed lookup before concluding anything was created. Once the name is confirmed absent, re-enter the new password into a new secret with a new random name.

If the access binding or reset job creation fails before execution, use the pre-execution cleanup branch above with the current reset variables. It destroys the input version, verifies that state, removes the secret and removes any partially created job.

Inspect the job as in the initial-setup section. Its arguments must be exactly `-c` and the reset script for the role just entered. It must still have the pinned image, operator identity, database URL reference, file mount, no retries and no password or child label in arguments or environment variables. If inspection fails, use the pre-execution cleanup branch without executing. If it passes, run it once, with waiting:

```powershell
& $gcloud run jobs execute $jobName `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --wait
```

Read its status and logs exactly as in the initial-setup section. If those commands find no execution, nothing changed; do not retry this job. When an execution exists, success requires one succeeded task, no failed task and the generic line `Password updated and that account's existing sessions were signed out.` A reset may also commit and then fail before printing. Do not retry the old job or clear data in that case: clean it up, ask the user to try the new password, and only if needed begin a fresh reset with a new input secret after understanding the result. Never report success from the command exit alone.

Run the same terminal-state check and cleanup steps as above with the current `$jobName`, `$inputSecretName` and `$inputSecretVersion`. Both presence checks must be empty before continuing. Then the user signs in with the new password for that role. A previously signed-in browser for that role must no longer have access, the old password must not sign in, and the other role must still work. Do not enter child history as part of this check.

### Delete a disposable stack

**Use only for a disposable stack.** Never delete production this way without a backup and a deliberate decision. Check that each resource exists before deleting it, then remove:

- the Cloudflare DNS records created for the stack;
- the Cloud Run domain mapping, then the service;
- the Artifact Registry repository, secret and runtime service account;
- the dedicated Google Cloud project;
- the dedicated Neon project;
- the budget and Search Console property;
- temporary CLI logins and local credential/build files.

The completed spike removal is recorded in [`spikes/cloud-run-neon/RESULTS.md`](spikes/cloud-run-neon/RESULTS.md). Do not reuse the spike account or resources.

### Clean up temporary logins after a hand-off

- For each temporary Google CLI login, run `gcloud auth revoke <account> --quiet`.
- Remove the temporary Neon CLI profile with `npx.cmd -y neon@latest profile remove DEFAULT --yes`, then remove any leftover revoked credential file created by that login.
- Do not remove existing browser sessions or pre-existing CLI profiles.
- Keep `gcloud` installed if useful for the next phase; it is signed out now.

## 8. Copy-paste prompts

### Completed — attach the domain (§6)

§1–§6 are complete. The production setup prompt below was used on 2026-12-21 and is retained only as the record of that work. Do not repeat the §5 deployment or §6 domain attachment. The service has no family accounts and no real child data.

### Start a build session

```text
Read AGENTS.md, RUNBOOK.md, docs/DEVELOPMENT.md, docs/PRODUCT.md and docs/WORKING-AGREEMENT.md. Check git status and the current branch first.

Outcome: <one concrete outcome>.
Acceptance: <observable checks>.
Non-goals: <what not to touch>.
Constraints: stay within the free tier; explain any new dependency before adding it.
Code ownership: you implement; I review and may ask for explanations. Do not assign me coding exercises or wait for me to write Rust.
Git and review: after I approve the plan, follow docs/DEVELOPMENT.md end to end — branch, commit, push, PR, fresh-context subagent review when the complete diff contains any non-Markdown file, fix findings and re-review, then squash-merge after the gates. A Markdown-only docs PR skips reviewer dispatch and records that exception. Deploy only if I explicitly ask.

Inspect the relevant files and give a short plan: files, behaviour, tests, unfamiliar tools or syntax, risks. Do not edit yet.
```

### Implement an approved plan

```text
Implement the approved plan for <outcome> only.

You own the implementation; I review and am not writing Rust at this stage. Do not assign me coding exercises. Mention unfamiliar tools or syntax briefly as they come up.

Make the smallest coherent change on a short-lived branch. Run <the exact project checks>. Report the exact commands and actual results, including anything you could not verify. Follow docs/DEVELOPMENT.md end to end: commit only intended files, push and open a PR; if its complete diff contains any non-Markdown file, run the fresh-context independent review, resolve findings and re-review; if every changed file is Markdown, skip reviewer dispatch and record the docs-only exception. Then squash-merge after the gates. Report the PR, review status, checks and merge commit. Do not deploy unless I explicitly ask. If the plan is wrong, stop and explain before widening scope.
```

### Optional Rust orientation (read-only, no exercises)

```text
Read-only Rust orientation session. Do not edit files and do not give me a coding exercise.

Context: <file, command, crate or concept>. Walk me through this one real piece of the project for about 10–15 minutes. Explain what it does, how it fits the tooling and workflow, and the Rust syntax or ecosystem terms visible in it. Use a small excerpt from this repo, not a generic tutorial. Finish with two or three things I could recognise next time and anything useful to add to docs/LEARNING.md. Do not quiz me, assign code, or ask me to predict compiler output.
```

### Fresh independent review

```text
Review <PR number and full head SHA> as an independent fresh-context reviewer. Follow .agents/skills/review-change/SKILL.md. Read-only: do not edit, commit, push, merge, comment on GitHub or change the PR. Read AGENTS.md and docs/DEVELOPMENT.md first. Inspect the exact pushed head, its diff from the merge base, surrounding code, tests and docs. Return the structured verdict with severity-tagged findings, evidence and suggested fixes, tied to the reviewed head SHA. Say plainly if there are no blocking findings; never review uncommitted changes.
```

### Production setup session (human present)

```text
We are attaching the custom domain to the existing Skill Trail production service. Read RUNBOOK.md, docs/DEVELOPMENT.md, docs/WORKING-AGREEMENT.md, AGENTS.md, docs/PRODUCT.md and docs/OPERATIONS.md first.

Use the new production Google account, not the account from the spike. Before creating any resource, show me the active gcloud account and the project variable and wait for me to confirm they are the intended production values. Work through RUNBOOK.md §6 only and read the §5 record in docs/OPERATIONS.md; do not repeat §5. Check for existing resources before each create. Never print, commit or paste a database URL, token or other secret. Pause for any browser sign-in or authorization step and tell me exactly what to do. Do not create CI, paid features, a minimum instance, keep-warm traffic, or any resource outside the dedicated project. Do not create accounts or load real child data. If a command fails, stop and report the actual error before trying alternatives.
```

## 9. Troubleshooting and checks

| Symptom | Cause / fix |
|---|---|
| `cargo test` / `cargo build` fails with `os error 4551` or “Application Control policy has blocked this file” | Host Windows blocks fresh Cargo/build-script binaries. Do not add an exception. Run in the Linux `rust:1-bookworm` container (§3.3); also check whether a needed toolchain component is absent. |
| `gcloud` not recognized in a new DSH session | The session inherited PATH before install. Set `$gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'`; prepend its directory to `$env:Path`. |
| Budget list or creation says `serviceusage.services.use` is missing on a newly created project even though you are Owner | IAM changes can take a minute or two to propagate. Wait, retry the read-only budget list, then retry the intended command; do not grant a broader role pre-emptively. This happened after project creation on 2026-12-21. |
| `gcloud beta run domain-mappings create` says command group not installed | Install the beta component using the SDK's bundled Python workaround: see below. |
| `gcloud beta run domain-mappings create` rejects `--region` | You invoked the non-beta command (Cloud Run for Anthos). Use `gcloud beta run domain-mappings`. |
| Domain verification fails or says "could not find your domain" | The Cloudflare.com Domain Connect flow wrote TXT at the zone root in the spike. Choose **Any DNS provider** and add the manual TXT at `skilltrail`. Check DNS via a public resolver; wait a few minutes. |
| Domain mapping still says `CertificatePending` | Make sure every address returned in `status.resourceRecords` has its own A or AAAA record with the correct value, **DNS only**. Wait; do not flip records or enable proxy. Check `gcloud beta run domain-mappings describe`. |
| `gcloud beta run domain-mappings create` says the domain “is already in use elsewhere” | A mapping may already exist in another project or region, and the failed attempt can leave a non-ready mapping in this project. Inspect all accessible projects and regions and get the user's explicit decision before changing anything. If the old mapping is obsolete, delete only the failed mapping you created and recreate it with `--force-override`; record the conflict and decision. Never override a live mapping. |
| Browser shows HTTPS error after switching Cloudflare proxy | Proxying is outside the first-launch procedure, which requires DNS-only records. Revert every mapping record to DNS-only, wait for the certificate/records, and investigate. Consider proxying only later as a separate deliberate, tested change (§6 step 6). |
| `docker push` says `docker-credential-gcloud` not found | Add the Cloud SDK `bin` directory to `$env:Path` before `gcloud auth configure-docker` and `docker push`. |
| `gcloud` is using the wrong Google account | Stop. `gcloud auth list`, sign in as the new production account, remove/avoid the old one, update the local `ST_GOOGLE_ACCOUNT` guard; do not create/modify resources under the wrong identity. |
| SQLx logs “ignoring unrecognized connect parameter … channel_binding” | Seen in the spike with a Neon URL; harmless for that connection. Do not disable TLS. If the app later needs that parameter, handle it explicitly. |
| Custom domain fails on Windows but a Linux container URL check succeeds | Stale local/DoH DNS cache or Schannel quirk seen during the spike; wait for TTL or use `curl.exe --resolve <ip>`; verify authoritative DNS before changing infrastructure. |
| Wrong `skills…`/`skill-progress` name appears | It is a stale folder path or old note, not a selected production name. The chosen names are Skill Trail, repo `skill-trail`, domain `skilltrail.divanchyshyn.com`. |
| Ruleset is missing, the branch is reported unprotected, or the rulesets API returns HTTP 403 “Upgrade to GitHub Pro or make this repository public” | The repository is public so GitHub Free rulesets apply. If protections disappear, the repository may have been made private again, where the free plan cannot enforce them. Stop and report; do not silently fall back to local hooks or bypass them. Re-check the active ruleset (§2.2, [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)) before continuing. |

Installing the gcloud beta component from a fresh non-interactive shell (the workaround used in the spike):

```powershell
$py = & $gcloud components copy-bundled-python
$env:CLOUDSDK_PYTHON = ($py | Select-Object -Last 1).Trim()
& $gcloud components install beta --quiet
```

### Production readiness checklist

- [ ] Product definition accepted in `docs/PRODUCT.md`; the built app still matches its first-version scope and privacy rules.
- [ ] Repository visibility and the active `main` ruleset are as intended; local hooks are active; changes since the workflow setup went through a PR with green checks and a squash merge; every PR containing any non-Markdown file had fresh-context independent review with resolved findings, and Markdown-only docs PRs recorded the no-review exception.
- [ ] Production Google account active for `gcloud` (not the spike account); billing account confirmed from the new account.
- [ ] Dedicated project created, APIs enabled, small budget alert visible in the billing console.
- [ ] Artifact Registry repo and runtime service account created; no service-account JSON key exists.
- [ ] Production Neon project exists in `aws-eu-central-1` (Frankfurt); the database URL is stored in Secret Manager for the runtime account and is not in the repository.
- [ ] Real app tests pass locally; Docker image built; migrations/backup approach exists and is recorded.
- [ ] Cloud Run service in `europe-north1` (Finland): 1 vCPU, 512 MiB, concurrency 20, min 0, max 1; DB secret wired; `/api/health` (or documented health) returns DB up.
- [ ] `gcloud domains verify` completed under the **new** Google account; production TXT record stays in Cloudflare.
- [ ] Every A/AAAA address returned in `status.resourceRecords` has its own DNS-only record; mapping shows `Ready=True` and `CertificateProvisioned=True`.
- [ ] `https://skilltrail.divanchyshyn.com/` loads over valid HTTPS in a fresh browser; real app flow works.
- [ ] Family access gate exists before any real child data is stored: separate adult and child credentials, child view read-only, no public signup unless requirements explicitly changed.
- [ ] Adult export (CSV and complete JSON) and a tested soft-delete/deletion path exist before real family history is relied on.
- [ ] Billing/usage is within expectations, including the EU regions and free-tier allowances; rollback procedure and current revision recorded.
- [ ] No secret, billing ID, Google address, temp file or test resource remains in Git or the workspace.

## 10. Source material

- [Working agreement](docs/WORKING-AGREEMENT.md) — why the choices, how to use DSH, optional Rust familiarity, definition of done.
- [Development workflow](docs/DEVELOPMENT.md) — branches, PRs, independent fresh-context review for non-Markdown changes, the Markdown-only docs exception, automatic finding resolution, merge gates and CI expectations.
- [Spike results and evidence](spikes/cloud-run-neon/RESULTS.md) — measured timings, what was and was not proven, pitfalls, cleanup record.
- [Spike source and README](spikes/cloud-run-neon/README.md) — minimal Rust code and Windows Docker test command.
- Provider checks for the EU region choices (2026-12-21): [Cloud Run locations](https://docs.cloud.google.com/run/docs/locations), [Cloud Run pricing](https://cloud.google.com/run/pricing), [Neon regions](https://neon.com/docs/introduction/regions), [Neon plans](https://neon.com/docs/introduction/plans).
- Spike date: 2026-12-20. DSH version checked: 0.3.0-rc.4. Google Cloud SDK used in the spike: 596.0.1.
