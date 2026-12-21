# Skill Trail — operations

## 2026-12-21 — first production deployment (RUNBOOK §5)

This is the first application deployment. It passed the §5 gate and is reachable at its temporary `run.app` URL. No custom domain mapping, DNS record, account or real child data exists, and RUNBOOK §6 has not started. It is not yet ready for family history: export and deletion safeguards do not exist.

### Release

| Item | Recorded value |
| --- | --- |
| Google Cloud project / region | `skill-trail-prod` / `europe-north1` |
| Database | Existing Neon `Skill Trail` project in `aws-eu-central-1` |
| Existing budget guard | The project-scoped 10 NOK alert created in §4; unchanged. Billing usage was not reviewed in this step. |
| Deployed commit | `952fff527e5ef6501535c343408d215be67bc1f2` on `main`, after PR #8; it changed documentation only |
| Image tag | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app:20261221-223303` |
| Pushed image digest | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@sha256:7dc4158ef38c4d7912ec5322661f89a047a9d2eb0eaea339252baa70411090aa` |
| Revision image digest | `europe-north1-docker.pkg.dev/skill-trail-prod/skill-trail/app@sha256:ad9d8a33d1811b9fa5a84389eddd995443d396a74e87742efb4575c9f945705b` |
| Cloud Run revision | `skill-trail-00001-vv6` |
| Revision created / Ready (UTC) | `2026-12-21T21:39:02.597027Z` / `2026-12-21T21:39:06.230086Z` |
| Service URL | `https://skill-trail-3ne67uwcqq-lz.a.run.app` |
| Regional URL printed by gcloud | `https://skill-trail-321172686238.europe-north1.run.app` |
| Serving identity | `skill-trail-run@skill-trail-prod.iam.gserviceaccount.com` |

Both service URLs were checked. This is the first application revision, so there is no earlier app revision to roll back to; this revision is the baseline for later releases under §7. The pushed digest identifies the image index; Cloud Run resolved the deployed revision to the platform image digest recorded above.

### Migration gate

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

### Service settings and checks

- The service was deployed with 1 vCPU, 512 MiB, concurrency 20, request timeout 60 seconds, maximum 1 instance, and `--min-instances=0`. Cloud Run omits a zero-valued minimum-scale annotation, so the minimum remains its default of 0. Public ingress is allowed and the app's own sign-in gate remains the access boundary.
- `PUBLIC_ORIGIN=https://skilltrail.divanchyshyn.com`, `RUST_LOG=info`, and `DATABASE_URL` as the secret reference were present. The domain is not yet attached, so sign-in through the temporary `run.app` host would correctly fail the origin check.
- `HEAD /` returned 200 through the regional URL; `GET /` returned 200 through the canonical URL and the regional URL. `/api/health` returned `{"db":"up","ok":true}` through both.
- Cloud Logging reported no entries at severity `ERROR` or higher for the service. The expected SQLx warning about the unrecognized `channel_binding` parameter was present; RUNBOOK §9 notes that this is harmless. No service error was observed.
- No domain mapping exists and no DNS record was added. No account was initialized with `accounts init`, no credentials for the family were created, and no real child data was loaded.

No deviation from the RUNBOOK §5 procedure was needed. The next production step is §6, after a separate explicit request.
