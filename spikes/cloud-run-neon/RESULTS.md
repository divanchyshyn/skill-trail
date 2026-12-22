# Cloud Run + Neon spike — results and evidence

> 2026-12-20 · Disposable spike, already removed. Not the Skill Trail application.

This is the evidence log for the single-service hosting shape later used by Skill Trail's
[production environment](../../docs/OPERATIONS.md). The runnable source and local verification
instructions are in this folder; the steps below record what actually happened and what remains unknown.

## Why the spike existed

The first Skill Trail proposal repeated learn-and-play's documentation as if it were evidence.
That was wrong. On 2026-12-20:

- The old static Learn and Play site at `play2learn.divanchyshyn.com` responded `200`.
- Its `/api/health` and `/account/` endpoints returned `404`.
- Its latest production deployment attempt had failed. The newer Rust backend and its cloud
  layout had not been shown to be deployed or working.

Learn-and-play was therefore treated as a source of design ideas and code to inspect, not as a
working implementation. Skill Trail's own disposable spike was created instead.

## Result: passed once, then removed

On 2026-12-20 a minimal Rust/Axum service was built, pushed to a new Artifact Registry repository,
deployed to Cloud Run in `us-central1`, connected to a dedicated Neon project in
`aws-us-east-2`, mapped to `skilltrail.divanchyshyn.com`, checked through Cloudflare, left idle,
and then removed. The retained source is the rest of this folder.

This spike ran under an earlier Google account. **All of its Google Cloud resources were removed,
and production is intended to use a different Google account.** Nothing from that account should
be reused for production.

| Check | Observed evidence |
|---|---|
| Rust and Postgres | `/` returned the spike HTML; `/api/health` returned `{"ok":true,"db":"up","checks":2}` and subsequent calls incremented the Neon row (observed through `checks:12` during the proxy test). |
| Build without weakening Windows | Host Cargo failed with Application Control (`os error 4551`); no exception was added. `cargo test --locked` passed inside `rust:1-bookworm` (1 test), and the Linux image built successfully. The image was `linux/amd64`, about 134 MB locally. |
| Domain mapping | Cloud Run's domain mapping required domain-owner verification and four A plus four AAAA records. Once the records were correct and DNS-only, Google reported `Ready=True` and `CertificateProvisioned=True`. Linux `curl` and Chrome loaded the custom domain over HTTPS. |
| Cold path | Last logged user request before the test: 22:02:26 UTC. After more than 20 minutes idle, the first `GET /` took **1.6018 s total / 1.6011 s to first byte**, HTTP 200. `/api/health` immediately afterward took **0.3174 s** and returned `db:"up"`. A warm health call took 0.340 s. Startup logs confirmed a fresh instance. The API was not tested as the very first request after idle. |
| Cloudflare proxy | With the certificate ready, all eight mapping records were temporarily switched to Proxied. Requests forced through edge IPs `104.21.21.92` and `172.67.197.158` returned HTTPS 200 with `ssl_verify_result=0`; response headers showed `Server: cloudflare` and `cf-cache-status: DYNAMIC`. |
| Resource limits | Cloud Run: 1 vCPU, 512 MiB, concurrency 20, `maxScale=1`; minimum instances left at the default 0. A budget named “Skill Trail spike guard” was created for 10 NOK (50%, 90%, 100% alerts) on this project. No keep-warm or scheduled traffic. Roughly 41 request-log lines were observed during testing — tiny relative to the published free allowances. The real invoice was not available before cleanup. |
| Cleanup | All ten temporary Cloudflare DNS records were deleted; the subdomain is NXDOMAIN and the existing `play2learn` site still returns 200. The Neon project `orange-moon-93285561` was deleted. The GCP project `skill-trail-spike` is `DELETE_REQUESTED` and its `run.app` URL returned 503 afterward. The budget and the Search Console property were removed; local images, Docker volume, test credentials and temp files were removed. The Google Cloud CLI remains installed but signed out; the Neon CLI login was revoked. |

