mod common;

use std::time::Duration;

use axum::http::{Method, StatusCode};
use chrono::{TimeZone, Utc};
use common::{
    TestClock, api, app_cookie, create_book, create_reading, json_body, login, seed_access,
    test_app,
};
use serde_json::{Value, json};
use sqlx::PgPool;

fn reading_body(book_id: i64, date: &str, pages: i32, seconds: i32) -> Value {
    json!({
        "bookId": book_id,
        "activityDate": date,
        "pages": pages,
        "activeSeconds": seconds
    })
}

#[sqlx::test]
async fn manual_readings_validate_persist_and_belong_to_the_shared_workspace(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::default_test();
    let app = test_app(pool.clone(), clock.clone());
    let cookie = app_cookie(&app).await;

    let book = create_book(&app, &cookie, "  Månebok  ").await;
    let book_id = book["id"].as_i64().unwrap();
    assert_eq!(book["title"], "Månebok");

    let duplicate = api(
        &app,
        Method::POST,
        "/api/books",
        Some(json!({"title": "månebok"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(duplicate.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(duplicate).await["error"]["code"], "book_exists");

    for title in ["   ", &"x".repeat(201)] {
        let response = api(
            &app,
            Method::POST,
            "/api/books",
            Some(json!({"title": title})),
            Some(&cookie),
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    }

    let invalid_payloads = [
        json!({"bookId": book_id, "activityDate": "2026-12-20", "pages": 1.5, "activeSeconds": 60}),
        reading_body(book_id, "2026-12-20", 0, 60),
        reading_body(book_id, "2026-12-20", 1, 0),
        reading_body(book_id, "2026-12-22", 1, 60),
        reading_body(book_id, "2026-13-01", 1, 60),
    ];
    for payload in invalid_payloads {
        let response = api(
            &app,
            Method::POST,
            "/api/readings",
            Some(payload),
            Some(&cookie),
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(
            json_body(response).await["error"]["code"],
            "validation_error"
        );
    }

    let missing_book = create_reading(&app, &cookie, 999_999, "2026-12-20", 1, 60).await;
    assert_eq!(missing_book.status(), StatusCode::NOT_FOUND);
    assert_eq!(
        json_body(missing_book).await["error"]["code"],
        "book_not_found"
    );

    let saved = create_reading(&app, &cookie, book_id, "2026-12-20", 2, 480).await;
    assert_eq!(saved.status(), StatusCode::CREATED);
    let saved = json_body(saved).await;
    assert_eq!(saved["bookTitle"], "Månebok");
    assert_eq!(saved["activityDate"], "2026-12-20");
    assert_eq!(saved["pages"], 2);
    assert_eq!(saved["activeSeconds"], 480);
    assert_eq!(saved["secondsPerPage"].as_f64(), Some(240.0));

    let stored: i64 = sqlx::query_scalar("SELECT count(*) FROM reading_records")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(stored, 1);

    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await).await;
    assert_eq!(progress["summary"]["totalSeconds"], 480);
    assert_eq!(progress["summary"]["totalPages"], 2);
    assert_eq!(progress["summary"]["secondsPerPage"].as_f64(), Some(240.0));
    assert_eq!(progress["summary"]["currentStreakDays"], 1);
    assert_eq!(progress["readings"].as_array().unwrap().len(), 1);

    let logout = api(&app, Method::POST, "/api/auth/logout", None, Some(&cookie)).await;
    assert_eq!(logout.status(), StatusCode::NO_CONTENT);
    let again = login(&app, common::APP_PASSWORD).await.unwrap();
    let after_relogin =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&again)).await).await;
    assert_eq!(after_relogin, progress);
}

#[sqlx::test]
async fn summary_uses_total_seconds_over_total_pages(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book = create_book(&app, &cookie, "Månebok").await;
    let book_id = book["id"].as_i64().unwrap();

    for (pages, seconds) in [(1, 10 * 60), (2, 8 * 60)] {
        let response = create_reading(&app, &cookie, book_id, "2026-12-21", pages, seconds).await;
        assert_eq!(response.status(), StatusCode::CREATED);
    }

    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await).await;
    assert_eq!(progress["summary"]["totalSeconds"], 18 * 60);
    assert_eq!(progress["summary"]["totalPages"], 3);
    assert_eq!(progress["summary"]["secondsPerPage"].as_f64(), Some(360.0));
    assert_ne!(progress["summary"]["secondsPerPage"].as_f64(), Some(420.0));
    assert_eq!(
        progress["readings"][0]["secondsPerPage"].as_f64(),
        Some(600.0)
    );
    assert_eq!(
        progress["readings"][1]["secondsPerPage"].as_f64(),
        Some(240.0)
    );
    assert_eq!(progress["summary"]["currentStreakDays"], 1);
}

#[sqlx::test]
async fn streak_counts_unique_consecutive_dates_and_history_can_rebuild_it(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    for (date, pages, seconds, expected) in [
        ("2026-12-21", 1, 60, 1),
        ("2026-12-20", 1, 60, 2),
        ("2026-12-21", 1, 60, 2),
        ("2026-12-19", 1, 60, 3),
    ] {
        let response = create_reading(&app, &cookie, book_id, date, pages, seconds).await;
        assert_eq!(response.status(), StatusCode::CREATED);
        let progress =
            json_body(api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await).await;
        assert_eq!(
            progress["summary"]["currentStreakDays"].as_i64(),
            Some(expected),
            "after adding {date}"
        );
    }
}

#[sqlx::test]
async fn missing_day_breaks_the_run_until_it_is_filled(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    for (date, expected) in [("2026-12-21", 1), ("2026-12-19", 1), ("2026-12-20", 3)] {
        let response = create_reading(&app, &cookie, book_id, date, 1, 60).await;
        assert_eq!(response.status(), StatusCode::CREATED);
        let progress =
            json_body(api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await).await;
        assert_eq!(progress["summary"]["currentStreakDays"], expected);
    }
}

#[sqlx::test]
async fn oslo_day_controls_today_and_future_date_validation(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::new(Utc.with_ymd_and_hms(2026, 12, 21, 23, 30, 0).unwrap());
    let app = test_app(pool, clock);
    let cookie = app_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    let empty = json_body(api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await).await;
    assert_eq!(empty["today"], "2026-12-22");

    let today = create_reading(&app, &cookie, book_id, "2026-12-22", 1, 60).await;
    assert_eq!(today.status(), StatusCode::CREATED);
    let future = create_reading(&app, &cookie, book_id, "2026-12-23", 1, 60).await;
    assert_eq!(future.status(), StatusCode::UNPROCESSABLE_ENTITY);
}

fn numbered_body(book_id: i64, seconds: i32, request_id: &str) -> Value {
    let mut body = reading_body(book_id, "2026-12-21", 1, seconds);
    body["requestId"] = json!(request_id);
    body
}

#[sqlx::test]
async fn a_reading_sent_twice_is_stored_once(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let send = |body: Value| {
        api(
            &app,
            Method::POST,
            "/api/readings",
            Some(body),
            Some(&cookie),
        )
    };

    let first = send(numbered_body(book_id, 240, "page-1")).await;
    assert_eq!(first.status(), StatusCode::CREATED);
    let first = json_body(first).await;
    assert!(first.get("requestId").is_none());

    let again = send(numbered_body(book_id, 240, "page-1")).await;
    assert_eq!(again.status(), StatusCode::OK);
    assert_eq!(json_body(again).await, first);

    // An equal page with its own id is another page.
    let next = send(numbered_body(book_id, 240, "page-2")).await;
    assert_eq!(next.status(), StatusCode::CREATED);
    // Readings without an id never collide with each other.
    for _ in 0..2 {
        let plain = send(reading_body(book_id, "2026-12-21", 1, 60)).await;
        assert_eq!(plain.status(), StatusCode::CREATED);
    }

    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await).await;
    assert_eq!(progress["summary"]["totalPages"], 4);
}

