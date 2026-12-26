mod common;

use std::{
    collections::BTreeMap,
    io::{Cursor, Read},
};

use axum::{
    http::{Method, StatusCode, header},
    response::Response,
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use common::{
    APP_PASSWORD, TestClock, api, app_cookie, create_book, create_reading, jpeg, json_body,
    seed_access, test_app,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use skill_trail::export::{begin_export_snapshot, load_export_snapshot, read_export_snapshot};
use sqlx::PgPool;

async fn archive_entries(response: Response) -> BTreeMap<String, Vec<u8>> {
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut entries = BTreeMap::new();
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).unwrap();
        let name = entry.name().unwrap().into_owned();
        let mut content = Vec::new();
        entry.read_to_end(&mut content).unwrap();
        entries.insert(name, content);
    }
    entries
}

fn text<'a>(entries: &'a BTreeMap<String, Vec<u8>>, name: &str) -> &'a str {
    std::str::from_utf8(entries.get(name).expect("archive entry exists")).unwrap()
}

fn keys(value: &Value) -> Vec<&str> {
    let mut keys = value
        .as_object()
        .expect("export value should be an object")
        .keys()
        .map(String::as_str)
        .collect::<Vec<_>>();
    keys.sort_unstable();
    keys
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[sqlx::test]
async fn export_is_complete_active_data_and_contains_no_credentials(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let switched = api(
        &app,
        Method::PATCH,
        "/api/settings/language",
        Some(json!({"language": "nb"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(switched.status(), StatusCode::OK);

    let moon_book = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let tricky_book = create_book(&app, &cookie, "=SUM(1,1), \"bok\"").await["id"]
        .as_i64()
        .unwrap();
    let deleted_book = create_book(&app, &cookie, "Slettes").await["id"]
        .as_i64()
        .unwrap();
    let finished = api(
        &app,
        Method::PUT,
        &format!("/api/books/{moon_book}/finish"),
        Some(json!({"finishedOn": "2026-12-20"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(finished.status(), StatusCode::OK);

    let first_id = json_body(create_reading(&app, &cookie, moon_book, "2026-12-20", 2, 480).await)
        .await["id"]
        .as_i64()
        .unwrap();
    let second_id = json_body(
        create_reading(&app, &cookie, tricky_book, "2026-12-21", 1, 60).await,
    )
    .await["id"]
        .as_i64()
        .unwrap();
    let deleted_id = json_body(
        create_reading(&app, &cookie, deleted_book, "2026-12-19", 1, 120).await,
    )
    .await["id"]
        .as_i64()
        .unwrap();
    let deleted = api(
        &app,
        Method::DELETE,
        &format!("/api/readings/{deleted_id}"),
        None,
        Some(&cookie),
    )
    .await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);

    let signed_out = api(&app, Method::GET, "/api/export", None, None).await;
    assert_eq!(signed_out.status(), StatusCode::UNAUTHORIZED);

    sqlx::query("UPDATE submarine SET name = 'Havfruen', parts = ARRAY['drone', 'light-bar']")
        .execute(&pool)
        .await
        .unwrap();

    sqlx::query("INSERT INTO book_covers (book_id, image, pages) VALUES ($1, $2, 96)")
        .bind(moon_book)
        .bind(jpeg(1))
        .execute(&pool)
        .await
        .unwrap();

    let response = api(&app, Method::GET, "/api/export", None, Some(&cookie)).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response
            .headers()
            .get(header::CONTENT_TYPE)
            .unwrap()
            .to_str()
            .unwrap(),
        "application/zip"
    );
    assert_eq!(
        response
            .headers()
            .get(header::CONTENT_DISPOSITION)
            .unwrap()
            .to_str()
            .unwrap(),
        "attachment; filename=\"skill-trail-export.zip\""
    );
    assert_eq!(
        response
            .headers()
            .get(header::CACHE_CONTROL)
            .unwrap()
            .to_str()
            .unwrap(),
        "no-store"
    );

    let entries = archive_entries(response).await;
    assert_eq!(
        entries.keys().map(String::as_str).collect::<Vec<_>>(),
        vec!["books.csv", "reading_records.csv", "skill-trail.json"]
    );

    let json_text = text(&entries, "skill-trail.json");
    let document: Value = serde_json::from_str(json_text).unwrap();
    assert_eq!(document["formatVersion"], 5);
    assert_eq!(document["exportedAt"], "2026-12-21T12:00:00Z");
    assert_eq!(document["settings"], json!({"language": "nb"}));
    assert_eq!(
        document["submarine"],
        json!({"name": "Havfruen", "parts": ["drone", "light-bar"]})
    );
    assert!(document.get("profile").is_none());
    assert_eq!(document["books"].as_array().unwrap().len(), 3);
    assert_eq!(
        document["books"]
            .as_array()
            .unwrap()
            .iter()
            .map(|book| book["title"].as_str().unwrap())
            .collect::<Vec<_>>(),
        vec!["Månebok", "=SUM(1,1), \"bok\"", "Slettes"]
    );
    assert_eq!(document["books"][0]["finishedOn"], "2026-12-20");
    assert!(document["books"][1]["finishedOn"].is_null());
    assert_eq!(
        document["books"][0]["cover"],
        json!({"pages": 96, "image": STANDARD.encode(jpeg(1))})
    );
    assert!(document["books"][1]["cover"].is_null());

    let records = document["readingRecords"].as_array().unwrap();
    assert_eq!(records.len(), 2);
    assert_eq!(records[0]["id"], first_id);
    assert_eq!(records[0]["bookId"], moon_book);
    assert_eq!(records[0]["bookTitle"], "Månebok");
    assert_eq!(records[0]["activityDate"], "2026-12-20");
    assert_eq!(records[0]["pages"], 2);
    assert_eq!(records[0]["activeSeconds"], 480);
    assert_eq!(records[0]["secondsPerPage"], 240.0);
    assert_eq!(records[1]["id"], second_id);
    assert_eq!(records[1]["bookId"], tricky_book);
    assert_eq!(records[1]["pages"], 1);
    assert!(records.iter().all(|record| record["id"] != deleted_id));

    assert_eq!(
        keys(&document),
        vec![
            "books",
            "exportedAt",
            "formatVersion",
            "readingRecords",
            "settings",
            "submarine"
        ]
    );
    assert_eq!(keys(&document["settings"]), vec!["language"]);
    for book in document["books"].as_array().unwrap() {
        assert_eq!(keys(book), vec!["cover", "finishedOn", "id", "title"]);
    }
    for record in records {
        assert_eq!(
            keys(record),
            vec![
                "activeSeconds",
                "activityDate",
                "bookId",
                "bookTitle",
                "id",
                "pages",
                "secondsPerPage"
            ]
        );
    }

    let password_hashes: Vec<String> =
        sqlx::query_scalar("SELECT password_hash FROM app_access ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    let session_hashes: Vec<Vec<u8>> = sqlx::query_scalar("SELECT token_hash FROM sessions")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(password_hashes.len(), 1);
    assert_eq!(session_hashes.len(), 1);
    let encoded_session_hashes = session_hashes
        .iter()
        .flat_map(|hash| [hex(hash), STANDARD.encode(hash)])
        .collect::<Vec<_>>();
    let raw_session_token = cookie.split_once('=').unwrap().1;
    for (entry, bytes) in &entries {
        let content = std::str::from_utf8(bytes).unwrap();
        let secrets = [APP_PASSWORD]
            .into_iter()
            .chain(password_hashes.iter().map(String::as_str))
            .chain(encoded_session_hashes.iter().map(String::as_str))
            .chain([raw_session_token]);
        for secret in secrets {
            assert!(
                !content.contains(secret),
                "{entry} contains credential material"
            );
        }
    }

    assert!(text(&entries, "books.csv").starts_with("\u{feff}book_id,title,finished_on,pages\r\n"));
    assert!(text(&entries, "reading_records.csv")
        .starts_with("\u{feff}reading_id,activity_date,book_id,book_title,pages,active_seconds,seconds_per_page\r\n"));
    assert_eq!(
        text(&entries, "books.csv"),
        "\u{feff}book_id,title,finished_on,pages\r\n\
         1,\"Månebok\",2026-12-20,96\r\n\
         2,\"'=SUM(1,1), \"\"bok\"\"\",,\r\n\
         3,\"Slettes\",,\r\n"
    );
    assert_eq!(
        text(&entries, "reading_records.csv"),
        "\u{feff}reading_id,activity_date,book_id,book_title,pages,active_seconds,seconds_per_page\r\n\
         1,2026-12-20,1,\"Månebok\",2,480,240.000\r\n\
         2,2026-12-21,2,\"'=SUM(1,1), \"\"bok\"\"\",1,60,60.000\r\n"
    );
    assert!(!text(&entries, "reading_records.csv").contains("Slettes"));
}

#[sqlx::test]
async fn an_empty_history_still_produces_a_valid_export(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let cookie = app_cookie(&app).await;

    let response = api(&app, Method::GET, "/api/export", None, Some(&cookie)).await;
    assert_eq!(response.status(), StatusCode::OK);
    let entries = archive_entries(response).await;
    let document: Value = serde_json::from_str(text(&entries, "skill-trail.json")).unwrap();
    assert_eq!(document["books"], json!([]));
    assert_eq!(document["readingRecords"], json!([]));
    assert_eq!(document["settings"], json!({"language": "en"}));
    assert_eq!(document["submarine"], json!({"name": null, "parts": []}));
    assert!(document.get("profile").is_none());
    assert_eq!(
        text(&entries, "books.csv"),
        "\u{feff}book_id,title,finished_on,pages\r\n"
    );
    assert_eq!(
        text(&entries, "reading_records.csv"),
        "\u{feff}reading_id,activity_date,book_id,book_title,pages,active_seconds,seconds_per_page\r\n"
    );
}

#[sqlx::test]
async fn export_snapshot_is_repeatable_read_and_isolated_from_later_writes(pool: PgPool) {
    seed_access(&pool).await;

    let write_error = {
        let mut read_only = begin_export_snapshot(&pool).await.unwrap();
        sqlx::query("INSERT INTO books (title) VALUES ('Ikke lov')")
            .execute(&mut *read_only)
            .await
            .unwrap_err()
    };
    let code = match write_error {
        sqlx::Error::Database(error) => error.code().map(|code| code.into_owned()),
        other => panic!("expected a database read-only error, got {other:?}"),
    };
    assert_eq!(code.as_deref(), Some("25006"));
    let blocked_rows: i64 =
        sqlx::query_scalar("SELECT count(*) FROM books WHERE title = 'Ikke lov'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(blocked_rows, 0);

    let mut transaction = begin_export_snapshot(&pool).await.unwrap();
    let isolation: String = sqlx::query_scalar("SHOW transaction_isolation")
        .fetch_one(&mut *transaction)
        .await
        .unwrap();
    let read_only: String = sqlx::query_scalar("SHOW transaction_read_only")
        .fetch_one(&mut *transaction)
        .await
        .unwrap();
    assert_eq!(isolation, "repeatable read");
    assert_eq!(read_only, "on");

    sqlx::query("UPDATE app_access SET language = 'nb' WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO books (title) VALUES ('Senere bok')")
        .execute(&pool)
        .await
        .unwrap();

    sqlx::query("UPDATE submarine SET name = 'Senere', parts = ARRAY['drone']")
        .execute(&pool)
        .await
        .unwrap();

    let before = read_export_snapshot(&mut transaction).await.unwrap();
    assert_eq!(before.settings.language.as_str(), "en");
    assert!(before.books.is_empty());
    assert!(before.readings.is_empty());
    assert_eq!(before.submarine.name, None);
    assert!(before.submarine.parts.is_empty());
    transaction.commit().await.unwrap();

    let after = load_export_snapshot(&pool).await.unwrap();
    assert_eq!(after.settings.language.as_str(), "nb");
    assert_eq!(after.books.len(), 1);
    assert_eq!(after.books[0].title, "Senere bok");
    assert_eq!(after.submarine.name.as_deref(), Some("Senere"));
    assert_eq!(after.submarine.parts, ["drone"]);
}
