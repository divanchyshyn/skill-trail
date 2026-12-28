# Operations

How the live site runs, how to release, how to go back, how to switch the site off, and how to set up the administrator's account.

## The live site

<https://skilltrail.divanchyshyn.com/> runs the newest version listed in the [release history](#release-history). Merged changes are not live until they are released.

A backup is saved **every night at 03:00**; see [Backup and restore](#backup-and-restore). Always take a Neon snapshot before a migration.

| Part | Value |
| --- | --- |
| Google Cloud project | `skill-trail-prod`, region `europe-north1` (Finland) |
| Cloud Run service | `skill-trail`: 1 vCPU, 512 MiB, concurrency 20, 60 s timeout, minimum 0, **maximum 1**, port 8080 |
| Service variables | `PUBLIC_ORIGIN=https://skilltrail.divanchyshyn.com`, `RUST_LOG=info`, and `CONTACT`: the name and address on the privacy page. Do not write them here |
| Migration job | `skill-trail-migrate`: one task, no retries |
| Images | Artifact Registry repository `skill-trail`, image `app` |
| Database | Neon project `Skill Trail`, free plan, `aws-eu-central-1` (Frankfurt), database `skill_trail` |
| Database address | Secret Manager secret `skill-trail-database-url`, stored in `europe-north1` only |
| Email | [Lettermint](#email), as `no-reply@mail.divanchyshyn.com`; its token is the secret `skill-trail-mail-token`, stored in `europe-north1` only |
| Runs the site | `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com` |
| Runs releases | `skill-trail-release@skill-trail-prod.iam.gserviceaccount.com`, through GitHub, without a stored key |
| Backups | Private bucket `skill-trail-prod-backups` in `europe-north1`; job and timer `skill-trail-backup` |
| Runs backups | `skill-trail-backup@skill-trail-prod.iam.gserviceaccount.com` |
| Runs password jobs | `skill-trail-accounts@skill-trail-prod.iam.gserviceaccount.com` |
| Logs | Kept for 30 days in the log bucket `skill-trail-logs` in Finland. The rule `_Default` sends them there; Google's own bucket has no fixed place. Changes to the project itself stay with Google, as in every project |
| Cost alert | `Skill Trail production guard`: 10 NOK. It warns; it does not stop spending |

Rules for production:

- Use the production Google account, never the one from the early hosting experiment. Do not write account addresses or billing IDs here.
- Agents never read the database address, the email token or any password. To change one of the first two, the user adds a new secret version. If it leaks, rotate it in Neon or Lettermint.
- Keep the minimum at 0 and add no keep-warm traffic. Changing region or plan is the user's decision.
- Keep the last five working images, and check before deleting any. Also keep the one of `skill-trail-00041-ceq` while there are Neon snapshots from before 2026-12-28; [Release history](#release-history) says why.

## Release

A release starts only when the user asks for it. It takes about four minutes.

**From the moment a release starts until it has finished, nobody merges anything into `main`.** Tell the other sessions before you start and when it is done. If `main` changes, the release stops, and a migration may already have been applied.

1. On GitHub, open **Actions → Release to production → Run workflow** on `main`, and approve it when asked.
2. If the release contains new migrations, this first run stops and lists them, with the database untouched. Check that the version now live still works with them, and take a snapshot in Neon. Then run the workflow again with `schema_change` set to `reviewed-with-snapshot` and the snapshot's name in `snapshot_reference`. That name is public. The free plan has room for one snapshot, so delete the one before. **Delete each within 90 days**: it also holds accounts that are deleted later, and the privacy page promises that they are gone by then.
3. Open the site and check it. Add a line to [Release history](#release-history).

What the workflow does: it takes the exact image that CI built and tested for the latest commit on `main`, applies confirmed migrations, starts the new version without visitors, checks it, then sends it all traffic. If a check fails, the old version stays or comes back, but **a migration is not undone**. It cannot tell whether a snapshot really exists, and it never signs in or writes data.

The last step gives the [backup job](#how-the-daily-backup-works) the new image. If only that step fails, the run is red but the new version is live: repeat the step by hand, as in step 5 of [Manual release](#manual-release).

The saved image expires after 14 days. If the workflow says it is missing, run CI again for that commit.

### How the access is set up

Done once, on 2026-12-22. The GitHub environment `production` allows only `main` and needs the user's approval. The repository variable `GCP_WORKLOAD_IDENTITY_PROVIDER` names the Google provider `skill-trail-production` in the pool `github-skill-trail`, which trusts only this repository, `main` and that environment. The release account can publish images, update the service and the migration job, act as the runtime account, read the logs of the project and of `skill-trail-logs`, and see the database secret's metadata, but not its value. The full setup commands are in the [earlier version of this document](https://github.com/divanchyshyn/skill-trail/blob/156e96d39abee5f4063c212285366449f5b35530/docs/OPERATIONS.md#automated-release-setup).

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

## When the database has used up its month

Neon gives 100 hours a month for free, counted for its size 1. At the smallest size, 0.25, that is 400 hours; the database falls asleep after five minutes without a question. A month has more hours than that, so somebody who asks for something every few minutes, day and night, can use them all up. Nobody needs an account for that. Then the site answers with errors until the next month begins, and nothing is lost.

Look at the hours in the Neon project now and then. If they run out, wait for the new month; a paid plan is the user's decision. Under the settings of the compute, keep the largest size at 0.25, or the hours go up to eight times as fast.

## Switch the site off

When strangers keep the site busy and it costs money, or when something is badly wrong. Nobody can use the app until it is switched on again, but nothing is lost: finished pages wait on the devices. Set the values from [Manual release](#manual-release) first.

```powershell
& $gcloud run services update $env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --scaling=0
```

Check that the site no longer answers. To switch it on again, use the same command with `--scaling=auto`, and open the site. The nightly backup is separate and keeps running.

This is how [Google describes it](https://docs.cloud.google.com/run/docs/managing/services). **It has not been tried on the live site yet.**

The app itself also limits what visitors can load; [ARCHITECTURE.md](ARCHITECTURE.md#login-and-security) has the numbers. When files are refused with `closed_for_today`, the day's 2 GB are used up. Devices that are signed in go on as usual, and it ends by itself at midnight.

## Set up or reset the administrator's account

Only when the user asks, and never as a test. Nobody but the user sees the email address and the password. They type both into their own window; they travel in a secret that exists for a few minutes, and a job with the image that is already live reads it. Nothing is built or deployed.

There are two commands. `init` makes the administrator's account in an empty database and refuses any other. `reset` gives the administrator a new address and password and signs their devices out; the records and the language stay. It also removes the authenticator app, so it is the way back in when the phone is lost. During a [restore](#restore-the-live-site), nobody signs in until the restore is finished.

**1. The agent prepares.** Set the values from [Manual release](#manual-release) first, and stay in one window.

```powershell
$mode = 'reset'   # or 'init', in an empty database
$name = 'skill-trail-access'
$accountsSa = 'skill-trail-accounts@skill-trail-prod.iam.gserviceaccount.com'
$common = "--project=$env:ST_GCP_PROJECT"
$region = "--region=$env:ST_GCP_REGION"
$service = & $gcloud run services describe $env:ST_SERVICE $common $region --format=json | Out-String | ConvertFrom-Json
$live = @($service.status.traffic | Where-Object { $_.percent -eq 100 })
if ($live.Count -ne 1) { throw 'There is not exactly one live revision.' }
$image = (& $gcloud run revisions describe $live[0].revisionName $common $region --format='value(status.imageDigest)' | Out-String).Trim()
if ($image -notmatch '@sha256:[0-9a-f]{64}$') { throw 'The live image was not found.' }
Write-Output "$($live[0].revisionName)`n$image"
```

The revision must be in the [release history](#release-history).

**2. The user types the address and the password** in a PowerShell window of their own. The password needs 15 to 256 characters on one line; a few words are enough. Well-known ones are refused.

```powershell
$gcloud = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
$file = Join-Path $env:TEMP "skill-trail-$([guid]::NewGuid()).txt"
try {
    $email = Read-Host 'Email address'
    $first, $second = 'New password', 'The same again' | ForEach-Object {
        [Net.NetworkCredential]::new('', (Read-Host $_ -AsSecureString)).Password
    }
    if ($first -cne $second) { throw 'The two are not the same. Nothing was changed.' }
    if ($first.Length -lt 15) { throw 'It is too short. Nothing was changed.' }
    [IO.File]::WriteAllText($file, "$email`n$first")
    & $gcloud secrets create skill-trail-access --data-file=$file `
      --replication-policy=user-managed --locations=europe-north1 --project=skill-trail-prod
} finally {
    Remove-Item $file -Force -ErrorAction SilentlyContinue
    Remove-Variable email, first, second -ErrorAction SilentlyContinue
}
```

It must say `Created version [1] of the secret`. If it says that the secret already exists, something was left behind: do step 4, then start again.

**3. The agent runs the job, once.** Only the account for password jobs may read the new secret. That account has no key and no role in the project, and can otherwise read only the database address; [how it was set up](https://github.com/divanchyshyn/skill-trail/blob/bb2394800599fb7aa4cbc155870222e33d92c405/docs/ACCOUNT-OPERATIONS.md) is in the history.

```powershell
& $gcloud secrets add-iam-policy-binding $name $common `
  --member="serviceAccount:$accountsSa" --role=roles/secretmanager.secretAccessor
if ($LASTEXITCODE -ne 0) { throw 'Go to step 4.' }
$command = "exec skill-trail admin $mode --stdin < /mnt/access/account"
& $gcloud run jobs create $name $common $region `
  --image=$image --command=/bin/sh "--args=-c,$command" `
  --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=300s --cpu=1 --memory=512Mi `
  --service-account=$accountsSa `
  "--set-secrets=DATABASE_URL=skill-trail-database-url:latest,/mnt/access/account=${name}:1"
if ($LASTEXITCODE -ne 0) { throw 'Go to step 4.' }
& $gcloud run jobs execute $name $common $region --wait
& $gcloud run jobs logs read $name $common $region --limit=20
```

The run must end with `has successfully completed`, and the log must have a line **with the time of this run**:

- `reset`: `The administrator has a new address and password, is signed out everywhere and has no authenticator app any more. …`
- `init`: `Created the administrator's account.`

The log also shows earlier runs of the same day. If one of the two is missing, do not run the job again: the change may have been made just before it stopped. Do step 4 and let the user try to sign in. If that does not work, start again from step 1.

**4. Clean up, whatever happened.** Deleting the secret destroys the address and the password in it. The first command shows whether the job is still running; if so, stop it with `& $gcloud run jobs executions cancel <NAME> $common $region`.

```powershell
& $gcloud run jobs executions list --job=$name $common $region
& $gcloud secrets delete $name $common --quiet
& $gcloud run jobs delete $name $common $region --quiet
& $gcloud secrets list $common --filter="name~$name" --format='value(name)'
& $gcloud run jobs list $common $region --filter="metadata.name=$name" --format='value(metadata.name)'
```

The last two commands must show nothing. Then the user signs in with the new address and password. After `init` and `reset` they add the authenticator app right away, under Settings, Other accounts: until then the password alone is enough to do that.

## Backup and restore

A backup holds the records and email addresses of all accounts, but no passwords and no deleted readings. `skill-trail backup` makes the file and `skill-trail restore` reads it back; [ARCHITECTURE.md](ARCHITECTURE.md#export) describes both. The **Export** button in the app gives the records of one account, for a copy of your own; it can be restored too.

**State on 2026-12-26: running every night.** The first nightly run saved its file at 03:00 with the released version. A real backup was restored into an empty local copy, and a new backup of that copy was identical. Both kinds of failure were caused on purpose, and both emails arrived. The steps for restoring the live site have not been practised.

### Check a backup

Download it to your own Downloads folder, never into this repository:

```powershell
& $gcloud storage cp "gs://skill-trail-prod-backups/<FILE>.zip" "$HOME\Downloads"
```

Restore it into an empty local copy with the command in the [README](../README.md#run-it-locally), and look at it in the app. This is safe and proves that the file is good.

### Restore the live site

Only when the user asks, and only into an empty database. **Nobody opens the site until step 4 is done:** it can start on the new, empty database at any moment, and what is entered on the old one is lost.

1. Keep the damaged database. In Neon, the user creates a new, empty one in Frankfurt and adds its address, copied with **Connection pooling** switched off, as a new version of the secret `skill-trail-database-url`.
2. Run the migration job, then [set up the administrator's account](#set-up-or-reset-the-administrators-account) with `init`.
3. Pick a file and restore it with the backup job, using the values from [Manual release](#manual-release):

   ```powershell
   & $gcloud storage ls gs://skill-trail-prod-backups
   & $gcloud run jobs execute skill-trail-backup `
     --project=$env:ST_GCP_PROJECT --region=$env:ST_GCP_REGION --wait `
     --args='restore,/backups/<FILE>.zip'
   ```

   The log must say `Restored. Accounts: …, books: …, covers: …, readings: …, parts: …`. If it refuses because the database is not empty, create another empty one and start again at step 1.
4. Wait 20 minutes without opening the site, so that its old instance stops. The next visit starts one with the new address. Check the books and the newest readings, and [add the authenticator app](#set-up-or-reset-the-administrators-account) again.

A backup has no passwords, so after this only the administrator can sign in. An account that was deleted after the backup was made is back; delete it again.

### Practise a restore

**Not done yet; it needs the user's yes.** It proves that the live version can restore a file from the bucket into a new Neon database, using an address that the user has pasted in. The database, the secret and the job are separate and all called `restore-practice`. The live site keeps running, and the job can only read the backups.

It takes about 20 minutes, about 10 of them for the user, and should cost nothing. It does not practise switching the live address, choosing the password or restarting the site. The restore commands were tried in the release image with made-up data; the Google Cloud and Neon steps have not been run yet.

**1. The agent prepares** an empty secret that only the backup account can read. Set the values from [Manual release](#manual-release) first, and stay in one window.

```powershell
$practice = 'restore-practice'
$backupSa = 'skill-trail-backup@skill-trail-prod.iam.gserviceaccount.com'
$common = "--project=$env:ST_GCP_PROJECT"
$region = "--region=$env:ST_GCP_REGION"
& $gcloud secrets create $practice $common --replication-policy=user-managed --locations=$env:ST_GCP_REGION
& $gcloud secrets add-iam-policy-binding $practice $common `
  --member="serviceAccount:$backupSa" --role=roles/secretmanager.secretAccessor
$liveBefore = @(& $gcloud secrets versions list skill-trail-database-url $common --format='value(name)').Count
Write-Output "Versions of the live address: $liveBefore"
```

**2. The user makes the database and pastes its address.** The address contains a password, so it never goes into chat.

1. In [Neon](https://console.neon.tech), create a new project with the name `restore-practice`, Postgres 17 and the region Frankfurt (AWS Europe Central 1).
2. Choose **Connect**, switch **Connection pooling** off and copy the connection string.
3. In Google Cloud, open [Secret Manager](https://console.cloud.google.com/security/secret-manager?project=skill-trail-prod) and then `restore-practice`. **Not `skill-trail-database-url`: that is the live one.** Choose **New version**, paste the address and save.

**3. The agent restores the newest backup** and makes a new backup of the result inside the job. The account is made up and its password is random and thrown away. If the live address was pasted by mistake, the first command refuses, because that database already has records.

```powershell
$liveAfter = @(& $gcloud secrets versions list skill-trail-database-url $common --format='value(name)').Count
if ($liveAfter -ne $liveBefore) { throw 'The live address was changed. Stop and read below.' }
$file = (& $gcloud storage ls gs://skill-trail-prod-backups | Sort-Object | Select-Object -Last 1).Trim().Split('/')[-1]
$image = (& $gcloud run jobs describe skill-trail-backup $common $region `
  --format='value(spec.template.spec.template.spec.containers[0].image)').Trim()
Write-Output "$file`n$image"
$steps = "set -e; echo practice@example.test > /tmp/account; head -c 24 /dev/urandom | base64 >> /tmp/account; skill-trail admin init --stdin < /tmp/account; skill-trail restore /backups/$file; mkdir /tmp/again; skill-trail backup /tmp/again"
& $gcloud run jobs create $practice $common $region `
  --image=$image --command=/bin/sh "--args=-c,$steps" `
  --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=300s --cpu=1 --memory=512Mi `
  --service-account=$backupSa --set-secrets="DATABASE_URL=${practice}:latest" `
  --add-volume='mount-path=/backups,type=cloud-storage,bucket=skill-trail-prod-backups,readonly=true,mount-options=uid=10001'
& $gcloud run jobs execute $practice $common $region --wait
& $gcloud run jobs logs read $practice $common $region --limit=20
```

The log must say `Created the administrator's account.`, `Restored. Accounts: …, books: …, covers: …, readings: …, parts: …` and `Backup saved and checked`. Compare the numbers with the app. If it stops halfway, do step 4 and start again: a second try needs a new, empty database.

If the live address was changed, nobody opens the site. The user copies the address of the Neon project `Skill Trail` and adds it to `skill-trail-database-url` as the newest version.

**4. Clean up.** The practice database holds real readings, so do this the same day.

```powershell
& $gcloud run jobs delete $practice $common $region --quiet
& $gcloud secrets delete $practice $common --quiet
```

The user deletes the project `restore-practice` in Neon, in its settings. **The live one is called `Skill Trail`.** Then write the date and the time it took here.

### How the daily backup works

Every night at 03:00 Cloud Scheduler starts the Cloud Run job `skill-trail-backup`. It writes one file to a private bucket in Finland. A file is deleted after 60 days and can be brought back for 30 more. Then it is gone, as the privacy page promises, so change the text there if you change this. An account of its own does this, so the site itself cannot touch the backups. Each release gives the job the new image. The timetable itself is kept in Belgium (`europe-west1`), because Finland does not offer it; it holds no family data.

A run that fails or cannot start sends an email. A second email, "Alert recovered", follows after some minutes. It only means that no new failure came in, **not that a backup was saved**: start the job again or check the newest file. No email is sent if someone pauses the schedule or the whole project stops. Look now and then whether the newest file is from last night:

```powershell
& $gcloud storage ls -l gs://skill-trail-prod-backups
```

Expected cost: a few øre a month for storage, growing slowly because every file holds all the covers again; the rest is within the free limits. Google plans to charge for alerts from September 2027 at the earliest, about 7 kroner a month for these two. Decide then whether to keep them.

The exact setup commands are in the [earlier version of this document](https://github.com/divanchyshyn/skill-trail/blob/cae993cf6e1f1e2c53323df86be5e7315435d540/docs/OPERATIONS.md#set-up-the-daily-backup).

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
  --set-secrets='DATABASE_URL=skill-trail-database-url:latest,MAIL_TOKEN=skill-trail-mail-token:latest' `
  --update-env-vars="PUBLIC_ORIGIN=https://$env:ST_DOMAIN,RUST_LOG=info" --quiet

$revision = (& $gcloud run services describe $env:ST_SERVICE --region=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT --format='value(status.latestCreatedRevisionName)' | Select-Object -Last 1).Trim()
& $gcloud run services update-traffic $env:ST_SERVICE --region=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT --to-revisions="${revision}=100"
$serviceUrl = (& $gcloud run services describe $env:ST_SERVICE --region=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT --format='value(status.url)' | Select-Object -Last 1).Trim()
Write-Output "$revision`n$serviceUrl"
```

The traffic always belongs to one named revision, so a new one has no visitors before the second command.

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

**5. Give the backup job the same image.** Otherwise new kinds of data would be missing from the backups:

```powershell
& $gcloud run jobs update skill-trail-backup `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT --image=$image --quiet
```

## Email

The app sends its links and notices through [Lettermint](https://lettermint.co/), on the free plan: 300 emails a month, kept there for 28 days, in the EU only. Leave tracking of opened emails and links off if the plan ever offers it. The user has the account, with one project and one token. Until Lettermint has approved a new account, it sends to its own members only.

The project sends as `mail.divanchyshyn.com`. Cloudflare has the records for that, all **DNS only**: two CNAME records for DKIM, the CNAME record `lm-bounces.mail` and a TXT record for DMARC. Lettermint shows what belongs in them under **Domains**.

If no emails arrive, look for `was not sent` in the logs. The reason is there, without the address. Without the token the app works, but sends nothing.

**To set it up**, set the values from [Manual release](#manual-release) first. The agent makes an empty secret that the site can read:

```powershell
& $gcloud secrets create skill-trail-mail-token --project=$env:ST_GCP_PROJECT `
  --replication-policy=user-managed --locations=$env:ST_GCP_REGION
& $gcloud secrets add-iam-policy-binding skill-trail-mail-token --project=$env:ST_GCP_PROJECT `
  --member="serviceAccount:$runtimeSa" --role=roles/secretmanager.secretAccessor
```

The user makes a token in the Lettermint project under **API tokens** and pastes it into the secret in [Secret Manager](https://console.cloud.google.com/security/secret-manager?project=skill-trail-prod) with **New version**. Then the site is told where it is:

```powershell
& $gcloud run services update $env:ST_SERVICE --region=$env:ST_GCP_REGION `
  --project=$env:ST_GCP_PROJECT '--update-secrets=MAIL_TOKEN=skill-trail-mail-token:latest'
```

**To change the token**, the user makes a new one and adds it as the next version. The site reads it when it starts, so wait 20 minutes without opening it. Ask for a new password there, and delete the old token at Lettermint when the email has come.

## The contact on the privacy page

The public address is on the main domain. Cloudflare Email Routing forwards it to the user's own inbox, which is not public.

It comes from the variable `CONTACT`. The user types it, with a space before the `<`:

```powershell
$contact = Read-Host 'Name <address>'
& $gcloud run services update $env:ST_SERVICE `
  --region=$env:ST_GCP_REGION --project=$env:ST_GCP_PROJECT "--update-env-vars=^|^CONTACT=$contact"
```

Both `update` commands make a revision without visitors, and the next release brings the change live. **A release needs both values and stops before it changes anything if one is missing.** To bring a new contact live at once, move the traffic to that revision as under [Rollback](#rollback), but only if the last release went well and nothing was rolled back since: the new revision has the version that was deployed last.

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
| 2026-12-28 | `d8d9cd2` | `skill-trail-00046-lis` | 11, 12 and 13 | [52380446528](https://github.com/divanchyshyn/skill-trail/actions/runs/52380446528) |
| 2026-12-27 | `b5d9274` | `skill-trail-00041-ceq` | 9 and 10 | [52152023739](https://github.com/divanchyshyn/skill-trail/actions/runs/52152023739) |
| 2026-12-27 | `fb88f7f` | `skill-trail-00038-kid` | none | [52094521481](https://github.com/divanchyshyn/skill-trail/actions/runs/52094521481) |
| 2026-12-27 | `a2783c9` | `skill-trail-00035-cov` | none | [52026912967](https://github.com/divanchyshyn/skill-trail/actions/runs/52026912967) |
| 2026-12-27 | `f9b4751` | `skill-trail-00032-var` | none | [52025959420](https://github.com/divanchyshyn/skill-trail/actions/runs/52025959420) |
| 2026-12-26 | `60b7dcc` | `skill-trail-00029-nid` | none | [52019709251](https://github.com/divanchyshyn/skill-trail/actions/runs/52019709251) |
| 2026-12-26 | `6da88a4` | `skill-trail-00026-xac` | 8 | [51998054704](https://github.com/divanchyshyn/skill-trail/actions/runs/51998054704) |
| 2026-12-26 | `8425bba` | `skill-trail-00023-mac` | 7 | [51984113338](https://github.com/divanchyshyn/skill-trail/actions/runs/51984113338) |
| 2026-12-26 | `467065a` | `skill-trail-00020-mub` | none | [51973117455](https://github.com/divanchyshyn/skill-trail/actions/runs/51973117455) |
| 2026-12-25 | `7282e5f` | `skill-trail-00017-vib` | none | [51860055907](https://github.com/divanchyshyn/skill-trail/actions/runs/51860055907) |
| 2026-12-25 | `89f7235` | `skill-trail-00014-hab` | none | [51856411753](https://github.com/divanchyshyn/skill-trail/actions/runs/51856411753) |
| 2026-12-23 | `156e96d` | `skill-trail-00011-wez` | 4 and 5 | [51317561323](https://github.com/divanchyshyn/skill-trail/actions/runs/51317561323) |
| 2026-12-23 | `3d15169` | `skill-trail-00008-dil` | none | [51304541371](https://github.com/divanchyshyn/skill-trail/actions/runs/51304541371) |
| 2026-12-23 | `e2acf77` | `skill-trail-00005-siz` | 3 | [51297406093](https://github.com/divanchyshyn/skill-trail/actions/runs/51297406093) |
| 2026-12-22 | `6f905ee` | `skill-trail-00002-los` | 2 | [51170655716](https://github.com/divanchyshyn/skill-trail/actions/runs/51170655716) |
| 2026-12-21 | `952fff5` | `skill-trail-00001-vv6` | 1 | manual |

On 2026-12-25 a release of `3d4e7e7` ([51854543442](https://github.com/divanchyshyn/skill-trail/actions/runs/51854543442)) applied **migration 6** and then stopped, because `main` had changed meanwhile. The next release went live without a new migration.

Migration 9 gives every record an owner. On the live site, the command `take-over` of `skill-trail-00041-ceq` made the administrator that owner on 2026-12-27. The versions before that revision know nothing about accounts and show all records to whoever has the old shared password. **Do not use them for rollback.** Migration 13 has shut them out since 2026-12-28: they do not work any more.

A Neon snapshot from before that day has no owner for the records yet. After restoring one, run the migration job: it stops at migration 13. Then make the administrator the owner with the steps under [Set up or reset the administrator's account](#set-up-or-reset-the-administrators-account), with `$mode = 'take-over'` and `$image` set to the image of `skill-trail-00041-ceq`. The log must say `The records that were here now belong to the administrator's account.` Then run the migration job again.

Detailed records of the first releases and the domain setup are in the [earlier version of this document](https://github.com/divanchyshyn/skill-trail/blob/156e96d39abee5f4063c212285366449f5b35530/docs/OPERATIONS.md#dated-deployment-records).
