use std::{
    env,
    io::{self, BufRead, Write},
    time::Duration,
};

use anyhow::{Context, bail};
use skill_trail::{
    api::app,
    config::{Config, database_url_from_env},
    db,
    domain::Role,
    state::AppState,
};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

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
        ["accounts", "init"] => accounts_init(false).await,
        ["accounts", "init", "--stdin"] => accounts_init(true).await,
        ["accounts", "reset-password", role] => reset_password(role, false).await,
        ["accounts", "reset-password", role, "--stdin"] => reset_password(role, true).await,
        ["help"] | ["--help"] | ["-h"] => {
            println!(
                "Usage: skill-trail [serve | migrate | migrate-status | accounts init [--stdin] | accounts reset-password <adult|child> [--stdin]]"
            );
            Ok(())
        }
        _ => bail!(
            "usage: skill-trail [serve | migrate | migrate-status | accounts init [--stdin] | accounts reset-password <adult|child> [--stdin]]"
        ),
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
    let state = AppState::new(pool, &config.public_origin, config.cookie_secure);

    tracing::info!(address = %listener.local_addr()?, "Skill Trail API listening");
    axum::serve(listener, app(state, config.static_dir))
        .with_graceful_shutdown(shutdown_signal())
        .await
        .context("serve HTTP")?;
    Ok(())
}

async fn accounts_init(from_stdin: bool) -> anyhow::Result<()> {
    let pool = connect_database().await?;
    db::migrate(&pool).await?;

    let (child_name, adult_password, child_password) = if from_stdin {
        let mut lines = io::stdin().lock().lines();
        let child_name = lines.next().transpose()?.ok_or_else(|| {
            anyhow::anyhow!("stdin must contain: child name, adult password, child password")
        })?;
        let adult_password = lines.next().transpose()?.ok_or_else(|| {
            anyhow::anyhow!("stdin must contain: child name, adult password, child password")
        })?;
        let child_password = lines.next().transpose()?.ok_or_else(|| {
            anyhow::anyhow!("stdin must contain: child name, adult password, child password")
        })?;
        (child_name, adult_password, child_password)
    } else {
        let child_name = prompt_line("Child's display name: ")?;
        let adult_password = prompt_new_password("Adult password")?;
        let child_password = prompt_new_password("Child password")?;
        (child_name, adult_password, child_password)
    };

    db::create_initial_accounts(&pool, &child_name, &adult_password, &child_password).await?;
    println!("Created the adult and child accounts.");
    Ok(())
}

async fn reset_password(role: &str, from_stdin: bool) -> anyhow::Result<()> {
    let role = Role::from_db(role).ok_or_else(|| anyhow::anyhow!("role must be adult or child"))?;
    let pool = connect_database().await?;
    let password = if from_stdin {
        io::stdin()
            .lock()
            .lines()
            .next()
            .transpose()?
            .ok_or_else(|| anyhow::anyhow!("stdin must contain the new password"))?
    } else {
        prompt_new_password("New password")?
    };
    db::reset_password(&pool, role, &password).await?;
    println!("Password updated and that account's existing sessions were signed out.");
    Ok(())
}

fn prompt_line(label: &str) -> anyhow::Result<String> {
    print!("{label}");
    io::stdout().flush()?;
    let mut value = String::new();
    if io::stdin().read_line(&mut value)? == 0 {
        bail!("No value was entered.");
    }
    Ok(value.trim_end_matches(['\r', '\n']).to_string())
}

fn prompt_new_password(label: &str) -> anyhow::Result<String> {
    let first = rpassword::prompt_password(format!("{label}: "))?;
    let second = rpassword::prompt_password(format!("Repeat {label}: "))?;
    if first != second {
        bail!("The passwords did not match.");
    }
    Ok(first)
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
