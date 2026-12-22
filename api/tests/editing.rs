mod common;

use axum::http::{Method, StatusCode};
use common::{
    TestClock, adult_cookie, api, child_cookie, create_book, create_reading, json_body,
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
async fn adult_can_correct_and_soft_delete_a_reading_and_database_can_restore_it(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let child = child_cookie(&app).await;
    let moon_book = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let night_book = create_book(&app, &adult, "Nattboken").await["id"]
        .as_i64()
        .unwrap();

    let created = create_reading(&app, &adult, moon_book, "2026-12-20", 2, 480).await;
    assert_eq!(created.status(), StatusCode::CREATED);
    let created = json_body(created).await;
    let id = created["id"].as_i64().unwrap();
    let edit_uri = format!("/api/readings/{id}");
    let corrected = reading_body(night_book, "2026-12-21", 4, 720);

    for method in [Method::PATCH, Method::DELETE] {
        let body = (method == Method::PATCH).then(|| corrected.clone());
        let signed_out = api(&app, method.clone(), &edit_uri, body.clone(), None).await;
        assert_eq!(signed_out.status(), StatusCode::UNAUTHORIZED);
        let forbidden = api(&app, method, &edit_uri, body, Some(&child)).await;
        assert_eq!(forbidden.status(), StatusCode::FORBIDDEN);
        assert_eq!(json_body(forbidden).await["error"]["code"], "forbidden");
    }

    let changed = api(
        &app,
        Method::PATCH,
        &edit_uri,
        Some(corrected.clone()),
        Some(&adult),
    )
    .await;
    assert_eq!(changed.status(), StatusCode::OK);
    let changed = json_body(changed).await;
    assert_eq!(changed["id"], id);
    assert_eq!(changed["bookId"], night_book);
    assert_eq!(changed["bookTitle"], "Nattboken");
    assert_eq!(changed["activityDate"], "2026-12-21");
    assert_eq!(changed["pages"], 4);
    assert_eq!(changed["activeSeconds"], 720);
    assert_eq!(changed["secondsPerPage"], 180.0);

    let stored: (i64, i32, i32, bool) = sqlx::query_as(
        "SELECT book_id, pages, active_seconds, updated_at IS NOT NULL
         FROM reading_records WHERE id = $1",
    )
    .bind(id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(stored, (night_book, 4, 720, true));

    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(progress["summary"]["totalSeconds"], 720);
    assert_eq!(progress["summary"]["totalPages"], 4);
    assert_eq!(progress["summary"]["secondsPerPage"], 180.0);
    assert_eq!(progress["summary"]["currentStreakDays"], 1);
    assert_eq!(progress["readings"].as_array().unwrap().len(), 1);
    assert_eq!(progress["readings"][0]["bookTitle"], "Nattboken");
    assert_eq!(progress["readings"][0]["activityDate"], "2026-12-21");

    let deleted = api(&app, Method::DELETE, &edit_uri, None, Some(&adult)).await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);
    let soft_deleted: bool = sqlx::query_scalar(
        "SELECT deleted_at IS NOT NULL AND updated_at IS NOT NULL
         FROM reading_records WHERE id = $1",
    )
    .bind(id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(soft_deleted);
    let row_count: i64 = sqlx::query_scalar("SELECT count(*) FROM reading_records")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(row_count, 1, "soft deletion must keep the row recoverable");

    let empty = json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(empty["summary"]["totalSeconds"], 0);
    assert_eq!(empty["summary"]["totalPages"], 0);
    assert!(empty["summary"]["secondsPerPage"].is_null());
    assert_eq!(empty["summary"]["currentStreakDays"], 0);
    assert!(empty["readings"].as_array().unwrap().is_empty());
    let child_progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&child)).await).await;
    assert_eq!(child_progress, empty);

    for method in [Method::PATCH, Method::DELETE] {
        let body = (method == Method::PATCH).then(|| corrected.clone());
        let missing = api(&app, method.clone(), &edit_uri, body, Some(&adult)).await;
        assert_eq!(missing.status(), StatusCode::NOT_FOUND, "{method}");
        assert_eq!(
            json_body(missing).await["error"]["code"],
            "reading_not_found"
        );
    }

    let books = json_body(api(&app, Method::GET, "/api/books", None, Some(&adult)).await).await;
    assert_eq!(
        books.as_array().unwrap().len(),
        2,
        "deleting a reading keeps its book"
    );

    sqlx::query("UPDATE reading_records SET deleted_at = NULL WHERE id = $1")
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
    let restored =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(restored["summary"]["totalSeconds"], 720);
    assert_eq!(restored["summary"]["totalPages"], 4);
    assert_eq!(restored["readings"].as_array().unwrap().len(), 1);
    assert_eq!(restored["readings"][0]["id"], id);
    assert_eq!(
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&child)).await).await,
        restored
    );
}

