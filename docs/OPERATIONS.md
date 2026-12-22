# Skill Trail — operations

This is the entry point for operating the live service. The procedures below are current; the dated records at the end say what was done and observed. Production account work has its own [account-operations document](ACCOUNT-OPERATIONS.md).

## Current state and gates

At the last recorded check on 2026-12-21, the service was live at <https://skilltrail.divanchyshyn.com/> in `europe-north1`, with a valid certificate and its Neon database in `aws-eu-central-1`. There were no family accounts and no real child data. The recorded service limits were 1 vCPU, 512 MiB, concurrency 20, a minimum of 0 and a maximum of 1 instance.

The service is **not ready for real child history**. Do not initialize accounts or load real data until the family access gate is implemented and tested and adult export and a tested deletion path exist. Product requirements are in [PRODUCT.md](PRODUCT.md). There is no automated backup or restore path: take a Neon manual snapshot before a risky schema change and never edit an applied migration.

## Deployment model

### What runs automatically

GitHub Actions runs the required CI checks on pull requests and on `main`: `api`, `web`, `image` and `browser`. The workflow uses only repository read permission. It runs Rust formatting, Clippy and tests against a throwaway Postgres service; frontend typecheck, lint, tests and a production build; a release-image build; and browser acceptance tests against a disposable stack. It does not push the image to Artifact Registry, run a migration, authenticate to Google Cloud, or deploy a revision.

