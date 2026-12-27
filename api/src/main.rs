use std::{
    env,
    io::{self, BufRead, Write},
    path::Path,
    time::Duration,
};

use anyhow::{Context, bail};
use chrono::Utc;
use skill_trail::{
    api::app,
    backup::backup,
    config::{Config, database_url_from_env},
    db,
    domain::oslo_today,
    library::Library,
    restore,
    state::AppState,
};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

const USAGE: &str = "skill-trail [serve | migrate | migrate-status | admin init [--stdin] | admin take-over [--stdin] | admin reset [--stdin] | backup <folder> | restore <export file>]";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    init_tracing();

    let args: Vec<String> = env::args().skip(1).collect();
    match args
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .as_slice()
    {
        [] | ["serve"] => serve().await,
        ["migrate"] => {
            let pool = connect_database().await?;
            db::migrate(&pool).await?;
            println!("Migrations applied.");
            Ok(())
        }
        ["migrate-status"] => {
            let pool = connect_database().await?;
            let status = db::migration_status(&pool).await?;
            println!(
                "SKILL_TRAIL_MIGRATION_STATUS {}",
                serde_json::to_string(&status)?
            );
            if !status.is_consistent() {
                bail!(
                    "Migration history contains a failed, changed, out-of-order or unknown migration; refusing to apply migrations."
                );
            }
            Ok(())
        }
        ["admin", "init"] => admin_init(false).await,
        ["admin", "init", "--stdin"] => admin_init(true).await,
        ["admin", "take-over"] => admin_take_over(false).await,
        ["admin", "take-over", "--stdin"] => admin_take_over(true).await,
        ["admin", "reset"] => admin_reset(false).await,
        ["admin", "reset", "--stdin"] => admin_reset(true).await,
        ["backup", folder] => {
            let pool = connect_database().await?;
            let path = backup(&pool, Path::new(folder), Utc::now()).await?;
            println!("Backup saved and checked: {}", path.display());
            Ok(())
        }
        ["restore", file] => restore_export(file).await,
        ["help"] | ["--help"] | ["-h"] => {
            println!("Usage: {USAGE}");
            Ok(())
        }
        _ => bail!("usage: {USAGE}"),
    }
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("skill_trail=info,tower_http=warn"));
    tracing_subscriber::fmt().with_env_filter(filter).init();
}

async fn connect_database() -> anyhow::Result<PgPool> {
    let database_url = database_url_from_env().map_err(anyhow::Error::msg)?;
    PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(5))
        .connect(&database_url)
        .await
        .context("connect to the database")
}

async fn serve() -> anyhow::Result<()> {
    let config = Config::from_env().map_err(anyhow::Error::msg)?;
    let pool = connect_database().await?;
    let listener = TcpListener::bind(&config.bind_addr)
        .await
        .with_context(|| format!("bind {}", config.bind_addr))?;
    let library = match &config.library_origin {
        Some(origin) => Library::at(origin),
        None => Library::national(),
    };
    let state =
        AppState::new(pool, &config.public_origin, config.cookie_secure).with_library(library);

    tracing::info!(address = %listener.local_addr()?, "Skill Trail API listening");
    axum::serve(listener, app(state, config.static_dir))
        .with_graceful_shutdown(shutdown_signal())
        .await
        .context("serve HTTP")?;
    Ok(())
}

// What these print ends up in the cloud logs, so it never names the address.

async fn admin_init(from_stdin: bool) -> anyhow::Result<()> {
    let pool = connect_database().await?;
    db::migrate(&pool).await?;
    let (email, password) = new_credentials(from_stdin)?;
    db::admin_init(&pool, &email, &password).await?;
    println!("Created the administrator's account.");
    Ok(())
}

async fn admin_take_over(from_stdin: bool) -> anyhow::Result<()> {
    let pool = connect_database().await?;
    let (email, password) = new_credentials(from_stdin)?;
    db::admin_take_over(&pool, &email, &password).await?;
    println!("The records that were here now belong to the administrator's account.");
    Ok(())
}

async fn admin_reset(from_stdin: bool) -> anyhow::Result<()> {
    let pool = connect_database().await?;
    let (email, password) = new_credentials(from_stdin)?;
    db::admin_reset(&pool, &email, &password).await?;
    println!("The administrator has a new address and password and is signed out everywhere.");
    Ok(())
}

async fn restore_export(file: &str) -> anyhow::Result<()> {
    let bytes = std::fs::read(file).with_context(|| format!("read {file}"))?;
    let export = restore::read_export(&bytes, oslo_today(Utc::now()))?;
    let pool = connect_database().await?;
    restore::restore(&pool, &export.snapshot).await?;
    println!(
        "Restored {} books, {} covers, {} readings and {} parts from the export made at {}.",
        export.snapshot.books.len(),
        export
            .snapshot
            .books
            .iter()
            .filter(|book| book.cover.is_some())
            .count(),
        export.snapshot.readings.len(),
        export.snapshot.submarine.parts.len(),
        export.exported_at
    );
    Ok(())
}

/// The email address and the password: one line each from standard input, or
/// typed, the password twice and without showing it.
fn new_credentials(from_stdin: bool) -> anyhow::Result<(String, String)> {
    if !from_stdin {
        print!("Email address: ");
        io::stdout().flush()?;
    }
    let mut lines = io::stdin().lock().lines();
    let email = lines
        .next()
        .transpose()?
        .context("the first line must be the email address")?;
    if from_stdin {
        let password = lines
            .next()
            .transpose()?
            .context("the second line must be the password")?;
        return Ok((email, password));
    }
    let first = rpassword::prompt_password("New password: ")?;
    let second = rpassword::prompt_password("The same again: ")?;
    if first != second {
        bail!("The passwords did not match.");
    }
    Ok((email, first))
}

async fn shutdown_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut terminate =
            signal(SignalKind::terminate()).expect("register the termination signal handler");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {}
            _ = terminate.recv() => {}
        }
    }

    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
