mod common;

use axum::{
    Router,
    http::{Method, StatusCode},
};
use common::{
    TestClock, admin_cookie, api, create_book, create_reading, jpeg, json_body, other_cookie,
    reading_body, seed_admin, seed_other, test_app,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;

/// The export of an account, as it is inside the ZIP file.
async fn export(app: &Router, cookie: &str) -> Value {
    let response = api(app, Method::GET, "/api/export", None, Some(cookie)).await;
    assert_eq!(response.status(), StatusCode::OK);
    let file = response.into_body().collect().await.unwrap().to_bytes();
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(file)).unwrap();
    serde_json::from_reader(archive.by_name("skill-trail.json").unwrap()).unwrap()
}

/// Everything an account can see of itself.
async fn view(app: &Router, cookie: &str) -> Vec<Value> {
    let mut seen = Vec::new();
    for uri in ["/api/auth/session", "/api/books", "/api/progress"] {
        let response = api(app, Method::GET, uri, None, Some(cookie)).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
        seen.push(json_body(response).await);
    }
    seen.push(export(app, cookie).await);
    seen
}

async fn rows(pool: &PgPool) -> Value {
    sqlx::query_scalar(
        "SELECT jsonb_build_object(
             'books', (SELECT jsonb_agg(b ORDER BY b.id) FROM books b),
             'covers', (SELECT jsonb_agg(c ORDER BY c.book_id) FROM book_covers c),
             'readings', (SELECT jsonb_agg(r ORDER BY r.id) FROM reading_records r),
             'submarines', (SELECT jsonb_agg(s ORDER BY s.id) FROM submarine s)
         )::text",
    )
    .fetch_one(pool)
    .await
    .map(|text: String| serde_json::from_str(&text).unwrap())
    .unwrap()
}

