use std::{env, time::Duration};

use axum::{
    extract::State,
    http::{header, StatusCode},
    response::{Html, IntoResponse, Response},
    routing::get,
    Json, Router,
};
use serde::Serialize;
use sqlx::{postgres::PgPoolOptions, PgPool};
use tokio::net::TcpListener;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[derive(Clone)]
struct AppState {
    pool: PgPool,
}

#[derive(Serialize)]
struct Health {
    ok: bool,
    db: &'static str,
    checks: i64,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "skill_trail_spike=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let port: u16 = env::var("PORT").unwrap_or_else(|_| "8080".into()).parse()?;
    let database_url =
        env::var("DATABASE_URL").map_err(|_| "DATABASE_URL is required for the spike")?;

    let pool = PgPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(15))
        .connect(&database_url)
        .await?;
    init_schema(&pool).await?;

    let app = Router::new()
        .route("/", get(index))
        .route("/api/health", get(health))
        .with_state(AppState { pool });

    let listener = TcpListener::bind(("0.0.0.0", port)).await?;
    tracing::info!(port, "Skill Trail spike listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

async fn init_schema(pool: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS spike_health (
            id SMALLINT PRIMARY KEY CHECK (id = 1),
            checks BIGINT NOT NULL DEFAULT 0,
            last_checked TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )",
    )
    .execute(pool)
    .await?;
    sqlx::query(
        "INSERT INTO spike_health (id) VALUES (1)
         ON CONFLICT (id) DO NOTHING",
    )
    .execute(pool)
    .await?;
    Ok(())
}

async fn index() -> Html<&'static str> {
    Html(include_str!("../web/index.html"))
}

async fn health(State(state): State<AppState>) -> Response {
    let result = sqlx::query_scalar::<_, i64>(
        "UPDATE spike_health
         SET checks = checks + 1, last_checked = NOW()
         WHERE id = 1
         RETURNING checks",
    )
    .fetch_one(&state.pool)
    .await;

    match result {
        Ok(checks) => (
            [(header::CACHE_CONTROL, "no-store")],
            Json(Health {
                ok: true,
                db: "up",
                checks,
            }),
        )
            .into_response(),
        Err(error) => {
            tracing::error!(%error, "health database check failed");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                [(header::CACHE_CONTROL, "no-store")],
                Json(Health {
                    ok: false,
                    db: "down",
                    checks: 0,
                }),
            )
                .into_response()
        }
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install Ctrl+C handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[cfg(test)]
mod tests {
    use super::Health;

    #[test]
    fn health_json_has_stable_shape() {
        let value = serde_json::to_value(Health {
            ok: true,
            db: "up",
            checks: 7,
        })
        .expect("health should serialize");

        assert_eq!(value["ok"], true);
        assert_eq!(value["db"], "up");
        assert_eq!(value["checks"], 7);
    }
}
