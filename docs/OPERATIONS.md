# Operations

How the live site runs, how to release and how to go back. Setting the site's password is separate: [ACCOUNT-OPERATIONS.md](ACCOUNT-OPERATIONS.md).

## The live site

<https://skilltrail.divanchyshyn.com/> runs the newest version listed in the [release history](#release-history). Merged changes are not live until they are released.

A backup is saved **every night at 03:00**; see [Backup and restore](#backup-and-restore). Always take a Neon snapshot before a migration.

| Part | Value |
| --- | --- |
| Google Cloud project | `skill-trail-prod`, region `europe-north1` (Finland) |
| Cloud Run service | `skill-trail`: 1 vCPU, 512 MiB, concurrency 20, 60 s timeout, minimum 0, **maximum 1**, port 8080 |
| Service variables | `PUBLIC_ORIGIN=https://skilltrail.divanchyshyn.com`, `RUST_LOG=info` |
| Migration job | `skill-trail-migrate`: one task, no retries |
| Images | Artifact Registry repository `skill-trail`, image `app` |
| Database | Neon project `Skill Trail`, free plan, `aws-eu-central-1` (Frankfurt), database `skill_trail` |
| Database address | Secret Manager secret `skill-trail-database-url`, stored in `europe-north1` only |
| Runs the site | `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com` |
| Runs releases | `skill-trail-release@skill-trail-prod.iam.gserviceaccount.com`, through GitHub, without a stored key |
| Backups | Private bucket `skill-trail-prod-backups` in `europe-north1`; job and timer `skill-trail-backup` |
| Runs backups | `skill-trail-backup@skill-trail-prod.iam.gserviceaccount.com` |
| Runs password jobs | `skill-trail-accounts@skill-trail-prod.iam.gserviceaccount.com` |
| Cost alert | `Skill Trail production guard`: 10 NOK. It warns; it does not stop spending |

Rules for production:

- Use the production Google account, never the one from the early hosting experiment. Do not write account addresses or billing IDs here.
- Agents never read the database address or any password. To change the address, the user adds a new secret version. If it leaks, rotate it in Neon.
- Keep the minimum at 0 and add no keep-warm traffic. Changing region or plan is the user's decision.
- Keep the last five working images, and check before deleting any.

## Release

A release starts only when the user asks for it. It takes about four minutes.

1. On GitHub, open **Actions → Release to production → Run workflow** on `main`, and approve it when asked.
2. If the release contains new migrations, this first run stops and lists them, with the database untouched. Check that the version now live still works with them, and take a snapshot in Neon. Then run the workflow again with `schema_change` set to `reviewed-with-snapshot` and the snapshot's name in `snapshot_reference`. That name is public.
3. Open the site and check it. Add a line to [Release history](#release-history).

What the workflow does: it takes the exact image that CI built and tested for the latest commit on `main`, applies confirmed migrations, starts the new version without visitors, checks it, then sends it all traffic. If a check fails, the old version stays or comes back, but **a migration is not undone**. It cannot tell whether a snapshot really exists, and it never signs in or writes data.

Once the [daily backup](#set-up-the-daily-backup) exists, the last step gives its job the new image. If only that step fails, the run is red but the new version is live: repeat the step by hand, as in step 5 of [Manual release](#manual-release).

The saved image expires after 14 days. If the workflow says it is missing, run CI again for that commit.

### How the access is set up

Done once, on 2026-12-22. The GitHub environment `production` allows only `main` and needs the user's approval. The repository variable `GCP_WORKLOAD_IDENTITY_PROVIDER` names the Google provider `skill-trail-production` in the pool `github-skill-trail`, which trusts only this repository, `main` and that environment. The release account can publish images, update the service and the migration job, act as the runtime account, read logs and see the database secret's metadata, but not its value. The full setup commands are in the [earlier version of this document](https://github.com/divanchyshyn/skill-trail/blob/156e96d39abee5f4063c212285366449f5b35530/docs/OPERATIONS.md#automated-release-setup).

## Rollback

Run **Actions → Roll back production traffic** with a revision from the [release history](#release-history) that works with the current database. It checks the revision, moves all traffic to it, and returns if the check fails. It does not change `main` or the database, so fix or revert the bad change in a pull request as well.

If the workflow is unavailable, set the values from [Manual release](#manual-release) and run:

```powershell
& $gcloud run revisions list --service=$env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT
$previousRevision = '<PREVIOUS_REVISION>'
& $gcloud run services update-traffic $env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT `
  --to-revisions="${previousRevision}=100"
```

Then check the site and `/api/health`.

To undo a migration, restore the Neon snapshot. This has not been practised, so make a plan first.

## Backup and restore

An export holds everything the family would miss, but not the password or deleted readings. `skill-trail backup` makes the file and `skill-trail restore` reads it back; [ARCHITECTURE.md](ARCHITECTURE.md#export) describes both. The **Export** button in the app gives the same file, for a copy of your own.

**State on 2026-12-25: set up; the first nightly run is on 26 December.** The timer was started once by hand and saved a file. A real backup was restored into an empty local copy, and a new backup of that copy was identical. Both kinds of failure opened an alert.

Still open:

- Step 5 of the [setup](#set-up-the-daily-backup). Until it is done, a release does not update the backup job. It runs the image of commit `3d4e7e7`, from the [release that stopped](#release-history). After a release, give it the new image by hand, as in step 5 of [Manual release](#manual-release).
- The steps for restoring the live site have not been practised.

### Check a backup

Download it to your own Downloads folder, never into this repository:

```powershell
& $gcloud storage cp "gs://skill-trail-prod-backups/<FILE>.zip" "$HOME\Downloads"
```

Restore it into an empty local copy with the command in the [README](../README.md#run-it-locally), and look at it in the app. This is safe and proves that the file is good.

### Restore the live site

Only when the user asks, and only into an empty database. **Nobody opens the site until step 4 is done:** it can start on the new, empty database at any moment, and what is entered on the old one is lost.

1. Keep the damaged database. In Neon, the user creates a new, empty one in Frankfurt and adds its address as a new version of the secret `skill-trail-database-url`.
2. Run the migration job, then set the password with [ACCOUNT-OPERATIONS.md](ACCOUNT-OPERATIONS.md).
3. Pick a file and restore it with the backup job, using the values from [Manual release](#manual-release):

   ```powershell
   & $gcloud storage ls gs://skill-trail-prod-backups
   & $gcloud run jobs execute skill-trail-backup `
     --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --wait `
     --args='restore,/backups/<FILE>.zip'
   ```

   The log must say `Restored … books and … readings`. If it refuses because the database is not empty, create another empty one and start again at step 1.
4. Wait 20 minutes without opening the site, so that its old instance stops. The next visit starts one with the new address. Check the books and the newest readings.

### Set up the daily backup

The user agreed to this on 2026-12-25. Steps 1 to 4 were done that day and stay here as a record: do not run them again.

Every night at 03:00 Cloud Scheduler starts the Cloud Run job `skill-trail-backup`. It writes one file to a private bucket in Finland. Files are never deleted automatically; a deleted file can be brought back for 90 days. An account of its own does this, so the site itself cannot touch the backups. A run that fails or cannot start sends an email.

Expected cost: less than 1 øre a month for storage; the rest is within the free limits. Google plans to charge for alerts from September 2027 at the earliest, about 7 kroner a month for these two. Decide then whether to keep them.

Set the values from [Manual release](#manual-release). Stay in one window, run **one command at a time** and stop at the first error.

**1. The bucket and the account.** All steps need these values:

```powershell
$bucket = 'skill-trail-prod-backups'
$backupJob = 'skill-trail-backup'
$backupSa = 'skill-trail-backup@skill-trail-prod.iam.gserviceaccount.com'
$releaseSa = 'skill-trail-release@skill-trail-prod.iam.gserviceaccount.com'
$common = "--project=$env:ST_GCP_PROJECT"
```

```powershell
& $gcloud services enable storage.googleapis.com cloudscheduler.googleapis.com monitoring.googleapis.com $common
& $gcloud storage buckets create "gs://$bucket" $common --location=$env:ST_GCP_REGION `
  --uniform-bucket-level-access --public-access-prevention --soft-delete-duration=90d
& $gcloud iam service-accounts create skill-trail-backup $common --display-name='Skill Trail backups'
& $gcloud storage buckets add-iam-policy-binding "gs://$bucket" `
  --member="serviceAccount:$backupSa" --role=roles/storage.objectUser
& $gcloud secrets add-iam-policy-binding skill-trail-database-url $common `
  --member="serviceAccount:$backupSa" --role=roles/secretmanager.secretAccessor
```

**2. The job,** with the image that is live now. Streaming writes are off so that a failed upload is reported to the program. The list must show one file at the end.

```powershell
& $gcloud run services describe $env:ST_SERVICE $common --region=$env:ST_GCP_REGION `
  --format='table(status.traffic[].revisionName,status.traffic[].percent)'
$revision = '<the revision with 100 percent>'
$image = (& $gcloud run revisions describe $revision $common --region=$env:ST_GCP_REGION `
  --format='value(status.imageDigest)').Trim()
& $gcloud run jobs deploy $backupJob $common --region=$env:ST_GCP_REGION `
  --image=$image --command=/usr/local/bin/skill-trail --args='backup,/backups' `
  --tasks=1 --parallelism=1 --max-retries=1 --task-timeout=300s --cpu=1 --memory=512Mi `
  --service-account=$backupSa --set-secrets='DATABASE_URL=skill-trail-database-url:latest' `
  --add-volume="mount-path=/backups,type=cloud-storage,bucket=$bucket,mount-options=uid=10001;enable-streaming-writes=false"
& $gcloud run jobs execute $backupJob $common --region=$env:ST_GCP_REGION --wait
& $gcloud storage ls -l "gs://$bucket"
```

**3. The email.** The address stays out of this repository. `$channel` must not be empty.

```powershell
$email = Read-Host 'Email address for backup warnings'
$channel = (& $gcloud beta monitoring channels create $common --display-name='Backup warnings' `
  --type=email --channel-labels="email_address=$email" --format='value(name)').Trim()
Write-Output $channel
Set-Content "$env:TEMP\backup-alert.json" -Encoding ascii @'
{
  "displayName": "Skill Trail backup failed",
  "documentation": {"content": "The daily backup did not work. See Backup and restore in docs/OPERATIONS.md.", "mimeType": "text/markdown"},
  "combiner": "OR",
  "alertStrategy": {"autoClose": "3600s"},
  "conditions": [
    {
      "displayName": "The backup job failed",
      "conditionThreshold": {
        "filter": "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"skill-trail-backup\" AND metric.type=\"run.googleapis.com/job/completed_execution_count\" AND metric.labels.result=\"failed\"",
        "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_SUM"}],
        "comparison": "COMPARISON_GT", "thresholdValue": 0, "duration": "0s"
      }
    },
    {
      "displayName": "The backup job could not be started",
      "conditionThreshold": {
        "filter": "resource.type=\"cloud_scheduler_job\" AND resource.labels.job_id=\"skill-trail-backup\" AND metric.type=\"logging.googleapis.com/log_entry_count\" AND metric.labels.severity=\"ERROR\"",
        "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_SUM"}],
        "comparison": "COMPARISON_GT", "thresholdValue": 0, "duration": "0s"
      }
    }
  ]
}
'@
& $gcloud monitoring policies create $common --notification-channels=$channel `
  --policy-from-file="$env:TEMP\backup-alert.json"
```

Make the job fail on purpose. The email must arrive within about 15 minutes:

```powershell
& $gcloud run jobs execute $backupJob $common --region=$env:ST_GCP_REGION --wait --args='backup,/missing'
```

**4. The schedule.** Cloud Scheduler does not exist in Finland. Belgium only holds the timetable, no family data.

```powershell
& $gcloud scheduler jobs create http $backupJob $common --location=europe-west1 `
  --schedule='0 3 * * *' --time-zone='Europe/Oslo' --max-retry-attempts=3 `
  --uri="https://run.googleapis.com/v2/projects/$env:ST_GCP_PROJECT/locations/$env:ST_GCP_REGION/jobs/${backupJob}:run" `
  --http-method=POST --oauth-service-account-email=$backupSa
& $gcloud scheduler jobs run $backupJob $common --location=europe-west1
```

A new timer needs about two minutes before a start does anything. The first start must be refused, because the permission is still missing, and the second kind of email must arrive. Then give the permission, wait two minutes and start it again. A new file must appear within a few minutes:

```powershell
& $gcloud run jobs add-iam-policy-binding $backupJob $common --region=$env:ST_GCP_REGION `
  --member="serviceAccount:$backupSa" --role=roles/run.invoker
& $gcloud scheduler jobs run $backupJob $common --location=europe-west1
& $gcloud storage ls -l "gs://$bucket"
```

**5. Keep it current.** Each release must give the job the new image, or new kinds of data would be missing from the backups:

```powershell
& $gcloud run jobs add-iam-policy-binding $backupJob $common --region=$env:ST_GCP_REGION `
  --member="serviceAccount:$releaseSa" --role=roles/run.developer
& $gcloud iam service-accounts add-iam-policy-binding $backupSa $common `
  --member="serviceAccount:$releaseSa" --role=roles/iam.serviceAccountUser
gh variable set BACKUP_JOB_READY --body true
```

**6. Finish.** Correct the state above, and replace these steps with a link to this version.

No email is sent if someone pauses the schedule or the whole project stops. Look now and then whether the newest file is from last night.

## Manual release

Only for an emergency, when the workflow cannot run and the user has asked for a release. It skips the workflow's checks. Start from a clean checkout of a commit on `main` that passed CI, and stay in one PowerShell window.

**Set the values** and confirm the account and project with the user:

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

If a sign-in is needed, the user does it in their own browser. Stop if any command below fails.

**1. Build and push the image:**

```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$image = "$env:ST_GCP_REGION-docker.pkg.dev/$env:ST_GCP_PROJECT/$env:ST_ARTIFACT_REPO/app:$stamp"
& $gcloud auth configure-docker "$env:ST_GCP_REGION-docker.pkg.dev" --quiet
docker build --target runtime -t $image .
docker push $image
Write-Output $image
```

**2. Run the migrations.** Take a Neon snapshot first if there are new ones.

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

Confirm one succeeded task, none failed, and the line `Migrations applied.` If it failed, find out why before doing anything else; do not simply run it again.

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

**3. Deploy:**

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

**4. Check** that the page loads, the database is up, the logs show no errors, and the limits match the table above:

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

**5. Give the backup job the same image,** once it exists. Otherwise new kinds of data would be missing from the backups:

```powershell
& $gcloud run jobs update skill-trail-backup `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --image=$image --quiet
```

## Domain

The domain is a Cloud Run domain mapping, with four A and four AAAA records and one verification TXT record at Cloudflare. Google renews the certificate. Keep the address records **DNS only**, because renewal behind Cloudflare's proxy is untested, and keep the TXT record. Leave the other DNS records alone.

```powershell
$m = (& gcloud beta run domain-mappings describe --domain=skilltrail.divanchyshyn.com `
  --region=europe-north1 --project=skill-trail-prod --format=json) | ConvertFrom-Json
$m.status.conditions | Select-Object type,status,reason,message
```

If a mapping is reported as "already in use elsewhere", stop and ask the user. Never replace a working mapping.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `gcloud` is not recognized | Use the first two lines of the block under [Manual release](#manual-release) |
| `docker push` cannot find `docker-credential-gcloud` | Same fix, before `gcloud auth configure-docker` |
| Wrong Google account | Stop. Sign in with the production account before touching anything |
| Log warning about `channel_binding` | Harmless. Do not turn off TLS |
| `CertificatePending` on the domain | Check that all eight address records are right and DNS only, then wait |
| HTTPS breaks after turning on Cloudflare's proxy | Set the records back to DNS only |
| `migrate-status` reports a checksum mismatch | Compare line endings: these files must be CRLF. Never edit an applied migration or its history |

If `gcloud beta run domain-mappings` says the command group is missing:

```powershell
$py = & $gcloud components copy-bundled-python
$env:CLOUDSDK_PYTHON = ($py | Select-Object -Last 1).Trim()
& $gcloud components install beta --quiet
```

## Release history

| Date | Commit | Revision | Migrations | Workflow run |
| --- | --- | --- | --- | --- |
| 2026-12-23 | `156e96d` | `skill-trail-00011-wez` | 4 and 5 | [51317561323](https://github.com/divanchyshyn/skill-trail/actions/runs/51317561323) |
| 2026-12-23 | `3d15169` | `skill-trail-00008-dil` | none | [51304541371](https://github.com/divanchyshyn/skill-trail/actions/runs/51304541371) |
| 2026-12-23 | `e2acf77` | `skill-trail-00005-siz` | 3 | [51297406093](https://github.com/divanchyshyn/skill-trail/actions/runs/51297406093) |
| 2026-12-22 | `6f905ee` | `skill-trail-00002-los` | 2 | [51170655716](https://github.com/divanchyshyn/skill-trail/actions/runs/51170655716) |
| 2026-12-21 | `952fff5` | `skill-trail-00001-vv6` | 1 | manual |

On 2026-12-25 a release of `3d4e7e7` ([51854543442](https://github.com/divanchyshyn/skill-trail/actions/runs/51854543442)) applied **migration 6** and then stopped, because `main` had changed meanwhile. The live version stayed `skill-trail-00011-wez`, which works with that migration.

Migration 4 replaced the old accounts with one shared password, so **revisions before `skill-trail-00011-wez` cannot be used for rollback**. Detailed records of the first releases and the domain setup are in the [earlier version of this document](https://github.com/divanchyshyn/skill-trail/blob/156e96d39abee5f4063c212285366449f5b35530/docs/OPERATIONS.md#dated-deployment-records).
