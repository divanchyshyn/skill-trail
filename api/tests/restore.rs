mod common;

use std::{
    collections::BTreeMap,
    io::{Cursor, Read},
};

use axum::{
    Router,
    http::{Method, StatusCode},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use chrono::NaiveDate;
use common::{
    TestClock, admin_cookie, api, create_book, create_reading, jpeg, json_body, seed_admin,
    test_app, waits_for_a_lock,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use skill_trail::restore::{read_export, restore};
use sqlx::PgPool;

fn today() -> NaiveDate {
    NaiveDate::from_ymd_opt(2026, 12, 21).unwrap()
}

async fn export(app: &Router, cookie: &str) -> Vec<u8> {
    let response = api(app, Method::GET, "/api/export", None, Some(cookie)).await;
    assert_eq!(response.status(), StatusCode::OK);
    let body = response.into_body().collect().await.unwrap();
    body.to_bytes().to_vec()
}

fn entries(archive: &[u8]) -> BTreeMap<String, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(archive)).unwrap();
    (0..archive.len())
        .map(|index| {
            let mut entry = archive.by_index(index).unwrap();
            let name = entry.name().unwrap().into_owned();
            let mut content = String::new();
            entry.read_to_string(&mut content).unwrap();
            (name, content)
        })
        .collect()
}

/// Everything the restore may touch, plus what it must leave alone.
async fn database_state(pool: &PgPool) -> (i64, i64, String, String, i64) {
    sqlx::query_as(
        "SELECT (SELECT count(*) FROM books), (SELECT count(*) FROM reading_records),
                language, password_hash, (SELECT count(*) FROM sessions)
         FROM accounts",
    )
    .fetch_one(pool)
    .await
    .unwrap()
}

async fn submarine(pool: &PgPool) -> (Option<String>, Vec<String>) {
    sqlx::query_as("SELECT name, parts FROM submarine")
        .fetch_one(pool)
        .await
        .unwrap()
}

/// The same records as an app from before there were covers saved them.
fn sample_v4() -> Value {
    let mut document = sample();
    document["formatVersion"] = json!(4);
    for book in document["books"].as_array_mut().unwrap() {
        book.as_object_mut().unwrap().remove("cover");
    }
    document
}

/// The same records as an app from before the Workshop saved them.
fn sample_v3() -> Value {
    let mut document = sample_v4();
    document["formatVersion"] = json!(3);
    document.as_object_mut().unwrap().remove("submarine");
    document
}

fn sample() -> Value {
    json!({
        "formatVersion": 5,
        "exportedAt": "2026-12-21T12:00:00Z",
        "settings": {"language": "nb"},
        "submarine": {"name": "Havfruen", "parts": ["drone", "light-bar"]},
        "books": [
            {
                "id": 2, "title": "Månebok", "finishedOn": "2026-12-20",
                "cover": {"pages": 96, "image": STANDARD.encode(jpeg(1))}
            },
            {"id": 5, "title": "Havbok", "finishedOn": null, "cover": null}
        ],
        "readingRecords": [
            {
                "id": 3, "bookId": 2, "bookTitle": "Månebok", "activityDate": "2026-12-20",
                "pages": 2, "activeSeconds": 480, "secondsPerPage": 240.0
            },
            {
                "id": 9, "bookId": 5, "bookTitle": "Havbok", "activityDate": "2026-12-21",
                "pages": 1, "activeSeconds": 60, "secondsPerPage": 60.0
            }
        ]
    })
}

fn read_error(document: &Value) -> String {
    let error = read_export(document.to_string().as_bytes(), today()).unwrap_err();
    format!("{error:#}")
}

