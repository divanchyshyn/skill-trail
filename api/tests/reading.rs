mod common;

use axum::http::{Method, StatusCode};
use chrono::{TimeZone, Utc};
use common::{
    TestClock, adult_cookie, api, child_cookie, create_book, create_reading, json_body, login,
    seed_accounts, test_app,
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
async fn manual_readings_validate_persist_and_are_shared_but_not_child_editable(pool: PgPool) {
    seed_accounts(&pool).await;
    let clock = TestClock::default_test();
    let app = test_app(pool.clone(), clock.clone());
    let adult = adult_cookie(&app).await;

    let book = create_book(&app, &adult, "  Månebok  ").await;
    let book_id = book["id"].as_i64().unwrap();
    assert_eq!(book["title"], "Månebok");

    let duplicate = api(
        &app,
        Method::POST,
        "/api/books",
        Some(json!({"title": "månebok"})),
        Some(&adult),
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
            Some(&adult),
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
            Some(&adult),
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(
            json_body(response).await["error"]["code"],
            "validation_error"
        );
    }

    let missing_book = create_reading(&app, &adult, 999_999, "2026-12-20", 1, 60).await;
    assert_eq!(missing_book.status(), StatusCode::NOT_FOUND);
    assert_eq!(
        json_body(missing_book).await["error"]["code"],
        "book_not_found"
    );

    let saved = create_reading(&app, &adult, book_id, "2026-12-20", 2, 480).await;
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

    let adult_progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(adult_progress["summary"]["totalSeconds"], 480);
    assert_eq!(adult_progress["summary"]["totalPages"], 2);
    assert_eq!(
        adult_progress["summary"]["secondsPerPage"].as_f64(),
        Some(240.0)
    );
    assert_eq!(adult_progress["summary"]["currentStreakDays"], 1);
    assert_eq!(adult_progress["readings"].as_array().unwrap().len(), 1);

    let child = child_cookie(&app).await;
    let child_progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&child)).await).await;
    assert_eq!(child_progress, adult_progress);
    let books = json_body(api(&app, Method::GET, "/api/books", None, Some(&child)).await).await;
    assert_eq!(books.as_array().unwrap().len(), 1);

    let child_write = api(
        &app,
        Method::POST,
        "/api/readings",
        Some(reading_body(book_id, "2026-12-20", 1, 60)),
        Some(&child),
    )
    .await;
    assert_eq!(child_write.status(), StatusCode::FORBIDDEN);

    for method in [Method::PATCH, Method::DELETE] {
        let response = api(
            &app,
            method,
            "/api/readings/1",
            Some(json!({"pages": 99})),
            Some(&child),
        )
        .await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }

    let logout = api(&app, Method::POST, "/api/auth/logout", None, Some(&adult)).await;
    assert_eq!(logout.status(), StatusCode::NO_CONTENT);
    let adult_again = login(&app, "adult", common::ADULT_PASSWORD).await.unwrap();
    let after_relogin =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult_again)).await).await;
    assert_eq!(after_relogin, adult_progress);
}

#[sqlx::test]
async fn summary_uses_total_seconds_over_total_pages(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let book = create_book(&app, &adult, "Månebok").await;
    let book_id = book["id"].as_i64().unwrap();

    for (pages, seconds) in [(1, 10 * 60), (2, 8 * 60)] {
        let response = create_reading(&app, &adult, book_id, "2026-12-21", pages, seconds).await;
        assert_eq!(response.status(), StatusCode::CREATED);
    }

    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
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
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let book_id = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    for (date, pages, seconds, expected) in [
        ("2026-12-21", 1, 60, 1),
        ("2026-12-20", 1, 60, 2),
        ("2026-12-21", 1, 60, 2),
        ("2026-12-19", 1, 60, 3),
    ] {
        let response = create_reading(&app, &adult, book_id, date, pages, seconds).await;
        assert_eq!(response.status(), StatusCode::CREATED);
        let progress =
            json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
        assert_eq!(
            progress["summary"]["currentStreakDays"].as_i64(),
            Some(expected),
            "after adding {date}"
        );
    }
}

#[sqlx::test]
async fn missing_day_breaks_the_run_until_it_is_filled(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let book_id = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    for (date, expected) in [("2026-12-21", 1), ("2026-12-19", 1), ("2026-12-20", 3)] {
        let response = create_reading(&app, &adult, book_id, date, 1, 60).await;
        assert_eq!(response.status(), StatusCode::CREATED);
        let progress =
            json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
        assert_eq!(progress["summary"]["currentStreakDays"], expected);
    }
}

#[sqlx::test]
async fn oslo_day_controls_today_and_future_date_validation(pool: PgPool) {
    seed_accounts(&pool).await;
    let clock = TestClock::new(Utc.with_ymd_and_hms(2026, 12, 21, 23, 30, 0).unwrap());
    let app = test_app(pool, clock);
    let adult = adult_cookie(&app).await;
    let book_id = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    let empty = json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(empty["today"], "2026-12-22");

    let today = create_reading(&app, &adult, book_id, "2026-12-22", 1, 60).await;
    assert_eq!(today.status(), StatusCode::CREATED);
    let future = create_reading(&app, &adult, book_id, "2026-12-23", 1, 60).await;
    assert_eq!(future.status(), StatusCode::UNPROCESSABLE_ENTITY);
}