/// Sends a reading while an earlier attempt with the same id is still being
/// stored, and lets that attempt end as `earlier_succeeds` says.
async fn send_during_an_earlier_attempt(pool: PgPool, earlier_succeeds: bool) -> StatusCode {
    seed_access(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    let mut earlier = pool.begin().await.unwrap();
    sqlx::query(
        "INSERT INTO reading_records (book_id, activity_date, pages, active_seconds, request_id)
         VALUES ($1, DATE '2026-12-21', 1, 200, 'page-1')",
    )
    .bind(book_id)
    .execute(&mut *earlier)
    .await
    .unwrap();

    let again = tokio::spawn({
        let (app, cookie) = (app.clone(), cookie.clone());
        async move {
            let body = numbered_body(book_id, 200, "page-1");
            api(
                &app,
                Method::POST,
                "/api/readings",
                Some(body),
                Some(&cookie),
            )
            .await
            .status()
        }
    });
    let mut waiting = false;
    for _ in 0..500 {
        waiting = sqlx::query_scalar(
            "SELECT EXISTS (
                 SELECT 1 FROM pg_stat_activity
                 WHERE datname = current_database() AND wait_event_type = 'Lock'
             )",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        if waiting {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(waiting, "the second attempt must wait for the first");

    if earlier_succeeds {
        earlier.commit().await.unwrap();
    } else {
        earlier.rollback().await.unwrap();
    }
    let status = again.await.unwrap();
    let stored: i64 = sqlx::query_scalar("SELECT count(*) FROM reading_records")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(stored, 1);
    status
}

#[sqlx::test]
async fn a_repeat_waits_for_the_attempt_that_is_being_stored(pool: PgPool) {
    let status = send_during_an_earlier_attempt(pool, true).await;
    assert_eq!(status, StatusCode::OK);
}

#[sqlx::test]
async fn a_repeat_stores_the_reading_when_the_earlier_attempt_fails(pool: PgPool) {
    let status = send_during_an_earlier_attempt(pool, false).await;
    assert_eq!(status, StatusCode::CREATED);
}

#[sqlx::test]
async fn a_late_repeat_neither_undoes_a_correction_nor_brings_back_a_deleted_reading(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let send = |body: Value| {
        api(
            &app,
            Method::POST,
            "/api/readings",
            Some(body),
            Some(&cookie),
        )
    };

    let saved = json_body(send(numbered_body(book_id, 240, "page-1")).await).await;
    let uri = format!("/api/readings/{}", saved["id"]);
    let corrected = api(
        &app,
        Method::PATCH,
        &uri,
        Some(reading_body(book_id, "2026-12-20", 2, 300)),
        Some(&cookie),
    )
    .await;
    assert_eq!(corrected.status(), StatusCode::OK);
    let repeat = send(numbered_body(book_id, 240, "page-1")).await;
    assert_eq!(repeat.status(), StatusCode::OK);
    assert_eq!(json_body(repeat).await["pages"], 2);

    let deleted = api(&app, Method::DELETE, &uri, None, Some(&cookie)).await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);
    let repeat = send(numbered_body(book_id, 240, "page-1")).await;
    assert_eq!(repeat.status(), StatusCode::OK);
    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await).await;
    assert_eq!(progress["summary"]["totalPages"], 0);
}

#[sqlx::test]
async fn request_ids_are_short_plain_text(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    for request_id in ["", "to ord", "æ", &"x".repeat(65)] {
        let response = api(
            &app,
            Method::POST,
            "/api/readings",
            Some(numbered_body(book_id, 60, request_id)),
            Some(&cookie),
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    }
}
