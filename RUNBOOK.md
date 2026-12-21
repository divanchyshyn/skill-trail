# Skill Trail — operator runbook

> **Version 4.4 · 2026-12-21.** This file is the procedure to follow. The reasoning, DSH working habits and optional Rust-familiarity approach are in [`docs/WORKING-AGREEMENT.md`](docs/WORKING-AGREEMENT.md). The binding delivery workflow is in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). The already-completed hosting spike and its raw evidence are in [`spikes/cloud-run-neon/RESULTS.md`](spikes/cloud-run-neon/RESULTS.md).
>
> **Production Google account:** production must use a **different Google account** from the disposable spike. The spike's resources are gone, its CLI login was revoked, and nothing from its account, project, billing account or credentials should be reused. Enter the new account and billing ID only in your local terminal — never in this file or Git.
>
> **Code ownership:** DSH writes essentially all application code (working assumption: 99%+). You own product decisions, constraints, review and verification. Rust familiarity is a supporting goal — **you do not plan to write code at least in the beginning**. Expect brief explanations of tools, ecosystem and syntax as they appear, not coding assignments.
>
> **Git and GitHub:** every change after the workflow setup commit goes through a short-lived feature branch, pull request, independent fresh-context subagent review and automatic finding resolution. DSH handles the mechanics and squash-merges once required checks and the latest review are clean; you are notified and can ask to hold a change. You still decide product/scope changes and deployment. The repository is public, and a GitHub ruleset plus local hooks protect `main`. Never force-push; see §3.4 and [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).
>
> **Where we are:** the public GitHub repository `divanchyshyn/skill-trail` is cloned at `D:\Repositories\skill-trail`. The bootstrap documentation and agent-first delivery workflow are committed and pushed to `main`; §2 is complete, with the `main` ruleset and local hooks in place. The hosting spike is done and cleaned up. `docs/PRODUCT.md` is written and accepted as the first-version product definition. No app code, production Google Cloud project, production Neon project or production DNS record exists yet. **The next action is §3, in a fresh DSH session opened in this repository.** Work through §§3–7 in order; each section has a finish check.

This runbook is written for Windows PowerShell and assumes the working folder is the current checkout, `D:\Repositories\skill-trail`.

## 0. Before a DSH session

- Start a **new** session for a new bounded task. Do not continue the long setup chat.
- The next action is §3; use the build-session prompt in §8. The completed bootstrap prompt is retained in §2 as a record.
- The repository is durable memory; chat is not. Once the repo exists, DSH loads `AGENTS.md` automatically. Read it, `docs/DEVELOPMENT.md`, `docs/PRODUCT.md` and this runbook at the start of build work.
- Tools that need a human input (Google sign-in, Neon login, a browser authorization step) belong to you. Never paste passwords, tokens, connection strings or authorization codes into chat. If a credential is printed by accident, rotate it.
- DSH handles routine Git and GitHub mechanics end to end — branch, commit, push, PR, fresh-context review, finding fixes and gated squash merge (§3.4). You are notified; you still decide product/scope/risk and deployment.
- Check the current state before a step that creates or deletes something. Do not rerun a partly completed step blindly.
- On this PC, **never add a Windows Application Control exception for Cargo**. Run Rust checks/builds in Linux Docker as described in §3 and the spike README. The local `cargo`/`rustc` executables work for formatting; fresh build scripts are blocked.

## 1. Product definition — completed

**Completed 2026-12-21.** The product interview is recorded in [`docs/PRODUCT.md`](docs/PRODUCT.md). That file is the product agreement; the open points in its §6 remain open. Do not repeat this stage. The prompt below is retained only as the record of how the definition was produced.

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

**Main is now protected.** On 2026-12-21 the repository was made public, which makes GitHub Free repository rulesets available. DSH configured and verified the active `main` ruleset: a pull request is required with squash-only merges and linear history, review threads must be resolved, force pushes and deletion are blocked, and there are no bypass actors. Local hooks are a second, local-only backstop. The workflow setup commit was the final direct change to `main`; the full contract is [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) and §3.4. Required CI check names will be added to the ruleset only when the first real CI jobs exist. Secret scanning, push protection, Dependabot alerts and security updates are enabled; non-provider patterns and validity checks remained disabled on the current plan.

