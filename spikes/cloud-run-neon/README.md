# Cloud Run + Neon hosting spike

This is a disposable validation service, not the Skill Trail application. It tests one
shape: a single Rust/Axum binary serves a tiny page and a Postgres-backed health check
from Cloud Run, with Neon as the database.

## Routes

- `GET /` — small HTML page (not product UI) that calls the health endpoint.
- `GET /api/health` — increments and returns one marker-row counter in Postgres:
  `{"ok":true,"db":"up","checks":1}`. A database failure returns `503` with `db: "down"`.

The service creates its own `spike_health` table and singleton row at startup. Use a
throwaway database only.

## Run locally

```powershell
$env:DATABASE_URL = "<temporary Neon connection string>"
cargo run
curl.exe http://127.0.0.1:8080/api/health
```

Or build and run the Linux image used by Cloud Run:

```powershell
docker build -t skill-trail-spike .
docker run --rm -p 8080:8080 -e DATABASE_URL="<temporary Neon connection string>" skill-trail-spike
```

Do not put a real connection string in a file that is committed or shared.

### On this Windows machine

Windows Application Control blocks the freshly built `cargo`/build-script executables
(`os error 4551`). Do not add an exception for Cargo. Run the Rust checks in the Linux
container instead:

```powershell
docker run --rm -v "<absolute-path-to-this-folder>:/work" -w /work `
  -e CARGO_TARGET_DIR=/cargo-target -v skill-trail-spike-target:/cargo-target `
  rust:1-bookworm sh -c "cargo test --locked"
```

`cargo fmt --all` works with the installed host tooling; the official `rust:1-bookworm`
image used above did not include the separate `rustfmt` component.

## Scope

No authentication, user data, schema beyond the marker table, product features, CI or
CI/CD automation. After the spike, delete its Google Cloud and Neon resources. The
measured results, cleanup record and pitfalls are in [`RESULTS.md`](./RESULTS.md).