#[sqlx::test]
async fn one_account_can_neither_see_nor_change_anything_of_another(pool: PgPool) {
    seed_admin(&pool).await;
    seed_other(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let owner = admin_cookie(&app).await;
    let stranger = other_cookie(&app).await;

    let book = create_book(&app, &owner, "Månebok").await["id"].clone();
    let saved = create_reading(&app, &owner, book.as_i64().unwrap(), "2026-12-20", 12, 600).await;
    let reading = json_body(saved).await["id"].clone();
    let mut numbered = reading_body(book.as_i64().unwrap(), "2026-12-21", 1, 60);
    numbered["requestId"] = json!("page-1");
    let saved = api(
        &app,
        Method::POST,
        "/api/readings",
        Some(numbered.clone()),
        Some(&owner),
    )
    .await;
    assert_eq!(saved.status(), StatusCode::CREATED);
    sqlx::query("INSERT INTO book_covers (book_id, image) SELECT id, $1 FROM books")
        .bind(jpeg(1))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE submarine SET name = 'Havfruen' WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE books SET finished_on = '2026-12-20'")
        .execute(&pool)
        .await
        .unwrap();
    let own_book = create_book(&app, &stranger, "Månebok").await["id"].clone();
    let own_reading = create_reading(
        &app,
        &stranger,
        own_book.as_i64().unwrap(),
        "2026-12-21",
        1,
        60,
    )
    .await;
    let own_reading = json_body(own_reading).await["id"].clone();

    let seen = view(&app, &stranger).await;
    assert_eq!(seen[1].as_array().unwrap().len(), 1);
    assert_eq!(seen[1][0]["id"], own_book);
    assert_eq!(seen[2]["summary"]["totalPages"], 1);
    assert_eq!(seen[2]["summary"]["finishedBooks"], 0);
    assert_eq!(seen[3]["submarine"], json!({"name": null, "parts": []}));
    let exported = seen[3]["books"].as_array().unwrap();
    assert_eq!(exported.len(), 1);
    assert_eq!(exported[0]["id"], own_book);
    let exported = seen[3]["readingRecords"].as_array().unwrap();
    assert_eq!(exported.len(), 1);
    assert_eq!(exported[0]["id"], own_reading);
    assert_eq!(
        seen[2]["submarine"],
        json!({"name": null, "parts": [], "waiting": 0, "offer": []})
    );

    let before = rows(&pool).await;
    let date = "2026-12-21";
    let taken = |book: &Value| reading_body(book.as_i64().unwrap(), date, 1, 60);
    for (method, uri, body, code) in [
        (
            Method::PATCH,
            format!("/api/books/{book}"),
            Some(json!({"title": "Min"})),
            "book_not_found",
        ),
        (
            Method::PUT,
            format!("/api/books/{book}/finish"),
            Some(json!({"finishedOn": date})),
            "book_not_found",
        ),
        (
            Method::DELETE,
            format!("/api/books/{book}/finish"),
            None,
            "book_not_found",
        ),
        (
            Method::GET,
            format!("/api/books/{book}/cover"),
            None,
            "cover_not_found",
        ),
        (
            Method::PUT,
            format!("/api/books/{book}/cover"),
            Some(json!({"picture": "URN:NBN:no-nb_digibok_1_C1", "pages": null})),
            "book_not_found",
        ),
        (
            Method::DELETE,
            format!("/api/books/{book}/cover"),
            None,
            "book_not_found",
        ),
        (
            Method::POST,
            "/api/readings".to_owned(),
            Some(taken(&book)),
            "book_not_found",
        ),
        (
            Method::PATCH,
            format!("/api/readings/{reading}"),
            Some(taken(&own_book)),
            "reading_not_found",
        ),
        (
            Method::PATCH,
            format!("/api/readings/{own_reading}"),
            Some(taken(&book)),
            "book_not_found",
        ),
        (
            Method::DELETE,
            format!("/api/readings/{reading}"),
            None,
            "reading_not_found",
        ),
        // Twelve pages would have earned a part, but they are not theirs.
        (
            Method::POST,
            "/api/submarine/parts".to_owned(),
            Some(json!({"part": "light-bar"})),
            "part_not_offered",
        ),
    ] {
        let response = api(&app, method.clone(), &uri, body, Some(&stranger)).await;
        assert!(response.status().is_client_error(), "{method} {uri}");
        assert_eq!(
            json_body(response).await["error"]["code"],
            code,
            "{method} {uri}"
        );
    }

    assert_eq!(rows(&pool).await, before, "nothing may have changed");

    // What the stranger does set stays with the stranger.
    let unchanged = view(&app, &owner).await;
    for (method, uri, body) in [
        (
            Method::PUT,
            "/api/submarine/name",
            json!({"name": "Nautilus"}),
        ),
        (
            Method::PATCH,
            "/api/settings/language",
            json!({"language": "en"}),
        ),
    ] {
        let response = api(&app, method, uri, Some(body), Some(&stranger)).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
    }
    // Also a page with an id that the owner has used for another one.
    let mut page = taken(&own_book);
    page["requestId"] = json!("page-1");
    for status in [StatusCode::CREATED, StatusCode::OK] {
        let response = api(
            &app,
            Method::POST,
            "/api/readings",
            Some(page.clone()),
            Some(&stranger),
        )
        .await;
        assert_eq!(response.status(), status);
        assert_eq!(json_body(response).await["bookId"], own_book);
    }
    assert_eq!(view(&app, &owner).await, unchanged);
}

#[sqlx::test]
async fn every_route_with_records_needs_a_session(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    for (method, uri) in [
        (Method::GET, "/api/auth/session"),
        (Method::PATCH, "/api/settings/language"),
        (Method::GET, "/api/books"),
        (Method::POST, "/api/books"),
        (Method::PATCH, "/api/books/1"),
        (Method::PUT, "/api/books/1/finish"),
        (Method::DELETE, "/api/books/1/finish"),
        (Method::GET, "/api/books/1/cover"),
        (Method::PUT, "/api/books/1/cover"),
        (Method::DELETE, "/api/books/1/cover"),
        (Method::POST, "/api/covers/search"),
        (Method::POST, "/api/readings"),
        (Method::PATCH, "/api/readings/1"),
        (Method::DELETE, "/api/readings/1"),
        (Method::GET, "/api/progress"),
        (Method::POST, "/api/submarine/parts"),
        (Method::PUT, "/api/submarine/name"),
        (Method::GET, "/api/export"),
        (Method::PUT, "/api/account/password"),
        (Method::POST, "/api/account/email"),
        (Method::POST, "/api/account/sign-out-others"),
        (Method::POST, "/api/account/delete"),
        (Method::POST, "/api/links/email"),
    ] {
        for cookie in [None, Some("skill_trail_session=made-up")] {
            let body = (method != Method::GET).then(|| json!({}));
            let response = api(&app, method.clone(), uri, body, cookie).await;
            assert_eq!(
                response.status(),
                StatusCode::UNAUTHORIZED,
                "{method} {uri}"
            );
        }
    }
}

#[sqlx::test]
async fn the_database_keeps_accounts_apart_by_itself(pool: PgPool) {
    seed_admin(&pool).await;
    let other = seed_other(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let owner = admin_cookie(&app).await;
    let book = create_book(&app, &owner, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    create_reading(&app, &owner, book, "2026-12-20", 1, 60).await;

    for wrong in [
        "INSERT INTO reading_records (account_id, book_id, activity_date, pages, active_seconds)
         SELECT 2, id, DATE '2026-12-20', 1, 60 FROM books",
        "UPDATE reading_records SET account_id = 2",
        "UPDATE books SET account_id = 2",
        "INSERT INTO books (account_id, title) VALUES (3, 'Ingen eier')",
        "UPDATE accounts SET is_admin = TRUE",
        "UPDATE accounts SET email = 'Admin@example.test' WHERE id = 2",
        "UPDATE accounts SET email = 'admin@example.test' WHERE id = 2",
        "UPDATE accounts SET email = 'to personer@example.test' WHERE id = 2",
    ] {
        assert!(sqlx::query(wrong).execute(&pool).await.is_err(), "{wrong}");
    }

    // With the account goes everything it has, and nothing else.
    let own_book = create_book(&app, &other_cookie(&app).await, "Havbok").await["id"]
        .as_i64()
        .unwrap();
    let cookie = other_cookie(&app).await;
    create_reading(&app, &cookie, own_book, "2026-12-20", 1, 60).await;
    sqlx::query("INSERT INTO book_covers (book_id, image) SELECT id, $1 FROM books")
        .bind(jpeg(1))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM accounts WHERE id = $1")
        .bind(other)
        .execute(&pool)
        .await
        .unwrap();
    let left: Vec<i64> = sqlx::query_scalar(
        "SELECT count(*) FROM accounts
         UNION ALL SELECT count(*) FROM submarine
         UNION ALL SELECT count(DISTINCT account_id) FROM sessions
         UNION ALL SELECT count(*) FROM books
         UNION ALL SELECT count(*) FROM book_covers
         UNION ALL SELECT count(*) FROM reading_records",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(left, [1; 6]);
}