**Done when:** `origin/main` contains the bootstrap files, local `main` tracks it, the working tree is clean, and `main` protection is active and verified. Met on 2026-12-21. No app code or cloud resource exists yet.

## 3. Build locally before production

### 3.1 Intended layout

```text
.agents/skills/       deliver-change and review-change project skills
.githooks/            local main-branch guards (core.hooksPath=.githooks)
.github/              PR template; CI added with the code
api/                  Rust service: Cargo.toml, src/, migrations/, tests/, Dockerfile
web/                  React + TypeScript + Vite frontend; production build served by the Rust service
docs/                 PRODUCT.md, DEVELOPMENT.md, LEARNING.md, WORKING-AGREEMENT.md and later docs
spikes/cloud-run-neon historical validation source and RESULTS.md — not the app skeleton
RUNBOOK.md            this manual
AGENTS.md             repo rules DSH loads automatically (created in §2)
```

Use one Rust service for both the frontend and `/api/*`. Do not add a Worker proxy or a separate frontend host by default. The first vertical slice should be the smallest end-to-end behaviour accepted in `docs/PRODUCT.md`; not a framework tour.

### 3.2 Code ownership and Rust familiarity

- **DSH owns implementation.** At this stage you do not intend to write code; expect the agent to implement essentially everything (99%+) from your requirements and decisions.
- **You own direction and verification.** Choose the outcome, set constraints, review behaviour and diffs, ask questions and decide what to learn next. “Review” does not mean you must rewrite or reproduce the code.
- **Familiarity, not a coding course.** When a new tool, crate, command or syntax appears, ask for a short in-context explanation: what it is, why it is here, one relevant example. The agent should do this naturally during build sessions without turning the task into a lesson.
- **No assignments by default.** No human-written Rust slice, exercises, quizzes or "write the first attempt" steps unless you explicitly ask for hands-on mode later. Never withhold working implementation to test you.
- **Optional closer look.** Ask for a read-only *orientation session* using the prompt in §8. It can walk through one real file, command or crate at a relaxed pace. `docs/LEARNING.md` is for useful notes, not a graded log.

### 3.3 Local gates

When the scaffold exists, record the real commands in `README.md` and `AGENTS.md`, add a CI workflow running those gates, and use them consistently. Until then, the expected gates are:

- Rust: formatting, tests, Clippy with warnings denied, and a release/Docker build.
- Frontend: typecheck, lint, tests and production build.
- At least one real database test against a **local** Postgres container; production credentials never enter local dev.
- One documented startup path in README (frontend dev server + API + local database).

On Windows, run Cargo commands inside a Linux container so Application Control stays on. Example for the spike; adapt the mount path for the app's `api/` folder:

```powershell
docker run --rm -v "<absolute-path-to-api>:/work" -w /work `
  -e CARGO_TARGET_DIR=/cargo-target -v skill-trail-cargo-target:/cargo-target `
  rust:1-bookworm sh -c "cargo test --locked"
```

The base `rust:1-bookworm` image did not contain `rustfmt` or Clippy in the spike. Add the needed toolchain components inside your dev command/image or use a project dev container; record whichever works. Do not weaken host security to make Cargo run.

### 3.4 Working on a change after bootstrap

[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) is the binding delivery contract; [`AGENTS.md`](AGENTS.md) is the short agent entry point and `.agents/skills/deliver-change/SKILL.md` is the operational checklist. The normal flow is:

1. DSH checks the working tree, branch and hooks, updates `main` by fast-forward, creates a short-lived branch and implements the smallest coherent change. For architecture, auth, data shape or multi-file work, DSH gives a short plan before editing and waits for approval. DSH owns Git mechanics; the user does not type Git commands.
2. DSH runs the relevant checks, self-reviews the diff, stages only intended files, commits, pushes and opens a PR using `.github/PULL_REQUEST_TEMPLATE.md` with the outcome, acceptance criteria, changes, exact verification results, gaps and risks.
3. Every PR gets independent fresh-context review: DSH launches `subagent` reviewer(s), never `subagent_fork`, following `.agents/skills/review-change/SKILL.md` and tied to the exact pushed head. Sensitive changes get a second independent reviewer, launched in parallel; see [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).
4. DSH resolves findings automatically: it verifies every finding, fixes valid blockers and should-fix findings with tests, records every disposition in the PR, reruns checks, pushes and gets a new fresh-context review of the new head. A push invalidates the old verdict. Stop for product/scope/risk decisions; after three review rounds escalate remaining blockers to the user. If fresh review is unavailable, do not merge.
5. With required checks green and the latest review of the current head clean, and with the branch including current `main`, DSH squash-merges without a separate per-PR approval, deletes the branch, updates local `main`, verifies the merge and reports the PR, review, checks and merge commit. The user can ask to hold any change. Roll back through a revert PR. Deployment needs its own explicit request and the production gate.

The repository is public. GitHub's active `main` ruleset has no bypass actors and requires a PR with squash-only merges and linear history, requires review-thread resolution, and blocks force pushes and deletions. Required CI checks will be added to the ruleset when the first real jobs exist. Local `pre-commit` and `pre-push` hooks block commits and pushes to `main` and non-fast-forward pushes from this checkout (`core.hooksPath=.githooks`). Never bypass hooks or the ruleset. Full detail, including review rounds and security settings, is in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

**Done when:** one local slice works end-to-end, its tests pass, and you can start it from the README. Do not provision production merely to discover local build problems.

## 4. Prepare production (new Google account)

**Status:** these production steps are adapted from the validated spike but have **not yet been run under the production Google account or against the real app**. Run them with the user present; pause for sign-in prompts. If a resource already exists, stop and inspect instead of repeating the command.

**European hosting:** real child data must stay in Europe. The region values below were checked against the providers' documentation on 2026-12-21: Cloud Run `europe-north1` (Finland) is a Tier 1 region and supports domain mappings; Neon lists `aws-eu-central-1` (Frankfurt) among its current AWS regions. The disposable spike used US regions; do not copy those values. These choices have not yet been exercised against the production accounts. Confirm the created regions and actual free-tier usage in Billing before storing real child data. A Neon project's region is fixed at creation; if a production Neon project already exists in another region, stop and inspect rather than reusing or recreating it blindly.

Use one PowerShell window and set the variables at its start. Values in `<angle brackets>` are filled in locally and never committed. The default names are proposals; keep them consistent if you change one.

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

```powershell
& $gcloud auth login
& $gcloud auth list --filter=status:ACTIVE --format='value(account)'
& $gcloud billing accounts list --filter=open=true --format='table(name,displayName,open)'
```

Choose the **new production Google account** in the browser. Copy its email and an open billing-account ID from the output into `ST_GOOGLE_ACCOUNT` and `ST_BILLING_ACCOUNT`, then guard every following command against the wrong account:

```powershell
$active = (& $gcloud auth list --filter=status:ACTIVE --format='value(account)' | Select-Object -First 1).Trim()
if ($active -ne $env:ST_GOOGLE_ACCOUNT) { throw "Wrong Google account active: $active" }
if (-not $env:ST_BILLING_ACCOUNT -or $env:ST_BILLING_ACCOUNT -match '<') { throw 'Set ST_BILLING_ACCOUNT' }
Write-Output "Production account: $active"
```

If GCP still has a sign-in from the spike, remove it or make the new account active; do not proceed with the old one. The old account's project is deleted; do not restore it. The Cloudflare and Neon accounts stay the same unless you deliberately choose otherwise; the Google account change affects the Google Cloud project, billing and Search Console verification.

### 4.2 Create the project, enable APIs and add a budget alert

