# Skill Trail — operations

This is the entry point for operating the live service. The procedures below are current; the dated records at the end say what was done and observed. Production access-password work has its own [access-operations document](ACCOUNT-OPERATIONS.md).

## Current state and gates

At the last recorded check on 2026-12-22 after the first successful guarded release, the service was live at <https://skilltrail.divanchyshyn.com/> in `europe-north1`, with its Neon database in `aws-eu-central-1`. The canonical page returned HTTP 200 and `/api/health` reported the database up. The serving revision was `skill-trail-00002-los` at 100% traffic, with 1 vCPU, 512 MiB, concurrency 20, a minimum of 0 and a maximum of 1 instance. That release did not initialize family access or enter real child data.

The live release recorded on 2026-12-22 contains the family access gate, export and a tested deletion path, so the earlier precondition for real child history was met. The repository now includes the single shared-access change (migration 4) and the finished-books change (migration 5): one operator-set password, one saved app-wide language, no accounts, roles, child profile or display names, and one optional finish date per book with an all-time finished-book count. Neither change is part of the recorded 2026-12-22 deployment; do not describe them as live until a later dated release record says so. Setting or resetting the shared access password and entering real data remain separate deliberate operator actions, not deployment tests. There is still no automated backup or restore path: take a Neon manual snapshot before a risky schema change and never edit an applied migration. Product requirements are in [PRODUCT.md](PRODUCT.md). Writing and milestone recognition are still missing, and soft deletion is not backup erasure.

