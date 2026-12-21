use std::{
    fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header::CONTENT_TYPE},
    response::Response,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use skill_trail::app;
use sqlx::{PgPool, postgres::PgPoolOptions};
use tower::ServiceExt;

async fn test_pool() -> PgPool {
    let database_url =
        std::env::var("DATABASE_URL").expect("DATABASE_URL must point at the local test database");
    PgPoolOptions::new()
        .max_connections(2)
        .connect(&database_url)
        .await
        .expect("connect to the local test database")
}

async fn get(app: &Router, uri: &str) -> Response {
    app.clone()
        .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
        .await
        .unwrap()
}

async fn json_body(response: Response) -> Value {
    let body = response.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&body).unwrap()
}

#[tokio::test]
async fn health_reports_the_real_database_as_up() {
    let pool = test_pool().await;
    let response = get(&app(pool, None), "/api/health").await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(json_body(response).await, json!({"ok": true, "db": "up"}));
}

#[tokio::test]
async fn health_reports_a_closed_database_as_down() {
    let pool = test_pool().await;
    let app = app(pool.clone(), None);
    pool.close().await;

    let response = get(&app, "/api/health").await;

    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(
        json_body(response).await,
        json!({"ok": false, "db": "down"})
    );
}

#[tokio::test]
async fn unknown_api_routes_are_never_the_frontend_fallback() {
    let fixture = StaticFixture::new();
    let app = app(test_pool().await, Some(fixture.path()));

    for uri in [
        "/api",
        "/api/",
        "/api/not-a-route",
        "/api/deeper/still-missing",
    ] {
        let response = get(&app, uri).await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND, "{uri}");
        let content_type = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .to_string();
        assert!(
            content_type.starts_with("application/json"),
            "{uri} returned {content_type}"
        );
        assert_eq!(json_body(response).await["error"]["code"], "not_found");
    }
}

#[tokio::test]
async fn spa_pages_succeed_while_missing_assets_stay_not_found() {
    let fixture = StaticFixture::new();
    let app = app(test_pool().await, Some(fixture.path()));

    for uri in ["/", "/some/deep/link"] {
        let response = get(&app, uri).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
        let body = response.into_body().collect().await.unwrap().to_bytes();
        assert!(
            String::from_utf8_lossy(&body).contains("index-marker"),
            "{uri} did not return the SPA document"
        );
    }

    let asset = get(&app, "/assets/app.js").await;
    assert_eq!(asset.status(), StatusCode::OK);
    let body = asset.into_body().collect().await.unwrap().to_bytes();
    assert!(String::from_utf8_lossy(&body).contains("asset-marker"));

    let missing = get(&app, "/assets/missing.js").await;
    assert_eq!(missing.status(), StatusCode::NOT_FOUND);
}

struct StaticFixture {
    dir: PathBuf,
}

impl StaticFixture {
    fn new() -> Self {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "skill-trail-static-test-{}-{unique}",
            std::process::id()
        ));
        fs::create_dir_all(dir.join("assets")).unwrap();
        fs::write(
            dir.join("index.html"),
            "<!doctype html><title>Skill Trail</title>index-marker",
        )
        .unwrap();
        fs::write(dir.join("assets").join("app.js"), "// asset-marker").unwrap();
        Self { dir }
    }

    fn path(&self) -> PathBuf {
        self.dir.clone()
    }
}

impl Drop for StaticFixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}