```powershell
& $gcloud projects create $env:ST_GCP_PROJECT --name='Skill Trail'
& $gcloud billing projects link $env:ST_GCP_PROJECT --billing-account=$env:ST_BILLING_ACCOUNT
& $gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com siteverification.googleapis.com billingbudgets.googleapis.com --project=$env:ST_GCP_PROJECT
```

Create a small budget alert in the billing account's currency. `10` below means 10 units of that currency (the spike account's currency was NOK); confirm the currency in the billing console. Alerts are tripwires, not hard spending caps.

```powershell
& $gcloud billing budgets create `
  --billing-account=$env:ST_BILLING_ACCOUNT `
  --billing-project=$env:ST_GCP_PROJECT `
  --display-name='Skill Trail production guard' `
  --budget-amount=10 `
  --filter-projects="projects/$env:ST_GCP_PROJECT" `
  --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0
```

**Check:** `gcloud projects describe $env:ST_GCP_PROJECT --format='value(projectId,lifecycleState)'` shows `ACTIVE`; the budget appears under Billing → Budgets & alerts. The production account must be active in `gcloud auth list`.

### 4.3 Artifact Registry and the least-privilege runtime identity

```powershell
& $gcloud artifacts repositories create $env:ST_ARTIFACT_REPO `
  --repository-format=docker --location=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT --description='Skill Trail images'
& $gcloud iam service-accounts create $env:ST_RUNTIME_SA `
  --display-name='Skill Trail runtime' --project=$env:ST_GCP_PROJECT
$runtimeSa = "$env:ST_RUNTIME_SA@$env:ST_GCP_PROJECT.iam.gserviceaccount.com"
```

No service-account JSON key is created. The runtime service account will get only access to its database secret.

### 4.4 Create the Neon production project and store its URL as a secret

The Neon browser login is interactive. Never print the connection string.

```powershell
npx.cmd -y neon@latest login
$neonRaw = npx.cmd -y neon@latest projects create --name 'Skill Trail' `
  --region-id $env:ST_NEON_REGION --database skill_trail --no-secrets --output json
$neon = $neonRaw | ConvertFrom-Json
$env:ST_NEON_PROJECT_ID = $neon.id
Write-Output "Neon project: $env:ST_NEON_PROJECT_ID"