The repository contains a guarded release workflow and a separate traffic-rollback workflow. The operator completed [Automated release setup](#automated-release-setup) on 2026-12-22. The first guarded production release completed on 2026-12-22 after the migration-checksum fix; the dated release record below has the commit, digests, migration and checks. The traffic-rollback workflow has not been exercised yet.

## Deployment model

### What runs automatically

GitHub Actions runs the required CI checks on pull requests and on `main`: `api`, `web`, `image`, `browser` and `release-checks`. CI has only repository read permission. It runs Rust formatting, Clippy and tests against a throwaway Postgres service; frontend typecheck, lint, tests and a production build; a release-image build and startup/database smoke test; release-policy tests; and browser acceptance tests against a disposable stack. On a `main` push only, it saves that built image and a revision manifest as a 14-day Actions artifact. It does not push the image to Artifact Registry, run a migration, authenticate to Google Cloud, or deploy a revision.

Merging a pull request therefore does not release a change. After setup, a production release is a separate, explicitly requested manual dispatch of [Release to production](#automated-release). The workflow exists at the exact commit whose CI it verifies and requires the protected GitHub environment.

### Why the guarded workflow replaced routine manual releases

The first release path included one-time provisioning, account and project checks, database setup, secrets, cost limits, a migration gate, rollback bootstrapping and domain setup. That validated path remains the [manual fallback](#manual-release--bootstrap-or-emergency-fallback), but routine use depended on local tools and discipline and did not tie a deployment to the CI-built image.

The guarded workflow keeps release authority explicit, but makes the evidence and checks repeatable: it promotes the exact image CI built from a green `main` commit, uses short-lived Google credentials, refuses unconfirmed schema changes, checks a no-traffic revision, and restores traffic if its checks fail. CI itself still has no cloud credentials or write permission. A merge is not a deployment; only a dispatch, protected-environment approval and the workflow checks authorize a release.

### Limits of the automated checks

The post-deploy probes are unauthenticated page, database-health and traffic checks. They do not sign in, initialize access, read or write family data, or replace browser acceptance in CI. The pipeline can verify that a migration is absent, pending or consistent; it cannot prove that a migration is safe to reverse. It does not take or restore a Neon snapshot. The schema confirmation therefore depends on a human completing that step, and a database restore remains a manual recovery action.

The protected-environment approval is a deliberate confirmation, not independent human review: this repository has one GitHub account. The existing pull-request review and ruleset gates remain separate.

## Production settings

These are the non-secret production facts known from the setup and deployment records:

- Google Cloud project `skill-trail-prod` in `europe-north1`, using the dedicated production account rather than the historical spike's account. Do not put account addresses or billing IDs in the repository.
- Billing is linked. The earlier setup enabled Cloud Run, Artifact Registry, Secret Manager, Search Console site verification and Cloud Billing Budgets. Workload Identity Federation also requires the IAM, Security Token Service and IAM Service Account Credentials APIs, which are not part of that earlier recorded list; the release setup below enables or verifies them. The Neon project is on the Free plan.
- Artifact Registry Docker repository `skill-trail` in `europe-north1`, holding the `app` images.
- Cloud Run service `skill-trail`, with a runtime service account `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com`. That identity has no user-managed JSON key.
- Neon project `Skill Trail` in `aws-eu-central-1`, database `skill_trail`.
- Secret Manager secret `skill-trail-database-url`, replicated only in `europe-north1`. The runtime service account can access that secret. The database URL is never read into the repository or an agent session. If it must change, the human operator adds a new secret version from a local protected input instead of creating the secret again, and never prints the value. If the URL was exposed, rotate the Neon credential and add its new version.
- A project-scoped budget alert named `Skill Trail production guard`: 10 NOK with alerts at 50%, 90% and 100%. It is a tripwire, not a spending cap.
- Cloud Run settings: 1 vCPU, 512 MiB, concurrency 20, request timeout 60 seconds, minimum 0, maximum 1, port 8080; `PUBLIC_ORIGIN=https://skilltrail.divanchyshyn.com`, `RUST_LOG=info`, and `DATABASE_URL` bound to the secret. Public ingress is enabled because the application has its own sign-in gate.
- Access-password operations use the separate identity `skill-trail-accounts@skill-trail-prod.iam.gserviceaccount.com`. The access procedure checks whether it exists before creating it and grants it access only to the database secret and the individual temporary input secrets.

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

## Automated release setup

This is a one-time operator action. It changes production IAM and GitHub protection settings, so it needs its own explicit authorization; adding the workflow files to the repository does not do it. Work from a trusted machine with the production Google account already selected. Do not put an account address, billing ID, credential or token in a command argument, repository variable, workflow or log.

1. In the GitHub repository, create the environment `production`. Allow deployments only from the `main` branch and require the operator as a reviewer. Deploying jobs then wait for approval. Also protect `main` as already required by [DEVELOPMENT.md](DEVELOPMENT.md#enforcement). A successful CI run for the exact commit and the protected-environment approval are different gates.
2. Create a dedicated release service account and a GitHub Workload Identity pool/provider. The command block first enables the IAM, Security Token Service and IAM Service Account Credentials APIs needed for the OIDC exchange and service-account impersonation. The provider condition accepts only this repository, a `main` ref and the `production` environment; the service account binding uses the mapped environment attribute. These are non-secret identifiers. Set the resulting provider resource name as the GitHub **repository variable** `GCP_WORKLOAD_IDENTITY_PROVIDER`; do not create a GitHub secret for it. Run steps 2 and 3 in the same PowerShell session (or redefine their shared variables before step 3), and allow a few minutes for new IAM/WIF configuration to propagate before a rehearsal.

   ```powershell
   $gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
   $env:Path = "$(Split-Path $gcloud);$env:Path"
   $project = 'skill-trail-prod'
   $projectNumber = (& $gcloud projects describe $project --format='value(projectNumber)').Trim()
   $pool = 'github-skill-trail'
   $provider = 'skill-trail-production'
   $releaseSa = "skill-trail-release@$project.iam.gserviceaccount.com"
   $runtimeSa = "skill-trail-run@$project.iam.gserviceaccount.com"
   $member = "serviceAccount:$releaseSa"
   $condition = "assertion.repository == 'divanchyshyn/skill-trail' && assertion.ref == 'refs/heads/main' && assertion.environment == 'production'"

   & $gcloud services enable iam.googleapis.com sts.googleapis.com iamcredentials.googleapis.com --project=$project
   & $gcloud iam service-accounts create skill-trail-release --project=$project `
     --display-name='Skill Trail production releases'
   & $gcloud iam workload-identity-pools create $pool --project=$project `
     --location=global --display-name='GitHub production releases'
   & $gcloud iam workload-identity-pools providers create-oidc $provider `
     --project=$project --location=global --workload-identity-pool=$pool `
     --display-name='Skill Trail main releases' `
     --issuer-uri='https://token.actions.githubusercontent.com' `
     --attribute-mapping='google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref,attribute.environment=assertion.environment' `
     --attribute-condition="$condition"
   $providerName = "projects/$projectNumber/locations/global/workloadIdentityPools/$pool/providers/$provider"
   Write-Output "Set repository variable GCP_WORKLOAD_IDENTITY_PROVIDER to $providerName"
   ```

   The exact provider name is printed to your terminal; it is not needed in Git. If a pool or provider name already exists, inspect it instead of replacing it.

3. Grant only the release identity's needed roles. The workload-identity member is restricted to the mapped `production` environment; the provider condition further restricts the repository and ref. The Artifact Registry, Cloud Run, service-account and Secret Manager grants below are scoped to the named resources. Log reading is the one project-scoped role because the command below cannot scope it. The secret grant is metadata-only: do not grant the release identity Secret Manager Secret Accessor or any database client role. The runtime identity already holds the database secret access used inside Cloud Run.

   ```powershell
   & $gcloud iam service-accounts add-iam-policy-binding $releaseSa --project=$project `
     --role='roles/iam.workloadIdentityUser' `
     --member="principalSet://iam.googleapis.com/projects/$projectNumber/locations/global/workloadIdentityPools/$pool/attribute.environment/production"
   & $gcloud artifacts repositories add-iam-policy-binding skill-trail --project=$project `
     --location=europe-north1 --member=$member --role='roles/artifactregistry.writer'
   & $gcloud run services add-iam-policy-binding skill-trail --project=$project `
     --region=europe-north1 --member=$member --role='roles/run.developer'
   & $gcloud run jobs add-iam-policy-binding skill-trail-migrate --project=$project `
     --region=europe-north1 --member=$member --role='roles/run.developer'
   & $gcloud iam service-accounts add-iam-policy-binding $runtimeSa --project=$project `
     --member=$member --role='roles/iam.serviceAccountUser'
   & $gcloud secrets add-iam-policy-binding skill-trail-database-url --project=$project `
     --member=$member --role='roles/secretmanager.viewer'
   & $gcloud projects add-iam-policy-binding $project --member=$member `
     --role='roles/logging.viewer'
   ```

   Confirm the resulting policy rather than assuming a failed binding succeeded. The release identity gets no IAM administrator, project Owner/Editor, billing, DNS, Artifact Registry deletion at project scope, Neon credential or access-operation access. It can publish images and move the allowed service's traffic and run/configure the migration job as the existing runtime identity. If the resource-scoped Cloud Run bindings are not accepted by your IAM configuration, stop and choose narrower custom permissions; do not fall back to project Editor.

4. Make sure the production service still has the settings in [Production settings](#production-settings). The release validates the serving service and refuses configuration drift; it does not repair service settings or change min/max instances. It explicitly sets and then validates the migration job's one-task, no-retry configuration before every use, so a previous manual configuration cannot add retries to a release. It never creates or changes a service account, the database secret value, DNS, the budget, or Neon.

Setup adds no runtime compute or warm capacity. Workload Identity, GitHub environment approvals and the dedicated identity have no separate service charge. Retaining CI artifacts and Artifact Registry images does consume storage, and candidate checks start Cloud Run instances and make a few requests. The existing budget alert remains a tripwire, not a spending cap. No permanent staging environment is created. Images are not automatically deleted: keep at least the last five known-good production digests and their revisions, and prune only after checking that no retained or serving revision needs them. The CI candidate artifact expires after 14 days.

## Automated release

This is the normal release path once setup is complete. It is still an explicit production decision: the operator selects **Actions → Release to production → Run workflow** on `main`. DSH does not dispatch it without a separate request. The default inputs are `schema_change=not-reviewed` and an empty snapshot reference.

1. `preflight` uses only GitHub read access. It requires the dispatched SHA to be the current tip of `main`, a successful `push` CI run for that exact SHA with every required job (including `image` and `browser`) successful, and a live image artifact from that run. A PR check result is never used. If the 14-day artifact has expired or is missing, the run is refused; re-running CI for that same commit can produce a fresh artifact without rebuilding locally. After the environment approval wait, the release rechecks `main` and the artifact before using Google credentials.
2. With the protected environment approved, the release downloads the CI archive from that run, verifies its hash, image ID and revision label, and pushes that same image without rebuilding. It deploys only the resulting immutable Artifact Registry digest. It resolves the registry index to the `linux/amd64` manifest and checks the image digest Cloud Run actually reports. A tag is only a human-readable label during publication, never the deployment target.
3. Workload Identity Federation exchanges the job's OIDC token for a short-lived Google credential. No service-account JSON key is created or stored. Every third-party action is pinned to a full commit SHA, the workflow token is read-only apart from the OIDC token permission, and the production database value remains a Secret Manager reference. No workflow step reads or prints it.
4. Before any schema write, the same digest runs the read-only `skill-trail migrate-status` command as the existing one-task migration job. It connects with the runtime identity and prints only migration versions/descriptions and consistency flags. A missing, failed, changed, out-of-order or ambiguous status fails. It does not create the migration table. If migrations are pending, the first dispatch stops before any database write. Review the pending list and compatibility with the currently serving revision, take a Neon snapshot, then dispatch again with `schema_change=reviewed-with-snapshot` and the snapshot's `snapshot_reference`. Paste the snapshot name shown in Neon, for example `main at 2026-12-23 09:05:11 UTC (manual)`, or use a short slug such as `main-2026-12-22T21:09:44Z-manual`. The field accepts 1–100 characters: letters, digits, spaces and `. _ : - ( ) +`, starting with a letter or digit. The reference is public workflow input; never put credentials or personal data there. The workflow records it in the run summary but cannot verify that the snapshot exists.
5. Only after that confirmation does the workflow run `migrate` with the same image, one task, parallelism one, zero automatic retries and the existing database-secret binding. It waits for that exact execution and requires one succeeded task, zero failed tasks and the `Migrations applied.` sentinel. A failure or missing evidence stops the release before service traffic changes. The server does not migrate at startup. Read-only status, migration locking/history, SQLx checksum checks and never editing applied migrations remain the database safeguards. `access init` is not part of a release.
6. A migration must be backward-compatible with the currently serving revision; use expand/contract changes across releases. The pipeline cannot prove semantic compatibility. A destructive change needs a separate explicit decision and recovery plan. There is no automatic database restore, and a Neon snapshot restore is not tested or enabled as an automated path. A restored schema does not restore ordinary application traffic.

   Migration 0004 is deliberately **not** backward-compatible. It deletes the account rows and display names, creates the single access record and invalidates every old session; the previous two-account revision cannot authenticate against the migrated schema. Do not apply it through the normal compatibility assumption or rely on traffic rollback to restore the old behaviour. A deployment of this change needs a separate explicit risk decision and coordinated cutover plan, including a fresh snapshot and acceptance that restoring the old revision would require restoring the database. The migration removes names from the active database, not necessarily from existing backups.
7. The workflow creates a new revision from the verified image with no production traffic, checks its configuration against the documented limits and its reported platform digest, then probes the candidate's page and `/api/health`. It does not sign in or write data. Once those pass and `main` and the current serving revision are unchanged, it switches 100% of traffic—not a canary—and checks the canonical HTTPS origin, database health, traffic attribution and error-level logs for the new revision. The single-instance cap and process-local login throttle make mixed-version traffic a bad default; gradual traffic would also require more capacity. The temporary candidate tag is removed after the attempt.
8. A failed check before cutover leaves old traffic in place. A failed check after the service has created the candidate restores 100% of traffic to the recorded previous Ready revision and checks it again, even though the release run remains failed. It never rolls back the database. If traffic was changed outside the workflow or cannot be attributed to one revision, it stops rather than guessing. Cancellation and a dead runner are not guarantees: use the rollback workflow. The successful run summary records the commit, CI run, index and platform digests, serving revision and migration execution. Add the corresponding dated release record below; do not record secrets or personal data.

The workflow and its policy checks have their own `release-checks` CI job. It runs Node's built-in test runner with synthetic API, config, log, archive and smoke fixtures; it does not authenticate to Google or use production data. The real Workload Identity exchange, Cloud Run revision checks and traffic restoration must be proven once by an operator-run no-data or synthetic-data rehearsal after review and before relying on them. A production login or write is not a deployment test.

## Manual release — bootstrap or emergency fallback

Use this only while setting up, if the guarded workflow cannot run, or for a separately requested emergency recovery. It does not verify the CI artifact chain or perform the automated post-deploy rollback. Stop and explain why the normal path is unavailable before using it. Do this only after the user explicitly requests a deployment and confirms the active production Google account and project. Release a merged commit on `main` that passed required CI; merging alone is not permission to release. Start from a clean checkout and use one PowerShell session for the release.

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

   The migration can run before the service exists. `access init` also applies migrations, but it is for [production access operations](ACCOUNT-OPERATIONS.md), not this gate.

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

   The page must load, `/api/health` must report that the database is up, and the logs must show no errors. Confirm 1 vCPU, 512 MiB, concurrency 20, a maximum of 1 and a minimum of 0. Do not set a minimum instance or add keep-warm traffic. The expected SQLx `channel_binding` warning is harmless; see [Troubleshooting](#troubleshooting). Do not initialize the shared access password or enter real child history to test a deployment.

5. **Record the release** in a new dated section of this file. Include the deployed commit, image tag and pushed/revision digest, revision name and creation time, migration execution and outcome, resource settings, the checks actually made and any deviation. Do not record a Google account address, billing ID or any secret.

## Rollback

A failed check in the current release can restore the previous revision automatically, as described above; the release run still fails. For a later problem or a failed automatic check, dispatch **Actions → Roll back production traffic** on `main` with a revision that is known to have served successfully and is compatible with the current schema. The workflow uses the same protected environment, lock and short-lived identity. It verifies that the target belongs to this service, is Ready, is pinned to an existing production Artifact Registry digest and is not already serving, then sends it 100% of traffic, checks canonical HTTPS and database health, and returns to the previous serving revision if that check fails. It records the traffic change. It does not change `main`, roll back a migration or restore the database. Choose only a revision recorded as previously successful; a merely Ready failed candidate is not known-good.

A traffic rollback does not repair the source. Fix or revert the bad application change through a pull request under the normal workflow; never push directly to `main` or force-push. If the workflow is unavailable, list the revisions, verify the target and send it 100% of traffic manually. These commands do not verify the image digest or check the result automatically as the workflow does; use them only in this documented fallback.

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
| `migrate-status` reports a checksum mismatch for an applied migration | SQLx checksums the exact migration bytes. If the file has not changed in Git, compare checkout line endings: Windows CRLF and Linux LF differ. Do not edit migration history or an applied migration. Restore the CRLF pin for `api/migrations/*.sql` and investigate any actual content change before proceeding. |

If `gcloud beta run domain-mappings` says the command group is not installed, this workaround uses the SDK's bundled Python:

```powershell
$py = & $gcloud components copy-bundled-python
$env:CLOUDSDK_PYTHON = ($py | Select-Object -Last 1).Trim()
& $gcloud components install beta --quiet
```

## Dated setup records

> The dated sections below are historical records of the service, commands, accounts and exports as they were on their dates. They do not describe the current code. References to the former two-account `accounts init` command, separate adult and child passwords or profiles, per-account language choices, read-only child access and earlier export formats are superseded by later changes. Current commands are `skill-trail access init` and `skill-trail access reset-password`; current code includes migrations 4 and 5 and export format version 3 with finish dates. Current procedures are in [ACCOUNT-OPERATIONS.md](ACCOUNT-OPERATIONS.md) and above in this document.

### 2026-12-22 — automated release setup completed

The operator completed the one-time [Automated release setup](#automated-release-setup) on 2026-12-22. This changed production IAM and GitHub protection only; it did not dispatch a release or rollback workflow.

- GitHub environment `production` has one required reviewer, the operator, and a custom deployment branch policy allowing only `main`. “Prevent self-review” is off because there is one GitHub account. The environment has no secrets or variables. Repository Actions variable `GCP_WORKLOAD_IDENTITY_PROVIDER` holds the provider's full resource name for `github-skill-trail`/`skill-trail-production`; it is a variable, not a secret.
- The IAM, Security Token Service and IAM Service Account Credentials APIs are enabled. The release service account `skill-trail-release@skill-trail-prod.iam.gserviceaccount.com`, global pool `github-skill-trail` and OIDC provider `skill-trail-production` are active. The provider restricts the GitHub issuer token to repository `divanchyshyn/skill-trail`, ref `refs/heads/main` and environment `production`.
- The release identity has the seven documented grants: `roles/iam.workloadIdentityUser` on the release account for the pool's environment-`production` principal set; `roles/artifactregistry.writer` on the `skill-trail` repository; `roles/run.developer` on the `skill-trail` service and `skill-trail-migrate` job; `roles/iam.serviceAccountUser` on the runtime account; `roles/secretmanager.viewer` on the database-secret metadata; and `roles/logging.viewer` at project scope. Policy readback found exactly these new bindings, with all pre-existing bindings preserved. No user-managed key was created, and the release identity has no Secret Manager Secret Accessor grant.
- Readback confirmed that the serving revision remains `skill-trail-00001-vv6` at 100% traffic, the service generation and configuration are unchanged, and the latest migration execution remains `skill-trail-migrate-f4xsw` from 2026-12-21. No job was executed and the database secret payload was not read.
- At setup completion, no release or rollback workflow run existed. The later first release attempt exercised the GitHub OIDC exchange, Google impersonation and image publication but was refused before candidate creation; see the dated deployment record below.

## Dated deployment records

### 2026-12-22 — first successful guarded production release

`Release to production` ([run 51170655716](https://github.com/divanchyshyn/skill-trail/actions/runs/51170655716)) completed successfully from `main` at `6f905ee66a6ca274a134454da8aa62c0ec4b6cee`. It used the green [CI run 51167554823](https://github.com/divanchyshyn/skill-trail/actions/runs/51167554823) for that exact commit and promoted its image artifact. The workflow applied migration 2 after schema confirmation, created and smoke-tested candidate revision `skill-trail-00002-los` with no production traffic, switched 100% of traffic from `skill-trail-00001-vv6`, and passed its canonical HTTPS, database-health, traffic and post-cutover error-log checks. No rollback was needed.

Earlier dispatches were refused before any schema write. The original run failed at the read-only migration-history check recorded below. After the CRLF fix merged as PR #19 at `6f905ee66a6ca274a134454da8aa62c0ec4b6cee`, default-input retries confirmed the history was consistent and stopped at the explicit pending-schema confirmation because migration 2 was pending. Before the final dispatch, the operator reported taking a manual Neon snapshot of branch `main` at `2026-12-22 21:09:44 UTC`; the workflow's non-secret snapshot reference was `main-2026-12-22T21:09:44Z-manual`. Migration 2 adds only nullable `updated_at` and `deleted_at` columns to `reading_records`; the previous revision's explicit SQL column lists remained compatible.

| Item | Recorded value |
| --- | --- |
| Google Cloud project / region | `skill-trail-prod` / `europe-north1` |
| Deployed commit | `6f905ee66a6ca274a134454da8aa62c0ec4b6cee` on `main`, after PR #19 |
| CI run | [51167554823](https://github.com/divanchyshyn/skill-trail/actions/runs/51167554823), with all five jobs successful |
| Published index digest | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@sha256:19411707adb318b5fa083713714fcc55149c54b66c7a53940ad70a301efe7db9` |
| Cloud Run revision image digest | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@sha256:ab08faf03dd6d095817aa5f0516c14c14446742bf52dc165651da33c4169d9c7` |
| Serving revision | `skill-trail-00002-los`, `Ready=True`, created `2026-12-22T21:12:47.861986Z`; 100% traffic |
| Previous serving revision | `skill-trail-00001-vv6` |
| Migration execution | `skill-trail-migrate-8cwk6`, created `2026-12-22T21:12:21.363023Z` and completed `2026-12-22T21:12:30.244204Z`; 1 succeeded, no failed task; `Migrations applied.` |
| Snapshot reference | Operator-reported manual Neon snapshot of branch `main` at `2026-12-22 21:09:44 UTC`; workflow reference `main-2026-12-22T21:09:44Z-manual` (the workflow cannot verify the snapshot) |
| Runtime settings | 1 vCPU, 512 MiB, concurrency 20, request timeout 60 seconds, minimum 0, maximum 1; runtime account `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com` |

A subsequent read-only `migrate-status` execution `skill-trail-migrate-klgz2` succeeded with no pending migrations and no consistency flags. The canonical page returned HTTP 200, `/api/health` returned `{"db":"up","ok":true}`, and the new revision had no error-level log entries in Cloud Logging during the 30-minute check. The migration job still passed the one-task, no-retry configuration check. No accounts were initialized and no real child data was entered.

### 2026-12-22 — first guarded release refused before migration

The first dispatch of `Release to production` ([run 51162972998](https://github.com/divanchyshyn/skill-trail/actions/runs/51162972998)) at `cdd68663010a1b2e1b6bce0ba2f372a41e943be1` passed CI preflight, environment approval, artifact download, image publication, service validation and migration-job configuration. It stopped at the read-only migration-status execution `skill-trail-migrate-cbdqd`, before any schema confirmation or migration.

`migrate-status` reported pending migration 2 (`reading corrections`) and `checksum_mismatches: [1]`. Migration 1 has no content change in Git. The first production database was migrated from the original Windows checkout, whose CRLF migration bytes produce a different SQLx SHA-384 checksum from the LF bytes checked out on the Linux CI runner. SQLx hashes the migration file bytes, so the workflow correctly refused to continue. No migration was applied, no candidate revision was created and production traffic remained 100% on `skill-trail-00001-vv6`. The migration job now points at the candidate digest because the release reconfigures it before its gate.

The fix pins `api/migrations/*.sql` to CRLF in `.gitattributes` and adds a `release-checks` regression test for the recorded migration checksum. It does not edit an applied migration, migration history or database contents.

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
