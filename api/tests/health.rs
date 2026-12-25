mod common;

use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};

use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
    response::Response,
};
use common::{TestClock, api_with_origin, json_body, test_app};
use http_body_util::BodyExt;
use serde_json::json;
use skill_trail::{api::app, state::AppState};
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

async fn get(app: &axum::Router, uri: &str) -> Response {
    app.clone()
        .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
        .await
        .unwrap()
}

#[tokio::test]
async fn health_reports_the_real_database_as_up() {
    let app = test_app(test_pool().await, TestClock::default_test());
    let response = get(&app, "/api/health").await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(json_body(response).await, json!({"ok": true, "db": "up"}));
}

#[tokio::test]
async fn health_reports_a_closed_database_as_down() {
    let pool = test_pool().await;
    let state = AppState::with_clock(
        pool.clone(),
        common::ORIGIN,
        false,
        TestClock::default_test(),
    );
    let app = app(state, None);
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
    let state = AppState::with_clock(
        test_pool().await,
        common::ORIGIN,
        false,
        TestClock::default_test(),
    );
    let app = app(state, Some(fixture.path()));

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
    let state = AppState::with_clock(
        test_pool().await,
        common::ORIGIN,
        false,
        TestClock::default_test(),
    );
    let app = app(state, Some(fixture.path()));

    for uri in ["/", "/some/deep/link"] {
        let response = get(&app, uri).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
        let headers = response.headers().clone();
        assert!(headers.contains_key("content-security-policy"));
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

#[tokio::test]
async fn only_files_with_a_changing_name_are_kept_by_the_browser() {
    let fixture = StaticFixture::new();
    let state = AppState::with_clock(
        test_pool().await,
        common::ORIGIN,
        false,
        TestClock::default_test(),
    );
    let app = app(state, Some(fixture.path()));

    for (uri, status, kept) in [
        ("/assets/app.js", 200, "public, max-age=31536000, immutable"),
        ("/assets/missing.js", 404, "no-store"),
        ("/", 200, "no-store"),
        ("/index.html", 200, "no-store"),
        ("/some/deep/link", 200, "no-store"),
        ("/manifest.webmanifest", 200, "no-cache"),
        ("/icon-192.png", 200, "no-cache"),
        ("/api/missing", 404, "no-store"),
    ] {
        let response = get(&app, uri).await;
        assert_eq!(response.status(), status, "{uri}");
        assert_eq!(response.headers()["cache-control"], kept, "{uri}");
    }

    let manifest = get(&app, "/manifest.webmanifest").await;
    assert_eq!(
        manifest.headers()["content-type"],
        "application/manifest+json"
    );
    let icon = get(&app, "/icon-192.png").await;
    assert_eq!(icon.headers()["content-type"], "image/png");
}

#[tokio::test]
async fn built_files_are_sent_compressed_to_browsers_that_ask_for_it() {
    let fixture = StaticFixture::new();
    let state = AppState::with_clock(
        test_pool().await,
        common::ORIGIN,
        false,
        TestClock::default_test(),
    );
    let app = app(state, Some(fixture.path()));

    let request = Request::builder()
        .uri("/assets/app.js")
        .header("accept-encoding", "gzip, deflate, br")
        .body(Body::empty())
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["content-encoding"], "gzip");
    assert_eq!(response.headers()["content-type"], "text/javascript");
    let body = response.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(&body[..], b"compressed-marker");

    let plain = get(&app, "/assets/app.js").await;
    assert!(plain.headers().get("content-encoding").is_none());
}

#[tokio::test]
async fn unsafe_api_requests_need_the_configured_origin() {
    let app = test_app(test_pool().await, TestClock::default_test());
    let response = api_with_origin(&app, Method::POST, "/api/auth/logout", None, None, None).await;
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert_eq!(
        json_body(response).await["error"]["code"],
        "forbidden_origin"
    );
}

struct StaticFixture {
    dir: PathBuf,
}

impl StaticFixture {
    fn new() -> Self {
        // Tests in this file run at the same time in one process, so a clock
        // reading is not a safe name: two tests could get the same folder, and
        // the first to finish would delete it under the other.
        static NEXT_NUMBER: AtomicU64 = AtomicU64::new(0);
        let number = NEXT_NUMBER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "skill-trail-static-test-{}-{number}",
            std::process::id()
        ));
        // `create_dir` fails if the folder exists; `create_dir_all` would share it.
        fs::create_dir(&dir).expect("the fixture folder must not exist yet");
        fs::create_dir(dir.join("assets")).unwrap();
        fs::write(
            dir.join("index.html"),
            "<!doctype html><title>Skill Trail</title>index-marker",
        )
        .unwrap();
        fs::write(dir.join("assets").join("app.js"), "// asset-marker").unwrap();
        fs::write(dir.join("assets").join("app.js.gz"), "compressed-marker").unwrap();
        fs::write(dir.join("manifest.webmanifest"), "{}").unwrap();
        fs::write(dir.join("icon-192.png"), "icon").unwrap();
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