#[sqlx::test]
async fn reading_corrections_validate_before_changing_anything(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let book_id = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let id =
        json_body(create_reading(&app, &adult, book_id, "2026-12-20", 2, 480).await).await["id"]
            .as_i64()
            .unwrap();
    let uri = format!("/api/readings/{id}");

    let invalid = [
        (
            json!({"bookId": book_id, "activityDate": "2026-12-21", "pages": 0, "activeSeconds": 60}),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            json!({"bookId": book_id, "activityDate": "2026-12-21", "pages": 1, "activeSeconds": 0}),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            json!({"bookId": book_id, "activityDate": "2026-12-22", "pages": 1, "activeSeconds": 60}),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            json!({"bookId": book_id, "activityDate": "2026-12-21", "pages": 1.5, "activeSeconds": 60}),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            json!({"bookId": book_id, "activityDate": "2026-12-21", "pages": 1, "activeSeconds": 60, "extra": true}),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            reading_body(999_999, "2026-12-21", 1, 60),
            StatusCode::NOT_FOUND,
        ),
    ];
    for (body, expected) in invalid {
        let response = api(&app, Method::PATCH, &uri, Some(body), Some(&adult)).await;
        assert_eq!(response.status(), expected);
        if expected == StatusCode::NOT_FOUND {
            assert_eq!(json_body(response).await["error"]["code"], "book_not_found");
        }
    }

    let missing = api(
        &app,
        Method::PATCH,
        "/api/readings/999999",
        Some(reading_body(book_id, "2026-12-21", 1, 60)),
        Some(&adult),
    )
    .await;
    assert_eq!(missing.status(), StatusCode::NOT_FOUND);
    assert_eq!(
        json_body(missing).await["error"]["code"],
        "reading_not_found"
    );

    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(progress["summary"]["totalSeconds"], 480);
    assert_eq!(progress["summary"]["totalPages"], 2);
    assert_eq!(progress["readings"][0]["activityDate"], "2026-12-20");
    assert_eq!(progress["readings"][0]["pages"], 2);
    assert_eq!(progress["readings"][0]["activeSeconds"], 480);
}

#[sqlx::test]
async fn deleting_one_reading_leaves_the_other_active_and_recalculates_the_streak(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let book_id = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let keep_id = json_body(create_reading(&app, &adult, book_id, "2026-12-20", 2, 480).await)
        .await["id"]
        .as_i64()
        .unwrap();
    let delete_id = json_body(create_reading(&app, &adult, book_id, "2026-12-21", 1, 60).await)
        .await["id"]
        .as_i64()
        .unwrap();

    let before = json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(before["summary"]["currentStreakDays"], 2);

    let deleted = api(
        &app,
        Method::DELETE,
        &format!("/api/readings/{delete_id}"),
        None,
        Some(&adult),
    )
    .await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);
    let after = json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(after["summary"]["totalSeconds"], 480);
    assert_eq!(after["summary"]["totalPages"], 2);
    assert_eq!(after["summary"]["currentStreakDays"], 1);
    assert_eq!(after["readings"].as_array().unwrap().len(), 1);
    assert_eq!(after["readings"][0]["id"], keep_id);
}

#[sqlx::test]
async fn adult_can_correct_a_book_title_without_changing_its_records(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let child = child_cookie(&app).await;
    let book_id = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let other_id = create_book(&app, &adult, "Nattboken").await["id"]
        .as_i64()
        .unwrap();
    let reading_id = json_body(create_reading(&app, &adult, book_id, "2026-12-20", 2, 480).await)
        .await["id"]
        .as_i64()
        .unwrap();
    let uri = format!("/api/books/{book_id}");

    let child_edit = api(
        &app,
        Method::PATCH,
        &uri,
        Some(json!({"title": "Ny tittel"})),
        Some(&child),
    )
    .await;
    assert_eq!(child_edit.status(), StatusCode::FORBIDDEN);

    let renamed = api(
        &app,
        Method::PATCH,
        &uri,
        Some(json!({"title": "  Måneboka  "})),
        Some(&adult),
    )
    .await;
    assert_eq!(renamed.status(), StatusCode::OK);
    let renamed = json_body(renamed).await;
    assert_eq!(renamed["id"], book_id);
    assert_eq!(renamed["title"], "Måneboka");

    let progress =
        json_body(api(&app, Method::GET, "/api/progress", None, Some(&adult)).await).await;
    assert_eq!(progress["readings"][0]["id"], reading_id);
    assert_eq!(progress["readings"][0]["bookId"], book_id);
    assert_eq!(progress["readings"][0]["bookTitle"], "Måneboka");
    assert_eq!(progress["summary"]["totalSeconds"], 480);

    let other_uri = format!("/api/books/{other_id}");
    let duplicate = api(
        &app,
        Method::PATCH,
        &other_uri,
        Some(json!({"title": "måneboka"})),
        Some(&adult),
    )
    .await;
    assert_eq!(duplicate.status(), StatusCode::CONFLICT);
    assert_eq!(json_body(duplicate).await["error"]["code"], "book_exists");
    let other_title: String = sqlx::query_scalar("SELECT title FROM books WHERE id = $1")
        .bind(other_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(other_title, "Nattboken");

    for title in ["   ", &"x".repeat(201)] {
        let invalid = api(
            &app,
            Method::PATCH,
            &uri,
            Some(json!({"title": title})),
            Some(&adult),
        )
        .await;
        assert_eq!(invalid.status(), StatusCode::UNPROCESSABLE_ENTITY);
    }

    let missing = api(
        &app,
        Method::PATCH,
        "/api/books/999999",
        Some(json!({"title": "Savnet"})),
        Some(&adult),
    )
    .await;
    assert_eq!(missing.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(missing).await["error"]["code"], "book_not_found");
}