## What the spike supports

The following narrow path is **validated once by spike**:

- one Rust service can serve both the page and a Postgres-backed API from Cloud Run;
- a Neon project can be created without exposing its connection string in source;
- a custom subdomain can be attached to Cloud Run with a Google-managed certificate;
- after a quiet period, the service can start again within a few seconds;
- the configured limits use only always-free features, with a budget alert;
- Cloudflare proxying can work after certificate provisioning, though long-term renewal behind
  the proxy was not tested.

Still unverified: authentication or family access, a real product schema, more than a handful of
users, data migration, automated deploy/rollback, certificate renewal behind Cloudflare, and cost
over a full billing period.

## Pitfalls worth remembering

- In this CLI version, Cloud Run domain mappings needed `gcloud beta run domain-mappings` (the
  beta component was not installed). The default `gcloud run domain-mappings` command targets
  Cloud Run for Anthos and rejects `--region`.
- `gcloud domains verify` opens Search Console. Its Cloudflare Domain Connect option added the
  verification TXT at the zone root and verification failed for this subdomain. Choosing
  **Any DNS provider** produced the correct token for `skilltrail.divanchyshyn.com`; adding that
  TXT at the subdomain verified ownership. Both temporary TXT records and the Search Console
  property were removed afterwards.
- Add the Cloud Run mapping records as **DNS-only** first and wait for the managed certificate.
  With the certificate ready, Cloudflare proxying then worked. Google's documentation warns that
  Cloudflare's “Always use HTTPS” setting can interfere with validation, so keep the
  DNS-only-first sequence. Renewal while proxied has not been observed.
- `gcloud auth configure-docker` needs the Cloud SDK `bin` directory on `PATH` so Docker can find
  `docker-credential-gcloud`.
- The Neon connection string contained `channel_binding=require`; SQLx 0.8 logged that it ignored
  this unrecognized parameter, and the connection still worked. This is a warning to understand,
  not a failure that was fixed.
- The official `rust:1-bookworm` image did not include the separate `rustfmt` component; host
  `cargo fmt --all -- --check` worked without triggering Application Control. This folder's
  README records the Docker test command.
- A Windows `curl.exe` failure caused by a stale local DNS cache initially hid a working HTTPS
  endpoint. Force the intended IP with `--resolve` or wait for the TTL before diagnosing the app.

## Starting facts and references (2026-12-20)

- Old Learn and Play site: `/` → 200; `/api/health` and `/account/` → 404. Its deploy run ended in
  failure. This rules out treating it as proof of the new stack.
- Before the spike, `skilltrail.divanchyshyn.com` had no DNS records; after cleanup it has none
  again.
- `divanchyshyn/skill-trail`: GitHub API returned 404 when the spike ran (it had not been created
  yet). It was later created as an empty private repository on 2026-12-21.
- Before the spike: git, Node/npm, Docker, Cargo/rustc and gh were found; `gcloud` was not
  installed. The Google Cloud SDK was installed for the spike and its login revoked afterwards.

Provider references checked 2026-12-20:

- [Cloud Run pricing](https://cloud.google.com/run/pricing) and
  [Google Cloud Free Program](https://docs.cloud.google.com/free/docs/free-cloud-features)
- [Cloud Run custom-domain mapping](https://docs.cloud.google.com/run/docs/mapping-custom-domains)
- [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and
  [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Neon plans](https://neon.com/docs/introduction/plans)
- [Fly.io free plan](https://docs.fly.io/about/free-plan) and [pricing](https://docs.fly.io/about/pricing)
- [Render free instances](https://render.com/docs/free)
- [Cloudflare Rust Workers](https://developers.cloudflare.com/workers/languages/rust/) and
  [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Learn and Play architecture note](https://github.com/divanchyshyn/learn-and-play/blob/main/docs/backend/ARCHITECTURE.md)
  — unverified reference only.
