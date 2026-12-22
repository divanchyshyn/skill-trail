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
    ADULT_PASSWORD, CHILD_PASSWORD, TestClock, adult_cookie, api, child_cookie, create_book,
    create_reading, json_body, seed_accounts, test_app,
};
use http_body_util::BodyExt;
use serde_json::Value;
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
async fn adult_export_is_complete_active_data_and_contains_no_credentials(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let child = child_cookie(&app).await;

    let moon_book = create_book(&app, &adult, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let tricky_book = create_book(&app, &adult, "=SUM(1,1), \"bok\"").await["id"]
        .as_i64()
        .unwrap();
    let deleted_book = create_book(&app, &adult, "Slettes").await["id"]
        .as_i64()
        .unwrap();

    let first_id = json_body(create_reading(&app, &adult, moon_book, "2026-12-20", 2, 480).await)
        .await["id"]
        .as_i64()
        .unwrap();
    let second_id = json_body(create_reading(&app, &adult, tricky_book, "2026-12-21", 1, 60).await)
        .await["id"]
        .as_i64()
        .unwrap();
    let deleted_id = json_body(
        create_reading(&app, &adult, deleted_book, "2026-12-19", 1, 120).await,
    )
    .await["id"]
        .as_i64()
        .unwrap();
    let deleted = api(
        &app,
        Method::DELETE,
        &format!("/api/readings/{deleted_id}"),
        None,
        Some(&adult),
    )
    .await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);

    let signed_out = api(&app, Method::GET, "/api/export", None, None).await;
    assert_eq!(signed_out.status(), StatusCode::UNAUTHORIZED);
    let child_export = api(&app, Method::GET, "/api/export", None, Some(&child)).await;
    assert_eq!(child_export.status(), StatusCode::FORBIDDEN);
    assert_eq!(json_body(child_export).await["error"]["code"], "forbidden");

    let response = api(&app, Method::GET, "/api/export", None, Some(&adult)).await;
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
    assert_eq!(document["formatVersion"], 1);
    assert_eq!(document["exportedAt"], "2026-12-21T12:00:00Z");
    assert_eq!(
        document["profile"],
        serde_json::json!({"displayName": "Testleser", "language": "nb"})
    );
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
            "profile",
            "readingRecords"
        ]
    );
    assert_eq!(keys(&document["profile"]), vec!["displayName", "language"]);
    for book in document["books"].as_array().unwrap() {
        assert_eq!(keys(book), vec!["id", "title"]);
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
        sqlx::query_scalar("SELECT password_hash FROM accounts ORDER BY role")
            .fetch_all(&pool)
            .await
            .unwrap();
    let session_hashes: Vec<Vec<u8>> = sqlx::query_scalar("SELECT token_hash FROM sessions")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(password_hashes.len(), 2);
    assert_eq!(session_hashes.len(), 2);
    let encoded_session_hashes = session_hashes
        .iter()
        .flat_map(|hash| [hex(hash), STANDARD.encode(hash)])
        .collect::<Vec<_>>();
    let raw_session_tokens =
        [adult.as_str(), child.as_str()].map(|cookie| cookie.split_once('=').unwrap().1);
    for (entry, bytes) in &entries {
        let content = std::str::from_utf8(bytes).unwrap();
        let secrets = [ADULT_PASSWORD, CHILD_PASSWORD]
            .into_iter()
            .chain(password_hashes.iter().map(String::as_str))
            .chain(encoded_session_hashes.iter().map(String::as_str))
            .chain(raw_session_tokens);
        for secret in secrets {
            assert!(
                !content.contains(secret),
                "{entry} contains credential material"
            );
        }
    }

    assert!(text(&entries, "books.csv").starts_with("\u{feff}book_id,title\r\n"));
    assert!(text(&entries, "reading_records.csv")
        .starts_with("\u{feff}reading_id,activity_date,book_id,book_title,pages,active_seconds,seconds_per_page\r\n"));
    assert_eq!(
        text(&entries, "books.csv"),
        "\u{feff}book_id,title\r\n\
         1,\"Månebok\"\r\n\
         2,\"'=SUM(1,1), \"\"bok\"\"\"\r\n\
         3,\"Slettes\"\r\n"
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
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let adult = adult_cookie(&app).await;

    let response = api(&app, Method::GET, "/api/export", None, Some(&adult)).await;
    assert_eq!(response.status(), StatusCode::OK);
    let entries = archive_entries(response).await;
    let document: Value = serde_json::from_str(text(&entries, "skill-trail.json")).unwrap();
    assert_eq!(document["books"], serde_json::json!([]));
    assert_eq!(document["readingRecords"], serde_json::json!([]));
    assert_eq!(document["profile"]["displayName"], "Testleser");
    assert_eq!(text(&entries, "books.csv"), "\u{feff}book_id,title\r\n");
    assert_eq!(
        text(&entries, "reading_records.csv"),
        "\u{feff}reading_id,activity_date,book_id,book_title,pages,active_seconds,seconds_per_page\r\n"
    );
}

#[sqlx::test]
async fn export_snapshot_is_repeatable_read_and_isolated_from_later_writes(pool: PgPool) {
    seed_accounts(&pool).await;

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

    sqlx::query("UPDATE accounts SET display_name = 'Endret' WHERE role = 'child'")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO books (title) VALUES ('Senere bok')")
        .execute(&pool)
        .await
        .unwrap();

    let before = read_export_snapshot(&mut transaction).await.unwrap();
    assert_eq!(before.profile.display_name, "Testleser");
    assert!(before.books.is_empty());
    assert!(before.readings.is_empty());
    transaction.commit().await.unwrap();

    let after = load_export_snapshot(&pool).await.unwrap();
    assert_eq!(after.profile.display_name, "Endret");
    assert_eq!(after.books.len(), 1);
    assert_eq!(after.books[0].title, "Senere bok");
}
