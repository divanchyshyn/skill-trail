//! What a stranger or a reader can use up, and that it does not stop the others.

mod common;

use std::{fs, sync::Arc};

use axum::{
    Router,
    body::Body,
    http::{Method, Request, StatusCode, header::RETRY_AFTER},
    response::Response,
};
use chrono::{NaiveDate, TimeZone, Utc};
use common::{
    ORIGIN, StaticFixture, TestClock, admin_cookie, api, create_book, create_reading, expect_error,
    json_body, other_cookie, seed_admin, seed_other, test_app,
};
use http_body_util::BodyExt;
use serde_json::json;
use skill_trail::{api::app, state::AppState};
use sqlx::PgPool;
use tower::ServiceExt;

const FULL_DAY: i64 = 2_000_000_000;
/// Larger than what an instance keeps to itself before it stores the amount.
const LARGE: usize = 6_000_000;

async fn ask(app: &Router, method: Method, uri: &str, forwarded: &str) -> Response {
    let request = Request::builder()
        .method(method)
        .uri(uri)
        .header("x-forwarded-for", forwarded)
        .body(Body::empty())
        .unwrap();
    app.clone().oneshot(request).await.unwrap()
}

/// Asks for a file and takes all of it. What nobody takes is not sent.
async fn load(app: &Router, uri: &str, forwarded: &str) -> StatusCode {
    let response = ask(app, Method::GET, uri, forwarded).await;
    let status = response.status();
    response.into_body().collect().await.unwrap();
    status
}

fn app_with_large_file(pool: &PgPool, fixture: &StaticFixture) -> Router {
    fs::write(fixture.dir.join("assets/large.js"), vec![b' '; LARGE]).unwrap();
    fresh_instance(pool, fixture, TestClock::default_test())
}

fn fresh_instance(pool: &PgPool, fixture: &StaticFixture, clock: Arc<TestClock>) -> Router {
    let state = AppState::with_clock(pool.clone(), ORIGIN, false, clock);
    app(state, Some(fixture.dir.clone()))
}