$dbUrl = (npx.cmd -y neon@latest connection-string main --project-id $env:ST_NEON_PROJECT_ID `
  --database-name skill_trail --ssl require 2>$null |
  Where-Object { $_ -match '^postgres(ql)?://' } | Select-Object -Last 1).Trim()
if (-not $dbUrl) { throw 'No Neon connection string returned' }

$secretFile = Join-Path $env:TEMP 'skill-trail-db-url.txt'
[IO.File]::WriteAllText($secretFile, $dbUrl, [Text.UTF8Encoding]::new($false))
& $gcloud secrets create skill-trail-database-url --data-file=$secretFile `
  --replication-policy=automatic --project=$env:ST_GCP_PROJECT
Remove-Item -LiteralPath $secretFile -Force
Remove-Variable dbUrl

& $gcloud secrets add-iam-policy-binding skill-trail-database-url `
  --member="serviceAccount:$runtimeSa" --role='roles/secretmanager.secretAccessor' `
  --project=$env:ST_GCP_PROJECT --quiet
```

If you must retry after the secret exists, use `gcloud secrets versions add skill-trail-database-url --data-file=...` rather than creating it again. If a database URL was displayed in a terminal or chat, rotate the Neon credential and add the new secret version.

Do not load real child data yet. The application's family access gate and privacy rules from `docs/PRODUCT.md` must exist first.

## 5. Deploy the app manually

These commands assume the scaffold has produced a Dockerfile in `api/` and a health endpoint. Update this section when the real commands are different; record them in the app's docs. The values are the limits validated in the spike.

```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$image = "$env:ST_GCP_REGION-docker.pkg.dev/$env:ST_GCP_PROJECT/$env:ST_ARTIFACT_REPO/app:$stamp"
& $gcloud auth configure-docker "$env:ST_GCP_REGION-docker.pkg.dev" --quiet
docker build -t $image api
docker push $image
Write-Output $image
```

Before the first deploy, run the application's documented migration command against the production database, or deploy with no schema-dependent code until that command exists. **Do not invent a migration command in this runbook.** Record the real command in `AGENTS.md`/README with the scaffold. Migrations and backups are a release gate, not an afterthought.

```powershell
& $gcloud run deploy $env:ST_SERVICE `
  --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --platform=managed `
  --image=$image --allow-unauthenticated --port=8080 `
  --cpu=1 --memory=512Mi --concurrency=20 --min-instances=0 --max-instances=1 --timeout=60 `
  --service-account=$runtimeSa `
  --set-secrets='DATABASE_URL=skill-trail-database-url:latest' `
  --set-env-vars='RUST_LOG=info' --quiet

$serviceUrl = (& $gcloud run services describe $env:ST_SERVICE --region=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT --format='value(status.url)' | Select-Object -Last 1).Trim()
Write-Output $serviceUrl
& curl.exe -sS -I "$serviceUrl/"
& curl.exe -sS "$serviceUrl/api/health"
```

If the health route or env names in the real app differ, fix the deployment command and this section before continuing. If the deploy fails, read logs:

```powershell
& $gcloud run services logs read $env:ST_SERVICE --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --limit=50
```

**Check before exposing the custom domain:** `run.app` loads; health reports the database is up; logs show no errors; `gcloud run services describe` shows 1 vCPU / 512 MiB / concurrency 20 / max 1, minimum left at default 0. Do not set a minimum instance or add any keep-warm traffic. The public web service must never accept real child data before the family access gate is implemented and tested.

## 6. Attach `skilltrail.divanchyshyn.com` with the production Google account

Do this after the service is deployed (§5). Domain ownership is tied to the Google account, so **verify it again under the new production account**. Do not rely on any Search Console property or verification from the earlier spike account.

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

   Do not keep changing the DNS records while it is pending. Continue only when `Ready` and `CertificateProvisioned` both show `True` (it took several minutes in the spike).

5. Verify HTTPS in a fresh browser window and with the API:

   ```powershell
   & curl.exe -sS -I "https://$env:ST_DOMAIN/"
   & curl.exe -sS "https://$env:ST_DOMAIN/api/health"
   ```

   The page must load over valid HTTPS and health must confirm the production database is up. If your browser or terminal has a stale DNS result, wait for the TTL or use `curl.exe --resolve` to test a known address. Do not change to proxied mode to "fix" a pending certificate.

6. **Cloudflare proxy is optional and not the first-launch default.** With the certificate ready, switching all eight mapping records to Proxied worked in the spike (HTTPS 200 through both Cloudflare edge IPs, valid certificate). Certificate renewal behind the proxy was not tested, and Google warns that Cloudflare's “Always use HTTPS” setting can interfere with validation. Leave DNS-only for the first production launch unless you deliberately accept and test that maintenance. Never enable it while the certificate is still pending.

7. After the final smoke test, check billing/usage and record what was actually done here or in a dated note: account checked (without writing its address in the repo), project, budget, resource limits, deploy timestamp, certificate state, domain mode and any deviation from this runbook. There is no automated backup yet: take a Neon manual snapshot before risky schema changes; never edit an applied migration.

## 7. Routine changes, rollback and cleanup

### Change loop

For each change, follow [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) and §3.4: short-lived branch, bounded issue/prompt, PR, fresh-context reviewer subagent, automatic finding fixes and re-review, then squash merge after the gates. On `main`, the app should remain deployable by the documented manual procedure. The first code scaffold adds CI; once real checks exist, make them required in the `main` ruleset and update this runbook with the exact commands. Production deployment stays behind a human-approved gate. Revert a bad change through a revert PR; never force-push `main`.

### Roll back a Cloud Run deploy

```powershell
& $gcloud run revisions list --service=$env:ST_SERVICE --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT
$previousRevision = '<PREVIOUS_REVISION>'
& $gcloud run services update-traffic $env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --to-revisions="${previousRevision}=100"
```

Keep migrations backward-compatible with the previous running revision. A bad migration is restored from a Neon snapshot/branch or manual dump, not by editing migration history.

### Deleting temporary resources

For a disposable stack: remove the Cloudflare DNS records you created for it, delete the Cloud Run domain mapping and service, delete its Artifact Registry repository and secret/service account, delete the dedicated Google Cloud project, delete the dedicated Neon project, remove its budget and Search Console property, revoke CLI logins and remove temporary local credential/build files. The record of what the hosting spike removed is in [`spikes/cloud-run-neon/RESULTS.md`](spikes/cloud-run-neon/RESULTS.md). Never use that cleanup procedure on production without a backup and a deliberate decision.

### Environment cleanup after a hand-off

- Temporary Google CLI logins: `gcloud auth revoke <account> --quiet`.
- Neon CLI: `npx.cmd -y neon@latest profile remove DEFAULT --yes` (then remove any leftover revoked credential file created by that login).
- Do not remove a user's existing browser session or pre-existing CLI profiles.
- Keep the `gcloud` CLI installed if useful for the next phase; it is signed out now.

## 8. Copy-paste prompts

### Next session — build locally

§1 (product definition) and §2 (bootstrap) are complete, and the agent-first delivery workflow is active. Start with **§3** using the build-session prompt below.

### Start a build session

```text
Read AGENTS.md, RUNBOOK.md, docs/DEVELOPMENT.md, docs/PRODUCT.md and docs/WORKING-AGREEMENT.md. Check git status and the current branch first.

Outcome: <one concrete outcome>.
Acceptance: <observable checks>.
Non-goals: <what not to touch>.
Constraints: stay within the free tier; explain any new dependency before adding it.
Code ownership: you implement; I review and may ask for explanations. Do not assign me coding exercises or wait for me to write Rust.
Git and review: after I approve the plan, follow docs/DEVELOPMENT.md end to end — branch, commit, push, PR, fresh-context subagent review, fix findings and re-review, then squash-merge after the gates. Deploy only if I explicitly ask.

Inspect the relevant files and give a short plan: files, behaviour, tests, unfamiliar tools or syntax, risks. Do not edit yet.
```

### Implement an approved plan

```text
Implement the approved plan for <outcome> only.

You own the implementation; I review and am not writing Rust at this stage. Do not assign me coding exercises. Mention unfamiliar tools or syntax briefly as they come up.

Make the smallest coherent change on a short-lived branch. Run <the exact project checks>. Report the exact commands and actual results, including anything you could not verify. Follow docs/DEVELOPMENT.md end to end: commit only intended files, push and open a PR, run the fresh-context independent review, resolve findings and re-review, then squash-merge after the gates. Report the PR, review outcome, checks and merge commit. Do not deploy unless I explicitly ask. If the plan is wrong, stop and explain before widening scope.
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
We are doing a manual production deployment of Skill Trail. Read RUNBOOK.md, docs/DEVELOPMENT.md, docs/WORKING-AGREEMENT.md, AGENTS.md and docs/PRODUCT.md first.

Use the new production Google account, not the account from the spike. Before creating any resource, show me the active gcloud account and the project variable and wait for me to confirm they are the intended production values. Work through RUNBOOK.md §4–§6 in order, checking for existing resources before each create. Never print, commit or paste a database URL, token or other secret. Pause for any browser sign-in or authorization step and tell me exactly what to do. Do not create CI, paid features, a minimum instance, keep-warm traffic, or any resource outside the dedicated project. If a command fails, stop and report the actual error before trying alternatives.
```

## 9. Troubleshooting and checks

| Symptom | Cause / fix |
|---|---|
| `cargo test` / `cargo build` fails with `os error 4551` or “Application Control policy has blocked this file” | Host Windows blocks fresh Cargo/build-script binaries. Do not add an exception. Run in the Linux `rust:1-bookworm` container (§3.3); also check whether a needed toolchain component is absent. |
| `gcloud` not recognized in a new DSH session | The session inherited PATH before install. Set `$gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'`; prepend its directory to `$env:Path`. |
| `gcloud beta run domain-mappings create` says command group not installed | Install the beta component using the SDK's bundled Python workaround: see below. |
| `gcloud beta run domain-mappings create` rejects `--region` | You invoked the non-beta command (Cloud Run for Anthos). Use `gcloud beta run domain-mappings`. |
| Domain verification fails or says "could not find your domain" | The Cloudflare.com Domain Connect flow wrote TXT at the zone root in the spike. Choose **Any DNS provider** and add the manual TXT at `skilltrail`. Check DNS via a public resolver; wait a few minutes. |
| Domain mapping still says `CertificatePending` | Make sure the four A and four AAAA records exist with the correct values and are **DNS only**. Wait; do not flip records or enable proxy. Check `gcloud beta run domain-mappings describe`. |
| Browser shows HTTPS error after switching Cloudflare proxy | Revert the mapping records to DNS only, wait for the certificate/records, and investigate before choosing proxy again. Proxy mode at first launch is optional. |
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
- [ ] Repository visibility and the active `main` ruleset are as intended; local hooks are active; changes since the workflow setup went through a PR with fresh-context independent review, resolved findings, green checks and a squash merge.
- [ ] Production Google account active for `gcloud` (not the spike account); billing account confirmed from the new account.
- [ ] Dedicated project created, APIs enabled, small budget alert visible in the billing console.
- [ ] Artifact Registry repo and runtime service account created; no service-account JSON key exists.
- [ ] Production Neon project exists in `aws-eu-central-1` (Frankfurt); connection string lives only in Secret Manager; runtime service account has secret accessor.
- [ ] Real app tests pass locally; Docker image built; migrations/backup approach exists and is recorded.
- [ ] Cloud Run service in `europe-north1` (Finland): 1 vCPU, 512 MiB, concurrency 20, min 0, max 1; DB secret wired; `/api/health` (or documented health) returns DB up.
- [ ] `gcloud domains verify` completed under the **new** Google account; production TXT record stays in Cloudflare.
- [ ] Four A + four AAAA mapping records exist, DNS-only; mapping shows `Ready=True` and `CertificateProvisioned=True`.
- [ ] `https://skilltrail.divanchyshyn.com/` loads over valid HTTPS in a fresh browser; real app flow works.
- [ ] Family access gate exists before any real child data is stored: separate adult and child credentials, child view read-only, no public signup unless requirements explicitly changed.
- [ ] Adult export (CSV and complete JSON) and a tested soft-delete/deletion path exist before real family history is relied on.
- [ ] Billing/usage is within expectations, including the EU regions and free-tier allowances; rollback procedure and current revision recorded.
- [ ] No secret, billing ID, Google address, temp file or test resource remains in Git or the workspace.

## 10. Source material

- [Working agreement](docs/WORKING-AGREEMENT.md) — why the choices, how to use DSH, optional Rust familiarity, definition of done.
- [Development workflow](docs/DEVELOPMENT.md) — branches, PRs, independent fresh-context review, automatic finding resolution, merge gates and CI expectations.
- [Spike results and evidence](spikes/cloud-run-neon/RESULTS.md) — measured timings, what was and was not proven, pitfalls, cleanup record.
- [Spike source and README](spikes/cloud-run-neon/README.md) — minimal Rust code and Windows Docker test command.
- Provider checks for the EU region choices (2026-12-21): [Cloud Run locations](https://docs.cloud.google.com/run/docs/locations), [Cloud Run pricing](https://cloud.google.com/run/pricing), [Neon regions](https://neon.com/docs/introduction/regions), [Neon plans](https://neon.com/docs/introduction/plans).
- Spike date: 2026-12-20. DSH version checked: 0.3.0-rc.4. Google Cloud SDK used in the spike: 596.0.1.
