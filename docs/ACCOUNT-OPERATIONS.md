# Skill Trail — production account operations

> Operator procedures for the production adult and child accounts. The local account commands in [README](../README.md) apply only to the local stack. These procedures require a separate explicit request and follow the production rules in [OPERATIONS.md](OPERATIONS.md). Only the human operator enters credentials; agents must not receive or read them.

The last recorded production state has no family accounts initialized and no real child data. Do not create accounts or enter child history as a test. After an account operation, ask the operator to sign in themselves and verify only the permitted sign-in and empty progress state.

The deployed service has no account-creation or password-reset HTTP route. Use the existing CLI in a one-off Cloud Run Job instead. Cloud Run Jobs have no interactive terminal, so the credentials go into a short-lived, randomly named Secret Manager secret and are mounted read-only as a file. The job redirects that file to the CLI's existing standard-input mode. The password is never a command argument, an environment variable, a log line or a repository file.

This procedure uses the image already serving production. Do not build or deploy another image for an account operation, and do not change the service or the migration job. The image has already passed the migration gate. `accounts init` also invokes the migration runner; it is safe here only because this procedure pins the already-migrated live image. A newer image is not a way to apply schema changes.

The human operator enters the child label and passwords in their own terminal and signs in through the normal website. DSH may perform the non-secret resource work below, but must not receive or read the credential file, secret payload, passwords or a copy of the sign-in request.

The display name stored in the child profile is real child data. The operator bootstrap flow must use a non-identifying label such as `Leser` (Norwegian for “reader”), not the child's real name; do not put a real name in the account input. After a release containing the Child profile panel, adult export and a tested deletion path is serving production, the adult can set the real name in that panel. The rest of this procedure calls it the child label. Do not enter a real name, history or other child data through this procedure.

The input is UTF-8 without a byte-order mark. For initial setup it has exactly three LF-terminated lines: the child label, the adult password and the child password. The label is trimmed by the application; passwords are used exactly as entered and must not be trimmed. Values must be single-line. The application retains its existing 8–256 character password rule. `accounts reset-password ROLE --stdin` instead takes one LF-terminated line containing the new password; `adult` or `child` is the only role argument.

Start a production PowerShell session and set the non-secret values below:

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

## Prepare the account-operator identity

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

## Pin the already-migrated image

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

Stop unless there is one traffic revision, it is the latest ready revision, and the deployment records in [OPERATIONS.md](OPERATIONS.md) show that this image passed the migration gate. Do not substitute a locally built image or a tag.

## Load the masked-prompt helper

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

## Create the short-lived input secret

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

## Run initial account setup once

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

## Clean up in every outcome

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

## Password reset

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

## Temporary CLI logins

The production account procedures normally use the operator's intended production Google account. If a temporary Google CLI login or Neon CLI profile was created for a one-off operation, revoke or remove only that temporary thing when the work is done:

```powershell
& $gcloud auth revoke <temporary-account> --quiet
# Run the next line only when DEFAULT is the temporary Neon profile created for this work.
npx.cmd -y neon@latest profile remove DEFAULT --yes
```

Run the Neon command only when `DEFAULT` is the temporary profile you created. Do not remove existing browser sessions or pre-existing CLI profiles, and leave `gcloud` installed.
