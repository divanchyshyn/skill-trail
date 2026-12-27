#![allow(dead_code)]

use std::{
    fs,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use axum::{
    Json, Router,
    body::Body,
    extract::State,
    http::{
        HeaderMap, HeaderValue, Method, Request, StatusCode,
        header::{CONTENT_TYPE, COOKIE, ORIGIN as ORIGIN_HEADER, SET_COOKIE},
    },
    response::Response,
    routing::post,
};
use chrono::{DateTime, TimeZone, Utc};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use skill_trail::{
    api::app,
    db,
    domain::Language,
    library::Library,
    links::send_invitation,
    mail::Mailer,
    passwords,
    state::{AppState, Clock},
};
use sqlx::PgPool;
use tower::ServiceExt;

pub const ORIGIN: &str = "http://test.local";
pub const ADMIN_EMAIL: &str = "admin@example.test";
pub const ADMIN_PASSWORD: &str = "three blue whales";
pub const OTHER_EMAIL: &str = "other@example.test";
pub const OTHER_PASSWORD: &str = "seven grey seals";

pub struct TestClock {
    now: Mutex<DateTime<Utc>>,
}

impl TestClock {
    pub fn new(now: DateTime<Utc>) -> Arc<Self> {
        Arc::new(Self {
            now: Mutex::new(now),
        })
    }

    pub fn default_test() -> Arc<Self> {
        Self::new(Utc.with_ymd_and_hms(2026, 12, 21, 12, 0, 0).unwrap())
    }

    pub fn set(&self, now: DateTime<Utc>) {
        *self.now.lock().unwrap() = now;
    }
}

impl Clock for TestClock {
    fn now(&self) -> DateTime<Utc> {
        *self.now.lock().unwrap()
    }
}

pub fn test_app(pool: PgPool, clock: Arc<TestClock>) -> Router {
    let state = AppState::with_clock(pool, ORIGIN, false, clock);
    app(state, None)
}

/// The same app with somebody to ask for covers.
pub fn test_app_with_library(pool: PgPool, clock: Arc<TestClock>, library: Library) -> Router {
    let state = AppState::with_clock(pool, ORIGIN, false, clock).with_library(library);
    app(state, None)
}

/// The same app with somebody to take its emails.
pub fn state_with_mail(pool: PgPool, clock: Arc<TestClock>, mailer: Mailer) -> AppState {
    AppState::with_clock(pool, ORIGIN, false, clock).with_mailer(mailer)
}

/// One email as the service got it.
#[derive(Clone, Debug)]
pub struct Posted {
    pub token: String,
    pub letter: Value,
}

impl Posted {
    pub fn to(&self) -> &str {
        self.letter["to"][0].as_str().unwrap()
    }

    pub fn subject(&self) -> &str {
        self.letter["subject"].as_str().unwrap()
    }

    /// The page and the secret in the link, if there is one.
    pub fn link(&self) -> Option<(String, String)> {
        let text = self.letter["text"].as_str().unwrap();
        let (_, rest) = text.split_once(&format!("{ORIGIN}/#/"))?;
        let (page, token) = rest.split_whitespace().next()?.split_once('/')?;
        Some((page.to_owned(), token.to_owned()))
    }
}

/// Stands in for the email service. It answers from this computer and keeps what it gets.
#[derive(Clone, Default)]
pub struct Postbox {
    posted: Arc<Mutex<Vec<Posted>>>,
    /// What it answers instead of taking the letter, and how long that takes.
    trouble: Arc<Mutex<Option<StatusCode>>>,
    delay: Arc<Mutex<Duration>>,
}

impl Postbox {
    pub async fn open(&self) -> Mailer {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let service = Router::new()
            .route("/v1/send", post(take_letter))
            .with_state(self.clone());
        tokio::spawn(async move { axum::serve(listener, service).await.unwrap() });
        Mailer::at(&format!("http://{address}"))
    }

    pub fn answer_with(&self, status: Option<StatusCode>) {
        *self.trouble.lock().unwrap() = status;
    }

    pub fn take_time(&self, delay: Duration) {
        *self.delay.lock().unwrap() = delay;
    }

    /// Everything since the last time.
    pub fn empty(&self) -> Vec<Posted> {
        std::mem::take(&mut self.posted.lock().unwrap())
    }

    /// The secret in the only letter there is.
    pub fn only_link(&self, to: &str, page: &str) -> String {
        let posted = self.empty();
        assert_eq!(posted.len(), 1, "{posted:?}");
        assert_eq!(posted[0].to(), to);
        let (found, token) = posted[0].link().expect("a letter with a link");
        assert_eq!(found, page);
        token
    }
}

async fn take_letter(
    State(postbox): State<Postbox>,
    headers: HeaderMap,
    Json(letter): Json<Value>,
) -> StatusCode {
    let delay = *postbox.delay.lock().unwrap();
    tokio::time::sleep(delay).await;
    if let Some(status) = *postbox.trouble.lock().unwrap() {
        return status;
    }
    postbox.posted.lock().unwrap().push(Posted {
        token: headers["x-lettermint-token"].to_str().unwrap().to_owned(),
        letter,
    });
    StatusCode::ACCEPTED
}

pub struct Setup {
    pub pool: PgPool,
    pub clock: Arc<TestClock>,
    pub postbox: Postbox,
    pub state: AppState,
    pub app: Router,
}

/// An app with the administrator, another reader (number 2) and a place for emails.
pub async fn setup(pool: PgPool) -> Setup {
    seed_admin(&pool).await;
    assert_eq!(seed_other(&pool).await, 2);
    let clock = TestClock::default_test();
    let postbox = Postbox::default();
    let state = state_with_mail(pool.clone(), clock.clone(), postbox.open().await);
    let app = app(state.clone(), None);
    Setup {
        pool,
        clock,
        postbox,
        state,
        app,
    }
}

impl Setup {
    pub fn later(&self, time: chrono::TimeDelta) {
        self.clock.set(self.clock.now() + time);
    }

    pub async fn post(&self, uri: &str, body: Value, cookie: Option<&str>) -> Response {
        api(&self.app, Method::POST, uri, Some(body), cookie).await
    }

    pub async fn forgot(&self, email: &str) -> Response {
        self.post("/api/auth/forgot-password", json!({"email": email}), None)
            .await
    }

    /// Asks for a new password and returns the secret from the letter.
    pub async fn password_link(&self, email: &str) -> String {
        assert_eq!(self.forgot(email).await.status(), StatusCode::NO_CONTENT);
        self.postbox.only_link(email, "new-password")
    }

    pub async fn invite(&self, email: &str) -> String {
        send_invitation(&self.state, email, Language::Nb)
            .await
            .unwrap();
        self.postbox.only_link(email, "join")
    }

    pub async fn count(&self, table: &str) -> i64 {
        sqlx::query_scalar(&format!("SELECT count(*) FROM {table}"))
            .fetch_one(&self.pool)
            .await
            .unwrap()
    }
}

pub async fn is_signed_in(app: &Router, cookie: &str) -> bool {
    let response = api(app, Method::GET, "/api/auth/session", None, Some(cookie)).await;
    response.status() == StatusCode::OK
}

pub async fn expect_error(response: Response, status: StatusCode, code: &str) {
    assert_eq!(response.status(), status);
    assert_eq!(json_body(response).await["error"]["code"], code);
}

/// A file with the outside of a JPEG picture and a mark to tell it by. Nothing decodes it here.
pub fn jpeg(mark: u8) -> Vec<u8> {
    let start = [0xff, 0xd8, 0xff, 0xfe, 0x00, 0x03, mark];
    let size = [
        0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0xc8, 0x00, 0x90, 1, 1, 0x11, 0,
    ];
    [&start[..], &size, &[0xff, 0xd9]].concat()
}

pub async fn seed_admin(pool: &PgPool) {
    db::admin_init(pool, ADMIN_EMAIL, ADMIN_PASSWORD)
        .await
        .expect("create the administrator");
}

/// Adds an ordinary account and returns its number.
pub async fn seed_other(pool: &PgPool) -> i64 {
    let password_hash = passwords::hash(OTHER_PASSWORD).unwrap();
    let mut connection = pool.acquire().await.unwrap();
    db::create_account(
        &mut connection,
        OTHER_EMAIL,
        &password_hash,
        Language::Nb,
        false,
    )
    .await
    .expect("create another account")
}

pub async fn api(
    app: &Router,
    method: Method,
    uri: &str,
    body: Option<Value>,
    cookie: Option<&str>,
) -> Response {
    let origin = matches!(
        method,
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    )
    .then_some(ORIGIN);
    api_with_origin(app, method, uri, body, cookie, origin).await
}

pub async fn api_with_origin(
    app: &Router,
    method: Method,
    uri: &str,
    body: Option<Value>,
    cookie: Option<&str>,
    origin: Option<&str>,
) -> Response {
    let mut request = Request::builder().method(method).uri(uri);
    if let Some(origin) = origin {
        request = request.header(ORIGIN_HEADER, HeaderValue::from_str(origin).unwrap());
    }
    if let Some(cookie) = cookie {
        request = request.header(COOKIE, HeaderValue::from_str(cookie).unwrap());
    }
    let body = match body {
        Some(body) => {
            request = request.header(CONTENT_TYPE, "application/json");
            Body::from(body.to_string())
        }
        None => Body::empty(),
    };
    app.clone()
        .oneshot(request.body(body).unwrap())
        .await
        .unwrap()
}

pub fn cookie_from(response: &Response) -> Option<String> {
    response
        .headers()
        .get(SET_COOKIE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .map(str::to_string)
}

pub async fn try_login(app: &Router, email: &str, password: &str) -> Response {
    let body = json!({"email": email, "password": password});
    api(app, Method::POST, "/api/auth/login", Some(body), None).await
}

pub async fn login(app: &Router, email: &str, password: &str) -> String {
    let response = try_login(app, email, password).await;
    assert_eq!(response.status(), 200, "login should succeed");
    cookie_from(&response).expect("login must set a session cookie")
}

pub async fn admin_cookie(app: &Router) -> String {
    login(app, ADMIN_EMAIL, ADMIN_PASSWORD).await
}

pub async fn other_cookie(app: &Router) -> String {
    login(app, OTHER_EMAIL, OTHER_PASSWORD).await
}

pub async fn json_body(response: Response) -> Value {
    let body = response.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&body).expect("response body is JSON")
}

pub async fn create_book(app: &Router, cookie: &str, title: &str) -> Value {
    let response = api(
        app,
        Method::POST,
        "/api/books",
        Some(json!({"title": title})),
        Some(cookie),
    )
    .await;
    assert_eq!(response.status(), 201, "book should be created");
    json_body(response).await
}

pub fn reading_body(book_id: i64, date: &str, pages: i32, seconds: i32) -> Value {
    json!({
        "bookId": book_id,
        "activityDate": date,
        "pages": pages,
        "activeSeconds": seconds,
    })
}

pub async fn create_reading(
    app: &Router,
    cookie: &str,
    book_id: i64,
    activity_date: &str,
    pages: i32,
    active_seconds: i32,
) -> Response {
    api(
        app,
        Method::POST,
        "/api/readings",
        Some(reading_body(book_id, activity_date, pages, active_seconds)),
        Some(cookie),
    )
    .await
}

/// True once a request to the database waits for a lock, false if the task ends without that.
pub async fn waits_for_a_lock<T>(pool: &PgPool, task: &tokio::task::JoinHandle<T>) -> bool {
    while !task.is_finished() {
        let waiting: bool = sqlx::query_scalar(
            "SELECT EXISTS (
                 SELECT 1 FROM pg_stat_activity
                 WHERE datname = current_database() AND wait_event_type = 'Lock'
             )",
        )
        .fetch_one(pool)
        .await
        .unwrap();
        if waiting {
            return true;
        }
    }
    false
}

/// The files of a built app, in a folder of their own.
pub struct StaticFixture {
    pub dir: PathBuf,
}

impl StaticFixture {
    pub fn new() -> Self {
        // Tests in one file run at the same time in one process, so a clock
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
}

impl Drop for StaticFixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}
