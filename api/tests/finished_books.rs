mod common;

use axum::http::{Method, StatusCode};
use chrono::{TimeZone, Utc};
use common::{
    TestClock, admin_cookie, api, create_book, create_reading, json_body, seed_admin, test_app,
};
use serde_json::{Value, json};
use sqlx::PgPool;

fn finish_body(date: &str) -> Value {
    json!({"finishedOn": date})
}

async fn finish(
    app: &axum::Router,
    cookie: &str,
    book_id: i64,
    date: &str,
) -> axum::response::Response {
    api(
        app,
        Method::PUT,
        &format!("/api/books/{book_id}/finish"),
        Some(finish_body(date)),
        Some(cookie),
    )
    .await
}

async fn progress(app: &axum::Router, cookie: &str) -> Value {
    json_body(api(app, Method::GET, "/api/progress", None, Some(cookie)).await).await
}

#[sqlx::test]
async fn finished_books_keep_one_date_and_count_without_changing_reading_progress(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = admin_cookie(&app).await;
    let moon = create_book(&app, &cookie, "Månebok").await;
    let moon_id = moon["id"].as_i64().unwrap();
    let night_id = create_book(&app, &cookie, "Nattboken").await["id"]
        .as_i64()
        .unwrap();
    assert!(moon["finishedOn"].is_null());
    assert_eq!(progress(&app, &cookie).await["summary"]["finishedBooks"], 0);

    let signed_out = finish(&app, "", moon_id, "2026-12-20").await;
    assert_eq!(signed_out.status(), StatusCode::UNAUTHORIZED);
    let missing = finish(&app, &cookie, 999_999, "2026-12-20").await;
    assert_eq!(missing.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(missing).await["error"]["code"], "book_not_found");
    let future = finish(&app, &cookie, moon_id, "2026-12-22").await;
    assert_eq!(future.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let invalid = finish(&app, &cookie, moon_id, "2026-12-xx").await;
    assert_eq!(invalid.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(progress(&app, &cookie).await["summary"]["finishedBooks"], 0);

    let finished = finish(&app, &cookie, moon_id, "2026-12-20").await;
    assert_eq!(finished.status(), StatusCode::OK);
    let finished = json_body(finished).await;
    assert_eq!(finished["title"], "Månebok");
    assert_eq!(finished["finishedOn"], "2026-12-20");

    let after_finish = progress(&app, &cookie).await;
    assert_eq!(after_finish["summary"]["finishedBooks"], 1);
    assert_eq!(after_finish["summary"]["totalSeconds"], 0);
    assert_eq!(after_finish["summary"]["currentStreakDays"], 0);

    let changed = finish(&app, &cookie, moon_id, "2026-12-19").await;
    assert_eq!(changed.status(), StatusCode::OK);
    assert_eq!(json_body(changed).await["finishedOn"], "2026-12-19");
    assert_eq!(
        progress(&app, &cookie).await["summary"]["finishedBooks"],
        1,
        "changing a date must not count the book again"
    );
    let repeated = finish(&app, &cookie, moon_id, "2026-12-19").await;
    assert_eq!(repeated.status(), StatusCode::OK);
    assert_eq!(progress(&app, &cookie).await["summary"]["finishedBooks"], 1);

    assert_eq!(
        finish(&app, &cookie, night_id, "2026-12-21").await.status(),
        StatusCode::OK
    );
    let reading = create_reading(&app, &cookie, moon_id, "2026-12-21", 2, 480).await;
    assert_eq!(reading.status(), StatusCode::CREATED);
    let with_reading = progress(&app, &cookie).await;
    assert_eq!(with_reading["summary"]["finishedBooks"], 2);
    assert_eq!(with_reading["summary"]["totalSeconds"], 480);
    assert_eq!(with_reading["summary"]["currentStreakDays"], 1);

    let renamed = api(
        &app,
        Method::PATCH,
        &format!("/api/books/{moon_id}"),
        Some(json!({"title": "Måneboka"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(renamed.status(), StatusCode::OK);
    assert_eq!(json_body(renamed).await["finishedOn"], "2026-12-19");

    let cleared = api(
        &app,
        Method::DELETE,
        &format!("/api/books/{moon_id}/finish"),
        None,
        Some(&cookie),
    )
    .await;
    assert_eq!(cleared.status(), StatusCode::OK);
    assert!(json_body(cleared).await["finishedOn"].is_null());
    let after_clear = progress(&app, &cookie).await;
    assert_eq!(after_clear["summary"]["finishedBooks"], 1);
    assert_eq!(after_clear["summary"]["totalSeconds"], 480);
    let books = json_body(api(&app, Method::GET, "/api/books", None, Some(&cookie)).await).await;
    assert_eq!(
        books.as_array().unwrap().len(),
        2,
        "clearing keeps the book"
    );
    assert_eq!(
        books
            .as_array()
            .unwrap()
            .iter()
            .filter(|book| book["finishedOn"].is_string())
            .count(),
        1
    );
    let no_such_book = api(
        &app,
        Method::DELETE,
        "/api/books/999999/finish",
        None,
        Some(&cookie),
    )
    .await;
    assert_eq!(no_such_book.status(), StatusCode::NOT_FOUND);

    assert_eq!(
        finish(&app, &cookie, moon_id, "2026-12-21").await.status(),
        StatusCode::OK
    );
    assert_eq!(progress(&app, &cookie).await["summary"]["finishedBooks"], 2);
}

#[sqlx::test]
async fn finish_date_uses_the_oslo_calendar_day(pool: PgPool) {
    seed_admin(&pool).await;
    let clock = TestClock::new(Utc.with_ymd_and_hms(2026, 12, 21, 23, 30, 0).unwrap());
    let app = test_app(pool, clock);
    let cookie = admin_cookie(&app).await;
    let book_id = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();

    let today_in_oslo = finish(&app, &cookie, book_id, "2026-12-22").await;
    assert_eq!(today_in_oslo.status(), StatusCode::OK);
    let tomorrow_in_oslo = finish(&app, &cookie, book_id, "2026-12-23").await;
    assert_eq!(tomorrow_in_oslo.status(), StatusCode::UNPROCESSABLE_ENTITY);
}
