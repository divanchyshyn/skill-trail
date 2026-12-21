# Skill Trail — operations

## 2026-12-21 — custom domain attached (RUNBOOK §6)

`https://skilltrail.divanchyshyn.com/` now serves the existing production service. This was a domain attachment only: no new revision, image, account or real child data. A fresh incognito browser window loaded the sign-in gate over HTTPS, `/api/health` reported the database up, and Google's mapping conditions were `Ready=True` and `CertificateProvisioned=True`. The service is still not ready for family history: family accounts have not been initialized and export and deletion safeguards do not exist.

### Domain and certificate

| Item | Recorded value |
| --- | --- |
| Google Cloud project / region | `skill-trail-prod` / `europe-north1` |
| Cloud Run service / revision | `skill-trail` / `skill-trail-00001-vv6` (unchanged; 100% traffic) |
| Deployed commit | `952fff527e5ef6501535c343408d215be67bc1f2` on `main` after PR #8; unchanged from §5 |
| Revision created / Ready (UTC) | `2026-12-21T21:39:02.597027Z` / `2026-12-21T21:39:06.230086Z` |
| DomainRoutable / Ready and certificate provisioned (UTC) | `2026-12-21T22:05:11.015192Z` / `2026-12-21T22:26:38.446582Z` |
| Certificate | Google Trust Services `WR3`, CN `skilltrail.divanchyshyn.com`, valid to `2027-03-21T22:10:03Z`; Chrome reported the connection secure |
| Domain ownership | Search Console domain property `skilltrail.divanchyshyn.com` verified under the production account with **Any DNS provider**; the Cloudflare TXT record remains |
| DNS mode and records | DNS-only; 4 A and 4 AAAA records, each at name `skilltrail`, TTL Auto |
| A records | `216.239.32.21`, `216.239.34.21`, `216.239.36.21`, `216.239.38.21` |
| AAAA records | `2001:4860:4802:32::15`, `2001:4860:4802:34::15`, `2001:4860:4802:36::15`, `2001:4860:4802:38::15` |
| Other Cloudflare records | Existing `portfolio` and `learn-and-play` Worker records remain Proxied and unchanged |
| Existing budget guard | `Skill Trail production guard`: 10 NOK, 50%/90%/100% thresholds, project-filtered; unchanged |
| Resource limits | Unchanged from §5: 1 vCPU, 512 MiB, concurrency 20, min 0, max 1 |

### Verification

- `curl.exe -sS -I https://skilltrail.divanchyshyn.com/` returned `HTTP/1.1 200 OK` from Google Frontend. `/api/health` returned HTTP 200 with `{"db":"up","ok":true}`. All four A addresses also returned HTTP 200 and `ssl_verify_result=0` to `/api/health`; IPv6 connections could not be tested from this host, so the four AAAA records were verified in DNS only.
- A fresh Chrome incognito window loaded the sign-in gate at the custom domain; Chrome showed **Connection is secure**. No sign-in was attempted.
- Cloudflare's authoritative DNS returned exactly the four A and four AAAA addresses above and the verification TXT. Cloudflare's record list showed all eight mapping records as **DNS only**. The two pre-existing Worker records remained unchanged.
- Cloud Run error-level log entries: 0. Service revision, 100% traffic split and resource limits were unchanged.
- Billing was linked; the billing report showed NOK 0.00 for the current month at the time of the check (the page warns costs can lag). Cloud Monitoring's trailing 24 hours recorded 62 requests and 4.9 s of billable instance time at the time of the check. The 10 NOK alert is a tripwire, not a cap.

### Deviation: pre-existing domain mapping

The first mapping create returned `Domain mapping to [skilltrail.divanchyshyn.com] is already in use elsewhere` and left a failed mapping in `skill-trail-prod` with the reason `MappingAlreadyExists`. The production account could not see a matching mapping elsewhere: no other region in `skill-trail-prod` contained one, and its other two accessible projects had Cloud Run disabled. After the user explicitly authorized an override, the failed mapping in this project was deleted and recreated with `gcloud beta run domain-mappings create --force-override`; it then became routable and certificate provisioning completed. The holder of the previous mapping could not be identified from the production account. This was the only deviation from §6. No service settings or the two pre-existing Worker records were changed.

### Readiness

The §9 checklist's domain and certificate items are satisfied. The checklist is not complete: no family accounts have been initialized, and export and deletion safeguards are not implemented. Do not load real child data yet.

## 2026-12-21 — first production deployment (RUNBOOK §5)

This is the first application deployment. It passed the §5 gate and is reachable at its temporary `run.app` URL. No custom domain mapping, DNS record, account or real child data existed at that checkpoint, and RUNBOOK §6 had not started. It is not yet ready for family history: export and deletion safeguards do not exist.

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