async fn stored_bytes(pool: &PgPool) -> Vec<(NaiveDate, i64)> {
    sqlx::query_as("SELECT day, bytes FROM traffic ORDER BY day")
        .fetch_all(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn one_address_that_asks_all_the_time_has_to_wait(pool: PgPool) {
    let app = test_app(pool, TestClock::default_test());
    let mut allowed = 0;
    let refused = loop {
        // Whatever the sender writes in front does not make it somebody else.
        let forged = format!("198.51.100.{}, 203.0.113.7", allowed % 250);
        let response = ask(&app, Method::GET, "/api/auth/session", &forged).await;
        if response.status() != StatusCode::UNAUTHORIZED {
            break response;
        }
        allowed += 1;
        assert!(allowed < 5_000, "nobody was stopped");
    };
    assert!(allowed >= 600, "only {allowed} requests were allowed");
    assert_eq!(refused.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(refused.headers().contains_key(RETRY_AFTER));
    assert_eq!(
        json_body(refused).await["error"]["code"],
        "too_many_requests"
    );

    let other = ask(&app, Method::GET, "/api/auth/session", "203.0.113.8").await;
    assert_eq!(other.status(), StatusCode::UNAUTHORIZED);
}

#[sqlx::test]
async fn one_address_cannot_load_everything_that_is_left_for_the_day(pool: PgPool) {
    let fixture = StaticFixture::new();
    let app = app_with_large_file(&pool, &fixture);
    let mut allowed = 0;
    let refused = loop {
        let status = load(&app, "/assets/large.js", "203.0.113.7").await;
        if status != StatusCode::OK {
            break status;
        }
        allowed += 1;
        assert!(allowed < 100, "nobody was stopped");
    };
    assert_eq!(refused, StatusCode::TOO_MANY_REQUESTS);
    // 300 MB, and perhaps one more for what has grown back since the first.
    assert!((49..=51).contains(&allowed), "{allowed} files were allowed");
    let other = load(&app, "/assets/large.js", "203.0.113.8").await;
    assert_eq!(other, StatusCode::OK);
}

#[sqlx::test]
async fn files_stop_for_strangers_when_the_day_is_used_up(pool: PgPool) {
    let fixture = StaticFixture::new();
    fs::write(fixture.dir.join("assets/large.js"), vec![b' '; LARGE]).unwrap();
    let clock = TestClock::default_test();
    let app = fresh_instance(&pool, &fixture, clock.clone());
    let today = NaiveDate::from_ymd_opt(2026, 12, 21).unwrap();
    sqlx::query("INSERT INTO traffic (day, bytes) VALUES ($1, $2)")
        .bind(today)
        .bind(FULL_DAY - 1)
        .execute(&pool)
        .await
        .unwrap();

    // An instance that has just started learns with its first few megabytes what was sent before.
    let first = load(&app, "/assets/large.js", "203.0.113.7").await;
    assert_eq!(first, StatusCode::OK);
    for uri in ["/assets/large.js", "/assets/app.js", "/icon-192.png"] {
        let refused = ask(&app, Method::GET, uri, "203.0.113.8").await;
        assert_eq!(refused.status(), StatusCode::SERVICE_UNAVAILABLE, "{uri}");
        assert_eq!(refused.headers()["cache-control"], "no-store", "{uri}");
        assert!(refused.headers().contains_key("content-security-policy"));
        assert_eq!(
            json_body(refused).await["error"]["code"],
            "closed_for_today"
        );
    }

    // Everybody still gets the page and can sign in, and then the files as well.
    let page = ask(&app, Method::GET, "/", "203.0.113.8").await;
    assert_eq!(page.status(), StatusCode::OK);
    seed_admin(&pool).await;
    let cookie = admin_cookie(&app).await;
    for uri in ["/api/progress", "/assets/large.js", "/icon-192.png"] {
        let response = api(&app, Method::GET, uri, None, Some(&cookie)).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
    }
    let forged = Some("skill_trail_session=not-a-real-one");
    let refused = api(&app, Method::GET, "/assets/app.js", None, forged).await;
    assert_eq!(refused.status(), StatusCode::SERVICE_UNAVAILABLE);

    // Midnight in Oslo, for this instance and for one that starts then.
    clock.set(Utc.with_ymd_and_hms(2026, 12, 21, 23, 0, 0).unwrap());
    for instance in [&app, &fresh_instance(&pool, &fixture, clock.clone())] {
        for _ in 0..2 {
            let status = load(instance, "/assets/large.js", "203.0.113.8").await;
            assert_eq!(status, StatusCode::OK, "it is the next day");
        }
    }
    // The new day has an amount of its own, also for the instance that has seen both.
    sqlx::query("UPDATE traffic SET bytes = $2 WHERE day = $1")
        .bind(today.succ_opt())
        .bind(FULL_DAY)
        .execute(&pool)
        .await
        .unwrap();
    let refused = load(&app, "/assets/large.js", "203.0.113.8").await;
    assert_eq!(refused, StatusCode::SERVICE_UNAVAILABLE);
}

#[sqlx::test]
async fn only_what_is_really_sent_is_counted(pool: PgPool) {
    const PACKED: usize = 5_500_000;
    let fixture = StaticFixture::new();
    let app = app_with_large_file(&pool, &fixture);
    fs::write(fixture.dir.join("assets/large.js.gz"), vec![b' '; PACKED]).unwrap();
    for _ in 0..3 {
        let head = ask(&app, Method::HEAD, "/assets/large.js", "203.0.113.7").await;
        assert_eq!(head.status(), StatusCode::OK);
        // Somebody asks and hangs up at once.
        let dropped = ask(&app, Method::GET, "/assets/large.js", "203.0.113.7").await;
        assert_eq!(dropped.headers()["content-length"], LARGE.to_string());
        let missing = load(&app, "/assets/missing.js", "203.0.113.7").await;
        assert_eq!(missing, StatusCode::NOT_FOUND);
    }
    let save = || load(&app, "/assets/missing.js", "203.0.113.7");
    save().await;
    assert_eq!(stored_bytes(&pool).await, vec![]);

    load(&app, "/assets/large.js", "203.0.113.7").await;
    save().await;
    let today = NaiveDate::from_ymd_opt(2026, 12, 21).unwrap();
    assert_eq!(stored_bytes(&pool).await, vec![(today, LARGE as i64)]);

    let request = Request::builder()
        .uri("/assets/large.js")
        .header("accept-encoding", "gzip")
        .body(Body::empty())
        .unwrap();
    let packed = app.clone().oneshot(request).await.unwrap();
    packed.into_body().collect().await.unwrap();
    save().await;
    let both = (LARGE + PACKED) as i64;
    assert_eq!(stored_bytes(&pool).await, vec![(today, both)]);
}

#[sqlx::test]
async fn what_could_not_be_stored_is_stored_later(pool: PgPool) {
    let fixture = StaticFixture::new();
    let app = app_with_large_file(&pool, &fixture);
    let rename = async |statement: &'static str| {
        sqlx::query(statement).execute(&pool).await.unwrap();
    };
    rename("ALTER TABLE traffic RENAME TO away").await;
    for _ in 0..3 {
        let status = load(&app, "/assets/large.js", "203.0.113.7").await;
        assert_eq!(status, StatusCode::OK);
    }
    rename("ALTER TABLE away RENAME TO traffic").await;
    load(&app, "/assets/missing.js", "203.0.113.7").await;
    let today = NaiveDate::from_ymd_opt(2026, 12, 21).unwrap();
    assert_eq!(stored_bytes(&pool).await, vec![(today, 3 * LARGE as i64)]);
}

#[sqlx::test]
async fn a_long_history_is_sent_compressed(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    seed_admin(&pool).await;
    let cookie = admin_cookie(&app).await;
    let book = create_book(&app, &cookie, "A long one").await["id"].as_i64();
    sqlx::query(
        "INSERT INTO reading_records (account_id, book_id, activity_date, pages, active_seconds)
         SELECT 1, $1, DATE '2026-12-01', 1, 40 + n % 50 FROM generate_series(1, 1000) AS n",
    )
    .bind(book.unwrap())
    .execute(&pool)
    .await
    .unwrap();

    let size = async |encoding: &str| {
        let request = Request::builder()
            .uri("/api/progress")
            .header("cookie", &cookie)
            .header("accept-encoding", encoding)
            .body(Body::empty())
            .unwrap();
        let response = app.clone().oneshot(request).await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let packed = response.headers().get("content-encoding").cloned();
        assert_eq!(packed.is_some(), encoding == "gzip");
        let body = response.into_body().collect().await.unwrap();
        body.to_bytes().len()
    };
    let (plain, packed) = (size("identity").await, size("gzip").await);
    assert!(packed * 5 < plain, "{packed} of {plain} bytes");
}

#[sqlx::test]
async fn an_account_has_room_for_a_thousand_books(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    seed_admin(&pool).await;
    seed_other(&pool).await;
    let cookie = admin_cookie(&app).await;
    sqlx::query(
        "INSERT INTO books (account_id, title)
         SELECT 1, 'Book ' || n FROM generate_series(1, 999) AS n",
    )
    .execute(&pool)
    .await
    .unwrap();

    let add = |title: &'static str, cookie: String| {
        let app = app.clone();
        async move {
            let body = Some(json!({ "title": title }));
            api(&app, Method::POST, "/api/books", body, Some(&cookie)).await
        }
    };
    assert_eq!(
        add("Last", cookie.clone()).await.status(),
        StatusCode::CREATED
    );
    let refused = add("One more", cookie).await;
    assert_eq!(refused.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(refused).await["error"]["code"], "account_full");

    let other = other_cookie(&app).await;
    assert_eq!(add("One more", other).await.status(), StatusCode::CREATED);
}

#[sqlx::test]
async fn an_account_has_room_for_a_hundred_thousand_readings(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    seed_admin(&pool).await;
    let cookie = admin_cookie(&app).await;
    let book = create_book(&app, &cookie, "A long one").await["id"].as_i64();
    let book = book.unwrap();
    // Deleted ones take up room as well.
    sqlx::query(
        "INSERT INTO reading_records
             (account_id, book_id, activity_date, pages, active_seconds, created_at, deleted_at)
         SELECT 1, $1, DATE '2026-12-01', 1, 60, DATE '2026-12-01', now()
         FROM generate_series(1, 99999)",
    )
    .bind(book)
    .execute(&pool)
    .await
    .unwrap();

    let add = |request_id: &str| {
        let body = json!({
            "bookId": book, "activityDate": "2026-12-20", "pages": 1, "activeSeconds": 60,
            "requestId": request_id.repeat(32),
        });
        let (app, cookie) = (app.clone(), cookie.clone());
        async move {
            api(
                &app,
                Method::POST,
                "/api/readings",
                Some(body),
                Some(&cookie),
            )
            .await
        }
    };
    assert_eq!(add("a").await.status(), StatusCode::CREATED);
    let refused = add("b").await;
    assert_eq!(refused.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(refused).await["error"]["code"], "account_full");
    // The one that is stored can still be confirmed to a device that missed the answer.
    assert_eq!(add("a").await.status(), StatusCode::OK);
}

#[sqlx::test]
async fn an_account_cannot_be_filled_with_readings_in_a_day(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    seed_admin(&pool).await;
    let cookie = admin_cookie(&app).await;
    let book = create_book(&app, &cookie, "A long one").await["id"].as_i64();
    let add = || create_reading(&app, &cookie, book.unwrap(), "2026-12-20", 1, 60);
    // Without an id of the client, and deleted at once, they count as well.
    sqlx::query(
        "INSERT INTO reading_records
             (account_id, book_id, activity_date, pages, active_seconds, deleted_at)
         SELECT 1, $1, DATE '2026-12-01', 1, 60, now() FROM generate_series(1, 999)",
    )
    .bind(book)
    .execute(&pool)
    .await
    .unwrap();
    assert_eq!(add().await.status(), StatusCode::CREATED);
    expect_error(add().await, StatusCode::CONFLICT, "account_full").await;

    sqlx::query("UPDATE reading_records SET created_at = created_at - interval '1 day'")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(add().await.status(), StatusCode::CREATED);
}

#[sqlx::test]
async fn questions_to_the_library_and_exports_are_limited_for_each_account(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    seed_admin(&pool).await;
    seed_other(&pool).await;
    let (cookie, other) = (admin_cookie(&app).await, other_cookie(&app).await);
    let search = |cookie: &str| {
        let (app, cookie) = (app.clone(), cookie.to_owned());
        async move {
            let body = Some(json!({ "title": "Any" }));
            let response = api(
                &app,
                Method::POST,
                "/api/covers/search",
                body,
                Some(&cookie),
            )
            .await;
            response.status()
        }
    };
    let export = |cookie: &str| {
        let (app, cookie) = (app.clone(), cookie.to_owned());
        async move {
            let response = api(&app, Method::GET, "/api/export", None, Some(&cookie)).await;
            response.status()
        }
    };

    // There is no library here, so every question that is let through fails.
    for _ in 0..60 {
        assert_eq!(search(&cookie).await, StatusCode::BAD_GATEWAY);
    }
    assert_eq!(search(&cookie).await, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(search(&other).await, StatusCode::BAD_GATEWAY);

    for _ in 0..5 {
        assert_eq!(export(&cookie).await, StatusCode::OK);
    }
    assert_eq!(export(&cookie).await, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(export(&other).await, StatusCode::OK);
}

#[sqlx::test]
async fn an_account_stays_signed_in_on_fifty_devices_at_most(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    seed_admin(&pool).await;
    seed_other(&pool).await;
    sqlx::query(
        "INSERT INTO sessions (account_id, token_hash, expires_at)
         SELECT account, sha256((account || '-' || n)::text::bytea),
                TIMESTAMPTZ '2026-12-22T00:00:00Z' + n * interval '1 minute'
         FROM generate_series(1, 2) AS account, generate_series(1, 60) AS n",
    )
    .execute(&pool)
    .await
    .unwrap();

    let newest = admin_cookie(&app).await;
    let counts: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT account_id, count(*) FROM sessions GROUP BY account_id ORDER BY account_id",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        counts,
        vec![(1, 50), (2, 60)],
        "the other account is left alone"
    );
    let session = api(&app, Method::GET, "/api/auth/session", None, Some(&newest)).await;
    assert_eq!(session.status(), StatusCode::OK);
    let oldest_kept: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sessions WHERE token_hash = sha256('1-12'::bytea))
            AND NOT EXISTS (SELECT 1 FROM sessions WHERE token_hash = sha256('1-11'::bytea))",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(oldest_kept, "the ones unused for longest go first");
}