#[sqlx::test]
async fn an_export_restored_into_an_empty_database_exports_the_same_again(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = admin_cookie(&app).await;
    api(
        &app,
        Method::PATCH,
        "/api/settings/language",
        Some(json!({"language": "nb"})),
        Some(&cookie),
    )
    .await;

    let mut books = Vec::new();
    for title in ["Månebok", "=SUM(1,1), \"bok\"", "Uten lesing", "Havbok 🌊"] {
        books.push(
            create_book(&app, &cookie, title).await["id"]
                .as_i64()
                .unwrap(),
        );
    }
    // A gap in the numbers, as a real database gets after a failed insert.
    sqlx::query("DELETE FROM books WHERE id = $1")
        .bind(books[1])
        .execute(&pool)
        .await
        .unwrap();
    let finished = api(
        &app,
        Method::PUT,
        &format!("/api/books/{}/finish", books[0]),
        Some(json!({"finishedOn": "2026-12-20"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(finished.status(), StatusCode::OK);

    // One cover from an edition with a known number of pages, one without.
    for (book, mark, pages) in [(books[0], 1, Some(96)), (books[3], 2, None)] {
        sqlx::query("INSERT INTO book_covers (book_id, image, pages) VALUES ($1, $2, $3)")
            .bind(book)
            .bind(jpeg(mark))
            .bind(pages)
            .execute(&pool)
            .await
            .unwrap();
    }

    // The later day is entered first, and two readings share a day.
    let mut readings = Vec::new();
    for (book, date, pages, seconds) in [
        (books[3], "2026-12-21", 7, 1000),
        (books[0], "2026-12-20", 2, 480),
        (books[0], "2026-12-20", 1, 61),
        (books[3], "2026-12-19", 4, 900),
    ] {
        let response = create_reading(&app, &cookie, book, date, pages, seconds).await;
        assert_eq!(response.status(), StatusCode::CREATED);
        readings.push(json_body(response).await["id"].as_i64().unwrap());
    }
    let deleted = api(
        &app,
        Method::DELETE,
        &format!("/api/readings/{}", readings[3]),
        None,
        Some(&cookie),
    )
    .await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);
    // Ten pages are left. The second part is from before some were deleted.
    let first_part = Some(json!({"part": "light-bar"}));
    let path = "/api/submarine/parts";
    let chosen = api(&app, Method::POST, path, first_part, Some(&cookie)).await;
    assert_eq!(chosen.status(), StatusCode::OK);
    sqlx::query("UPDATE submarine SET parts = array_append(parts, 'camera-mast')")
        .execute(&pool)
        .await
        .unwrap();
    let named = json!({"name": "Havfruen"});
    let path = "/api/submarine/name";
    let named = api(&app, Method::PUT, path, Some(named), Some(&cookie)).await;
    assert_eq!(named.status(), StatusCode::OK);
    let progress = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    let progress = json_body(progress).await;
    let listed = api(&app, Method::GET, "/api/books", None, Some(&cookie)).await;
    let listed = json_body(listed).await;
    assert!(listed[0]["cover"].is_string() && listed[2]["cover"].is_string());
    let before = export(&app, &cookie).await;

    sqlx::query("UPDATE submarine SET name = NULL, parts = '{}'")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("TRUNCATE books, book_covers, reading_records RESTART IDENTITY")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE accounts SET language = 'en'")
        .execute(&pool)
        .await
        .unwrap();
    let (_, _, _, password_hash, sessions) = database_state(&pool).await;

    let file = read_export(&before, today()).unwrap();
    assert_eq!(file.exported_at.to_rfc3339(), "2026-12-21T12:00:00+00:00");
    restore(&pool, &file.snapshot).await.unwrap();

    assert_eq!(
        database_state(&pool).await,
        (3, 3, "nb".to_string(), password_hash, sessions)
    );
    assert_eq!(entries(&export(&app, &cookie).await), entries(&before));
    let on_their_day: bool =
        sqlx::query_scalar("SELECT bool_and(created_at = activity_date) FROM reading_records")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(
        on_their_day,
        "they do not use up the room for new ones today"
    );
    assert_eq!(
        submarine(&pool).await,
        (
            Some("Havfruen".to_string()),
            vec!["light-bar".to_string(), "camera-mast".to_string()]
        )
    );
    let restored = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    assert_eq!(json_body(restored).await, progress);
    let restored = api(&app, Method::GET, "/api/books", None, Some(&cookie)).await;
    assert_eq!(json_body(restored).await, listed);

    // New records continue after the restored ones.
    let new_book = create_book(&app, &cookie, "Ny bok").await["id"]
        .as_i64()
        .unwrap();
    assert_eq!(new_book, books[3] + 1);
    let new_reading = create_reading(&app, &cookie, new_book, "2026-12-21", 3, 300).await;
    assert_eq!(new_reading.status(), StatusCode::CREATED);
    assert_eq!(json_body(new_reading).await["id"], readings[2] + 1);
}

#[sqlx::test]
async fn an_export_from_before_the_workshop_restores_a_plain_submarine(pool: PgPool) {
    seed_admin(&pool).await;
    let file = read_export(sample_v3().to_string().as_bytes(), today()).unwrap();
    restore(&pool, &file.snapshot).await.unwrap();

    let state = database_state(&pool).await;
    assert_eq!((state.0, state.1, state.2.as_str()), (2, 2, "nb"));
    assert_eq!(submarine(&pool).await, (None, vec![]));

    // What is exported now is the new format, with the same records in it.
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = admin_cookie(&app).await;
    let again = entries(&export(&app, &cookie).await);
    let mut expected = sample();
    expected["submarine"] = json!({"name": null, "parts": []});
    expected["books"][0]["cover"] = json!(null);
    let again: Value = serde_json::from_str(&again["skill-trail.json"]).unwrap();
    assert_eq!(again, expected);
}

#[sqlx::test]
async fn an_export_from_before_the_covers_restores_everything_it_has(pool: PgPool) {
    seed_admin(&pool).await;
    let file = read_export(sample_v4().to_string().as_bytes(), today()).unwrap();
    restore(&pool, &file.snapshot).await.unwrap();

    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = admin_cookie(&app).await;
    let again = entries(&export(&app, &cookie).await);
    let mut expected = sample();
    expected["books"][0]["cover"] = json!(null);
    let again: Value = serde_json::from_str(&again["skill-trail.json"]).unwrap();
    assert_eq!(again, expected);
}

#[sqlx::test]
async fn an_export_without_books_restores_the_language_only(pool: PgPool) {
    seed_admin(&pool).await;
    let mut document = sample_v3();
    document["books"] = json!([]);
    document["readingRecords"] = json!([]);

    let file = read_export(document.to_string().as_bytes(), today()).unwrap();
    restore(&pool, &file.snapshot).await.unwrap();

    let state = database_state(&pool).await;
    assert_eq!((state.0, state.1, state.2.as_str()), (0, 0, "nb"));
    let first_id: i64 = sqlx::query_scalar(
        "INSERT INTO books (account_id, title) VALUES (1, 'Første') RETURNING id",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(first_id, 1);
}

#[sqlx::test]
async fn restore_refuses_a_database_that_has_books(pool: PgPool) {
    seed_admin(&pool).await;
    sqlx::query("INSERT INTO books (account_id, title) VALUES (1, 'Finnes')")
        .execute(&pool)
        .await
        .unwrap();
    let before = database_state(&pool).await;

    let file = read_export(sample().to_string().as_bytes(), today()).unwrap();
    let error = restore(&pool, &file.snapshot).await.unwrap_err();

    assert!(error.to_string().contains("already contains"), "{error:#}");
    assert_eq!(database_state(&pool).await, before);
}

#[sqlx::test]
async fn restore_refuses_a_submarine_that_was_already_changed(pool: PgPool) {
    seed_admin(&pool).await;
    let file = read_export(sample().to_string().as_bytes(), today()).unwrap();
    for change in [
        "UPDATE submarine SET name = 'Nautilus', parts = '{}'",
        "UPDATE submarine SET name = NULL, parts = ARRAY['sonar']",
    ] {
        sqlx::query(change).execute(&pool).await.unwrap();
        let before = submarine(&pool).await;
        let error = restore(&pool, &file.snapshot).await.unwrap_err();
        assert!(error.to_string().contains("already contains"), "{error:#}");
        assert_eq!(submarine(&pool).await, before);
        assert_eq!(database_state(&pool).await.0, 0);
    }
}

#[sqlx::test]
async fn restore_waits_for_a_book_that_is_being_added(pool: PgPool) {
    seed_admin(&pool).await;
    let mut app_request = pool.begin().await.unwrap();
    sqlx::query("INSERT INTO books (account_id, title) VALUES (1, 'Underveis')")
        .execute(&mut *app_request)
        .await
        .unwrap();

    let restoring = tokio::spawn({
        let pool = pool.clone();
        async move {
            let file = read_export(sample().to_string().as_bytes(), today()).unwrap();
            restore(&pool, &file.snapshot).await
        }
    });
    assert!(
        waits_for_a_lock(&pool, &restoring).await,
        "restore must not overlook the unfinished book"
    );
    app_request.commit().await.unwrap();

    let error = restoring.await.unwrap().unwrap_err();
    assert!(error.to_string().contains("already contains"), "{error:#}");
    assert_eq!(database_state(&pool).await.0, 1);
}

#[sqlx::test]
async fn restore_waits_for_a_name_that_is_being_given(pool: PgPool) {
    seed_admin(&pool).await;
    let mut app_request = pool.begin().await.unwrap();
    sqlx::query("UPDATE submarine SET name = 'Underveis'")
        .execute(&mut *app_request)
        .await
        .unwrap();

    let restoring = tokio::spawn({
        let pool = pool.clone();
        async move {
            let file = read_export(sample().to_string().as_bytes(), today()).unwrap();
            restore(&pool, &file.snapshot).await
        }
    });
    assert!(
        waits_for_a_lock(&pool, &restoring).await,
        "restore must not overlook the unfinished name"
    );
    app_request.commit().await.unwrap();

    assert!(restoring.await.unwrap().is_err());
    let name: Option<String> = sqlx::query_scalar("SELECT name FROM submarine")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(name.as_deref(), Some("Underveis"));
}

#[sqlx::test]
async fn restore_needs_an_account_first(pool: PgPool) {
    let file = read_export(sample().to_string().as_bytes(), today()).unwrap();
    let error = restore(&pool, &file.snapshot).await.unwrap_err();
    assert!(error.to_string().contains("admin init"), "{error:#}");
    let books: i64 = sqlx::query_scalar("SELECT count(*) FROM books")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(books, 0);
}

#[sqlx::test]
async fn an_export_is_not_restored_among_several_accounts(pool: PgPool) {
    seed_admin(&pool).await;
    common::seed_other(&pool).await;
    let file = read_export(sample().to_string().as_bytes(), today()).unwrap();
    let error = restore(&pool, &file.snapshot).await.unwrap_err();
    assert!(error.to_string().contains("several accounts"), "{error:#}");
    let books: i64 = sqlx::query_scalar("SELECT count(*) FROM books")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(books, 0);
}

#[sqlx::test]
async fn a_failure_halfway_leaves_nothing_behind(pool: PgPool) {
    seed_admin(&pool).await;
    let before = database_state(&pool).await;

    // Only the database knows that titles are compared without case.
    let mut same_title = sample();
    same_title["books"][1]["title"] = json!("MÅNEBOK");
    same_title["readingRecords"][1]["bookTitle"] = json!("MÅNEBOK");
    let file = read_export(same_title.to_string().as_bytes(), today()).unwrap();
    let error = restore(&pool, &file.snapshot).await.unwrap_err();
    assert!(error.to_string().contains("same title"), "{error:#}");
    assert!(!format!("{error:?}").contains("NEBOK"), "{error:?}");
    assert_eq!(database_state(&pool).await, before);

    // Older than Postgres can store, so the books go in and the readings fail.
    let mut ancient = sample();
    ancient["readingRecords"][0]["activityDate"] = json!("-9999-01-01");
    let file = read_export(ancient.to_string().as_bytes(), today()).unwrap();
    let error = restore(&pool, &file.snapshot).await.unwrap_err();
    assert!(error.to_string().contains("readings"), "{error:#}");
    assert_eq!(database_state(&pool).await, before);
    assert_eq!(submarine(&pool).await, (None, vec![]));

    // The same database still takes the good file.
    let file = read_export(sample().to_string().as_bytes(), today()).unwrap();
    restore(&pool, &file.snapshot).await.unwrap();
    let after = database_state(&pool).await;
    assert_eq!((after.0, after.1, after.2.as_str()), (2, 2, "nb"));
    assert_eq!(submarine(&pool).await.0.as_deref(), Some("Havfruen"));
}

#[sqlx::test]
async fn a_damaged_zip_file_is_refused(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = admin_cookie(&app).await;
    create_book(&app, &cookie, "Hemmelig").await;
    let good = export(&app, &cookie).await;
    assert!(read_export(&good, today()).is_ok());

    for length in [0, 1, 2, 100, good.len() / 2, good.len() - 1] {
        assert!(
            read_export(&good[..length], today()).is_err(),
            "cut to {length} bytes"
        );
    }

    // One changed letter still gives valid JSON; the ZIP checksum catches it.
    let mut changed = good.clone();
    let position = changed
        .windows(8)
        .position(|window| window == b"Hemmelig")
        .unwrap();
    changed[position] = b'X';
    let error = read_export(&changed, today()).unwrap_err();
    assert!(format!("{error:#}").contains("damaged"), "{error:#}");
}

#[test]
fn unknown_format_versions_are_refused_by_name() {
    for version in [2, 6] {
        let error = read_error(&json!({"formatVersion": version, "somethingNew": true}));
        assert!(
            error.contains(&format!("format version {version}")),
            "{error}"
        );
        assert!(error.contains("versions 3 to 5"), "{error}");
    }
}

#[test]
fn only_exactly_the_exported_fields_are_accepted() {
    for (sample, places) in [
        (
            sample(),
            vec![
                "",
                "/settings",
                "/submarine",
                "/books/0",
                "/books/0/cover",
                "/readingRecords/0",
            ],
        ),
        (
            sample_v4(),
            vec![
                "",
                "/settings",
                "/submarine",
                "/books/0",
                "/readingRecords/0",
            ],
        ),
        (
            sample_v3(),
            vec!["", "/settings", "/books/0", "/readingRecords/0"],
        ),
    ] {
        assert!(read_export(sample.to_string().as_bytes(), today()).is_ok());
        for pointer in places {
            let fields = sample.pointer(pointer).unwrap().as_object().unwrap();
            for field in fields.keys() {
                let mut document = sample.clone();
                let object = document.pointer_mut(pointer).unwrap();
                object.as_object_mut().unwrap().remove(field);
                let error = read_error(&document);
                assert!(error.contains("not a valid"), "{pointer}/{field}: {error}");
            }
            let mut document = sample.clone();
            document.pointer_mut(pointer).unwrap()["extra"] = json!(1);
            let error = read_error(&document);
            assert!(error.contains("not a valid"), "{pointer}/extra: {error}");
        }
    }

    // The old formats never had these, so they were added by hand.
    let mut with_covers = sample();
    with_covers["formatVersion"] = json!(4);
    assert!(read_error(&with_covers).contains("not a valid"));
    let mut with_a_submarine = sample_v4();
    with_a_submarine["formatVersion"] = json!(3);
    assert!(read_error(&with_a_submarine).contains("not a valid"));
}

#[test]
fn a_part_from_a_later_version_is_kept() {
    let mut document = sample();
    document["submarine"]["parts"][1] = json!("something-newer");
    let file = read_export(document.to_string().as_bytes(), today()).unwrap();
    assert_eq!(file.snapshot.submarine.parts, ["drone", "something-newer"]);
}

#[test]
fn values_the_app_would_refuse_are_refused_without_quoting_them() {
    let long_title = "a".repeat(201);
    for (pointer, value, expected) in [
        ("/settings/language", json!("sv"), "not a valid"),
        ("/exportedAt", json!("yesterday"), "not a valid"),
        ("/submarine/name", json!(""), "1 to 24 characters"),
        ("/submarine/name", json!("a".repeat(25)), "1 to 24"),
        ("/submarine/name", json!("Nautilus "), "with a space"),
        ("/submarine/name", json!("To\nlinjer"), "control characters"),
        ("/submarine/parts", json!(null), "not a valid"),
        (
            "/submarine/parts/1",
            json!("drone"),
            "Part 2 was chosen before",
        ),
        ("/submarine/parts/0", json!("Hemmelig!"), "Part 1 does not"),
        ("/books/0/id", json!(0), "Book 0"),
        ("/books/0/id", json!(i64::MAX), "out of range"),
        ("/books/0/id", json!(5), "Book 5 is in the file twice"),
        ("/books/0/title", json!(""), "1 to 200 characters"),
        ("/books/0/title", json!(long_title), "1 to 200 characters"),
        ("/books/0/title", json!("To\nlinjer"), "control characters"),
        ("/books/0/title", json!(" Månebok"), "with a space"),
        ("/books/0/title", json!("Solbok"), "Reading 3"),
        ("/books/0/finishedOn", json!("2026-12-22"), "future"),
        ("/books/0/finishedOn", json!("2026-02-30"), "not a valid"),
        ("/books/0/cover/image", json!("Hemmelig!"), "not a valid"),
        (
            "/books/0/cover/image",
            json!(STANDARD.encode("<svg/>")),
            "Book 2: The cover is not a usable JPEG",
        ),
        (
            "/books/0/cover/image",
            json!(STANDARD.encode(vec![0xff; 128 * 1024 + 1])),
            "Book 2: The cover is too large",
        ),
        ("/books/0/cover/image", json!(null), "not a valid"),
        ("/books/0/cover/pages", json!(0), "Book 2: The number"),
        ("/readingRecords/0/id", json!(-1), "out of range"),
        (
            "/readingRecords/0/id",
            json!(9),
            "Reading 9 is in the file twice",
        ),
        ("/readingRecords/0/bookId", json!(4), "book 4, which is not"),
        (
            "/readingRecords/0/bookId",
            json!(5),
            "not the title of book 5",
        ),
        (
            "/readingRecords/0/activityDate",
            json!("2026-12-22"),
            "future",
        ),
        ("/readingRecords/0/pages", json!(0), "Pages"),
        ("/readingRecords/0/pages", json!(1.5), "not a valid"),
        ("/readingRecords/0/pages", json!("Månebok"), "not a valid"),
        (
            "/readingRecords/0/activeSeconds",
            json!(0),
            "at least one second",
        ),
    ] {
        let mut document = sample();
        *document.pointer_mut(pointer).unwrap() = value.clone();
        let error = read_error(&document);
        assert!(error.contains(expected), "{pointer} = {value}: {error}");
        for text in [
            value.as_str().unwrap_or_default(),
            "Månebok",
            "Havbok",
            "Havfruen",
        ] {
            assert!(text.is_empty() || !error.contains(text), "{error}");
        }
    }
}