Merging a pull request therefore does not release a change. A production release is a separate, explicitly requested, manual operation by the operator following [Manual release](#manual-release).

### Why releases are manual

This was a deliberate bootstrap choice by the implementing agent, not a requirement of "best practices" and not a Cloud Run limitation. The first production path included one-time provisioning, account and project checks, database setup, secrets, cost limits, a migration gate, rollback bootstrapping and domain setup. The chosen sequence was to prove that path before giving an automated pipeline permission to repeat it. It also kept production authority with the user and avoided granting a cloud identity to CI while the service had no family accounts, real data, backups or deletion safeguards.

The trade-off is real. Releases depend on the operator's local tools and discipline, have more steps at which to make a mistake, and can drift from the written procedure. The image is built locally for a release rather than published by the passing CI run, so deployment is not tied to that run's artifact. There is no automatic post-deploy gate or automatic rollback. Now that the manual path works, adding a safe CD pipeline is a reasonable next improvement.

### If CD is added later

That is a separate security and delivery design, not an extension implied by the current workflow. It must settle the release trigger, a trusted `main`-only path from the exact CI-verified commit to an immutable published image with provenance, least-privilege Google Cloud authentication without long-lived keys, migration ordering, approval policy, post-deploy checks and rollback. None of that is implemented here.

## Production settings

These are the non-secret production facts known from the setup and deployment records:

- Google Cloud project `skill-trail-prod` in `europe-north1`, using the dedicated production account rather than the historical spike's account. Do not put account addresses or billing IDs in the repository.
- Billing is linked and the required APIs are enabled: Cloud Run, Artifact Registry, Secret Manager, Search Console site verification and Cloud Billing Budgets. The Neon project is on the Free plan.
- Artifact Registry Docker repository `skill-trail` in `europe-north1`, holding the `app` images.
- Cloud Run service `skill-trail`, with a runtime service account `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com`. That identity has no user-managed JSON key.
- Neon project `Skill Trail` in `aws-eu-central-1`, database `skill_trail`.
- Secret Manager secret `skill-trail-database-url`, replicated only in `europe-north1`. The runtime service account can access that secret. The database URL is never read into the repository or an agent session. If it must change, the human operator adds a new secret version from a local protected input instead of creating the secret again, and never prints the value. If the URL was exposed, rotate the Neon credential and add its new version.
- A project-scoped budget alert named `Skill Trail production guard`: 10 NOK with alerts at 50%, 90% and 100%. It is a tripwire, not a spending cap.
- Cloud Run settings: 1 vCPU, 512 MiB, concurrency 20, request timeout 60 seconds, minimum 0, maximum 1, port 8080; `PUBLIC_ORIGIN=https://skilltrail.divanchyshyn.com`, `RUST_LOG=info`, and `DATABASE_URL` bound to the secret. Public ingress is enabled because the application has its own sign-in gate.
- Account operations use the separate identity `skill-trail-accounts@skill-trail-prod.iam.gserviceaccount.com`. The account procedure checks whether it exists before creating it and grants it access only to the database secret and the individual temporary input secrets.

The region choices were checked on 2026-12-21 against the provider documentation for [Cloud Run locations](https://docs.cloud.google.com/run/docs/locations), [Cloud Run pricing](https://cloud.google.com/run/pricing), [Neon regions](https://neon.com/docs/introduction/regions) and [Neon plans](https://neon.com/docs/introduction/plans). Any change of region or plan needs a deliberate decision before real child data is stored.

### Domain and HTTPS

The custom domain is attached with a Cloud Run domain mapping. Its certificate is provisioned by Google; view the current conditions with this read-only check (use the `gcloud` path from [Troubleshooting](#troubleshooting) if it is not on `PATH`):

```powershell
$m = (& gcloud beta run domain-mappings describe --domain=skilltrail.divanchyshyn.com `
  --region=europe-north1 --project=skill-trail-prod --format=json) | ConvertFrom-Json
$m.status.conditions | Select-Object type,status,reason,message
```

The Search Console verification TXT record at `skilltrail` must remain for the life of the property. Every mapping A and AAAA record must remain **DNS-only** while the certificate is being provisioned or renewed. Do not enable Cloudflare proxying while certificate provisioning is pending; proxying has not been tested for renewal. Leave the pre-existing Worker and other DNS records untouched.

If the mapping reports `MappingAlreadyExists` or "already in use elsewhere", stop. Inspect the existing mapping and get an explicit decision before changing it. Never override a live mapping. Only a failed mapping created during the current operation may be replaced with `--force-override` after that decision, as recorded in the 2026-12-21 deployment record below.

## Manual release

Do this only after the user explicitly requests a deployment and confirms the active production Google account and project. Release a merged commit on `main` that passed required CI; merging alone is not permission to release. Start from a clean checkout and use one PowerShell session for the release.

Set the non-secret values and check the active account:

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

$active = (& $gcloud auth list --filter=status:ACTIVE --format='value(account)' | Select-Object -First 1).Trim()
if (-not $active) { throw 'No active Google Cloud account.' }
Write-Output "Active Google account: $active"
Write-Output "Target: $env:ST_GCP_PROJECT / $env:ST_GCP_REGION"
```

Show the active account and project and wait for the user to confirm they are the intended production values. If sign-in is needed, the user does that in their own browser; never ask for a password or authorization code. Stop if any later command fails and inspect its result and logs before trying an alternative.

1. **Build and push one uniquely tagged image** from the checked-out, merged commit:

   ```powershell
   $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
   $image = "$env:ST_GCP_REGION-docker.pkg.dev/$env:ST_GCP_PROJECT/$env:ST_ARTIFACT_REPO/app:$stamp"
   & $gcloud auth configure-docker "$env:ST_GCP_REGION-docker.pkg.dev" --quiet
   docker build --target runtime -t $image .
   docker push $image
   Write-Output $image
   ```

   Record the commit, the tagged image and the pushed digest. Do not reuse a moving tag.

2. **Run the migration gate before deploying.** The server does not migrate at startup. The existing `skill-trail migrate` command runs in the release image as a Cloud Run Job. It has no URL and no idle instance. Take the planned Neon snapshot first for a risky schema change.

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

   The job uses the existing runtime identity and binds the database URL directly from Secret Manager as `DATABASE_URL`. Never retrieve, print or paste that value. Do not add a new identity, public access, a schedule or a VPC connector for this job.

   Cloud Run Jobs retry failed tasks by default; `--max-retries=0` disables that. SQLx records applied migrations and takes its own lock. If an execution fails, stop and read its status and logs before deciding what to do. Do not edit an applied migration, retry automatically or deploy the service. Confirm one succeeded task, no failed task and the log line `Migrations applied.`:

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

   The migration can run before the service exists. `accounts init` also applies migrations, but it is for [production account operations](ACCOUNT-OPERATIONS.md), not this gate.

3. **Deploy the known image** with the validated limits and configuration:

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
   ```

4. **Check the result before recording the release.** Verify the service URL, the custom domain and the database health; read recent logs; and confirm the resource limits and revision:

   ```powershell
   & curl.exe -sS -I "$serviceUrl/"
   & curl.exe -sS "$serviceUrl/api/health"
   & curl.exe -sS -I "https://$env:ST_DOMAIN/"
   & curl.exe -sS "https://$env:ST_DOMAIN/api/health"
   & $gcloud run services logs read $env:ST_SERVICE `
     --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --limit=50
   & $gcloud run services describe $env:ST_SERVICE `
     --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT
   ```

   The page must load, `/api/health` must report that the database is up, and the logs must show no errors. Confirm 1 vCPU, 512 MiB, concurrency 20, a maximum of 1 and a minimum of 0. Do not set a minimum instance or add keep-warm traffic. The expected SQLx `channel_binding` warning is harmless; see [Troubleshooting](#troubleshooting). Do not initialize accounts or enter real child history to test a deployment.

5. **Record the release** in a new dated section of this file. Include the deployed commit, image tag and pushed/revision digest, revision name and creation time, migration execution and outcome, resource settings, the checks actually made and any deviation. Do not record a Google account address, billing ID or any secret.

## Rollback

A bad application change is fixed or reverted through a pull request under the normal workflow; never push directly to `main` or force-push. To return traffic to a previously good Cloud Run revision, list the revisions, set the last known-good name and send it 100% of traffic:

```powershell
& $gcloud run revisions list --service=$env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT
$previousRevision = '<PREVIOUS_REVISION>'
& $gcloud run services update-traffic $env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT `
  --to-revisions="${previousRevision}=100"
```

Then check the service URL, custom domain and `/api/health`, read the logs, and record which revision is serving. If a check fails, stop and inspect before trying another revision.

A schema migration is not rolled back by switching application traffic. Keep migrations backward-compatible with the previous running revision. Restore a bad migration from a Neon snapshot, branch or manual dump; never edit applied migration history. There is no tested automated restore procedure yet, which is one reason risky migrations require a manual snapshot and a deliberate recovery plan first.

## Troubleshooting

| Symptom | Cause and response |
| --- | --- |
| `gcloud` is not recognized in a new session | The session inherited a `PATH` from before the SDK was installed. Set `$gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'` and prepend its directory to `$env:Path`. |
| `docker push` says `docker-credential-gcloud` was not found | Add the Cloud SDK `bin` directory to `$env:Path` before `gcloud auth configure-docker` and the push. |
| `gcloud` is using the wrong Google account | Stop. Check `gcloud auth list`, sign in with the intended production account, and do not create or modify anything under the wrong identity. |
| SQLx logs "ignoring unrecognized connect parameter … channel_binding" | Seen with the Neon URL and harmless for that connection. Do not disable TLS. Handle the parameter explicitly only if the application later needs it. |
| The domain mapping still reports `CertificatePending` | Check that every address in `status.resourceRecords` has its own A or AAAA record with the correct value and **DNS only**. Wait and read the mapping conditions; do not switch to proxied mode. |
| A mapping reports "already in use elsewhere" | A mapping may exist in another project or region. Stop and inspect accessible projects and regions; never override a live mapping. Only a failed mapping created in the current operation may be replaced with `--force-override` after an explicit user decision. |
| HTTPS fails after Cloudflare proxying is enabled | The current procedure requires DNS-only mapping records. Restore DNS-only, wait for the certificate and records, and investigate. Treat proxying as a separate, tested change. |

If `gcloud beta run domain-mappings` says the command group is not installed, this workaround uses the SDK's bundled Python:

```powershell
$py = & $gcloud components copy-bundled-python
$env:CLOUDSDK_PYTHON = ($py | Select-Object -Last 1).Trim()
& $gcloud components install beta --quiet
```

## Dated deployment records

### 2026-12-21 — custom domain attached

`https://skilltrail.divanchyshyn.com/` now serves the existing production service. This was a domain attachment only: no new revision, image, account or real child data. A fresh incognito browser window loaded the sign-in gate over HTTPS, `/api/health` reported the database up, and Google's mapping conditions were `Ready=True` and `CertificateProvisioned=True`. The service is still not ready for family history: family accounts have not been initialized and export and deletion safeguards do not exist.

#### Domain and certificate

| Item | Recorded value |
| --- | --- |
| Google Cloud project / region | `skill-trail-prod` / `europe-north1` |
| Cloud Run service / revision | `skill-trail` / `skill-trail-00001-vv6` (unchanged; 100% traffic) |
| Deployed commit | `952fff527e5ef6501535c343408d215be67bc1f2` on `main` after PR #8; unchanged from the first release |
| Revision created / Ready (UTC) | `2026-12-21T21:39:02.597027Z` / `2026-12-21T21:39:06.230086Z` |
| DomainRoutable / Ready and certificate provisioned (UTC) | `2026-12-21T22:05:11.015192Z` / `2026-12-21T22:26:38.446582Z` |
| Certificate | Google Trust Services `WR3`, CN `skilltrail.divanchyshyn.com`, valid to `2027-03-21T22:10:03Z`; Chrome reported the connection secure |
| Domain ownership | Search Console domain property `skilltrail.divanchyshyn.com` verified under the production account with **Any DNS provider**; the Cloudflare TXT record remains |
| DNS mode and records | DNS-only; 4 A and 4 AAAA records, each at name `skilltrail`, TTL Auto |
| A records | `216.239.32.21`, `216.239.34.21`, `216.239.36.21`, `216.239.38.21` |
| AAAA records | `2001:4860:4802:32::15`, `2001:4860:4802:34::15`, `2001:4860:4802:36::15`, `2001:4860:4802:38::15` |
| Other Cloudflare records | Existing `portfolio` and `learn-and-play` Worker records remain Proxied and unchanged |
| Existing budget guard | `Skill Trail production guard`: 10 NOK, 50%/90%/100% thresholds, project-filtered; unchanged |
| Resource limits | Unchanged from the first release: 1 vCPU, 512 MiB, concurrency 20, min 0, max 1 |

#### Verification

- `curl.exe -sS -I https://skilltrail.divanchyshyn.com/` returned `HTTP/1.1 200 OK` from Google Frontend. `/api/health` returned HTTP 200 with `{"db":"up","ok":true}`. All four A addresses also returned HTTP 200 and `ssl_verify_result=0` to `/api/health`; IPv6 connections could not be tested from this host, so the four AAAA records were verified in DNS only.
- A fresh Chrome incognito window loaded the sign-in gate at the custom domain; Chrome showed **Connection is secure**. No sign-in was attempted.
- Cloudflare's authoritative DNS returned exactly the four A and four AAAA addresses above and the verification TXT. Cloudflare's record list showed all eight mapping records as **DNS only**. The two pre-existing Worker records remained unchanged.
- Cloud Run error-level log entries: 0. Service revision, 100% traffic split and resource limits were unchanged.
- Billing was linked; the billing report showed NOK 0.00 for the current month at the time of the check (the page warns costs can lag). Cloud Monitoring's trailing 24 hours recorded 62 requests and 4.9 s of billable instance time at the time of the check. The 10 NOK alert is a tripwire, not a cap.

#### Deviation: pre-existing domain mapping

The first mapping create returned `Domain mapping to [skilltrail.divanchyshyn.com] is already in use elsewhere` and left a failed mapping in `skill-trail-prod` with the reason `MappingAlreadyExists`. The production account could not see a matching mapping elsewhere: no other region in `skill-trail-prod` contained one, and its other two accessible projects had Cloud Run disabled. After the user explicitly authorized an override, the failed mapping in this project was deleted and recreated with `gcloud beta run domain-mappings create --force-override`; it then became routable and certificate provisioning completed. The holder of the previous mapping could not be identified from the production account. This was the only deviation from the domain-attachment procedure. No service settings or the two pre-existing Worker records were changed.

#### Readiness

The domain and certificate requirements are satisfied. The service is still not ready for family history: no family accounts have been initialized, and export and deletion safeguards are not implemented. Do not load real child data yet.

### 2026-12-21 — first production deployment

This is the first application deployment. It passed the migration gate and was reachable at its temporary `run.app` URL. No custom domain mapping, DNS record, account or real child data existed at that checkpoint, and domain attachment had not started. It is not yet ready for family history: export and deletion safeguards do not exist.

#### Release

| Item | Recorded value |
| --- | --- |
| Google Cloud project / region | `skill-trail-prod` / `europe-north1` |
| Database | Existing Neon `Skill Trail` project in `aws-eu-central-1` |
| Existing budget guard | The project-scoped 10 NOK alert; unchanged. Billing usage was not reviewed in this step. |
| Deployed commit | `952fff527e5ef6501535c343408d215be67bc1f2` on `main`, after PR #8; it changed documentation only |
| Image tag | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app:20261221-223303` |
| Pushed image digest | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@sha256:7dc4158ef38c4d7912ec5322661f89a047a9d2eb0eaea339252baa70411090aa` |
| Revision image digest | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@sha256:ad9d8a33d1811b9fa5a84389eddd995443d396a74e87742efb4575c9f945705b` |
| Cloud Run revision | `skill-trail-00001-vv6` |
| Revision created / Ready (UTC) | `2026-12-21T21:39:02.597027Z` / `2026-12-21T21:39:06.230086Z` |
| Service URL | `https://skill-trail-3ne67uwcqq-lz.a.run.app` |
| Regional URL printed by gcloud | `https://skill-trail-321172686238.europe-north1.run.app` |
| Serving identity | `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com` |

Both service URLs were checked. This is the first application revision, so there is no earlier app revision to roll back to; this revision is the baseline for later releases. The pushed digest identifies the image index; Cloud Run resolved the deployed revision to the platform image digest recorded above.

#### Migration gate

The existing `skill-trail migrate` command ran in the release image as a Cloud Run Job before the service was deployed. The server did not migrate on startup.

| Item | Recorded value |
| --- | --- |
| Job | `skill-trail-migrate` in `europe-north1` |
| Command and image | `/usr/local/bin/skill-trail` with argument `migrate`, using the same image tag as the service |
| Task configuration | 1 task, parallelism 1, 1 vCPU, 512 MiB, 300-second task timeout, 0 automatic retries |
| Identity and secret | `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com`; `DATABASE_URL` bound by reference to `skill-trail-database-url:latest` |
| Execution | `skill-trail-migrate-f4xsw`, from `2026-12-21T21:38:25.391457Z` to `2026-12-21T21:38:33.639013Z` |
| Outcome | Completed; 1 succeeded task, no failed task; log line `Migrations applied.` |

There is no schedule, public URL or idle instance for the job. The secret payload was not retrieved or copied.

#### Service settings and checks

- The service was deployed with 1 vCPU, 512 MiB, concurrency 20, request timeout 60 seconds, maximum 1 instance, and `--min-instances=0`. Cloud Run omits a zero-valued minimum-scale annotation, so the minimum remains its default of 0. Public ingress is allowed and the app's own sign-in gate remains the access boundary.
- `PUBLIC_ORIGIN=https://skilltrail.divanchyshyn.com`, `RUST_LOG=info`, and `DATABASE_URL` as the secret reference were present. The domain was not yet attached, so sign-in through the temporary `run.app` host would correctly fail the origin check.
- `HEAD /` returned 200 through the regional URL; `GET /` returned 200 through the canonical URL and the regional URL. `/api/health` returned `{"db":"up","ok":true}` through both.
- Cloud Logging reported no entries at severity `ERROR` or higher for the service. The expected SQLx warning about the unrecognized `channel_binding` parameter was present; the [Troubleshooting](#troubleshooting) section notes that this is harmless. No service error was observed.
- No domain mapping existed and no DNS record was added. No account was initialized with `accounts init`, no credentials for the family were created, and no real child data was loaded.

No deviation from the deployment procedure was needed. Domain attachment followed separately after a new explicit request.
