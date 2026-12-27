mod common;

use std::{fs, path::PathBuf};

use axum::http::{Method, StatusCode};
use chrono::{DateTime, TimeZone, Utc};
use common::{TestClock, admin_cookie, api, create_book, create_reading, seed_admin, test_app};
use http_body_util::BodyExt;
use skill_trail::{
    backup::backup,
    restore::{read_export, restore},
};
use sqlx::PgPool;

/// An empty folder that disappears with the test.
struct Folder(PathBuf);

impl Folder {
    fn new(name: &str) -> Self {
        let path = std::env::temp_dir().join(format!("skill-trail-{}-{name}", std::process::id()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn files(&self) -> Vec<String> {
        let mut names = fs::read_dir(&self.0)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect::<Vec<_>>();
        names.sort_unstable();
        names
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn now() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, 21, 12, 0, 0).unwrap()
}

#[sqlx::test]
async fn a_backup_is_the_same_file_as_the_export_and_can_be_restored(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::new(now()));
    let cookie = admin_cookie(&app).await;
    let book = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    let reading = create_reading(&app, &cookie, book, "2026-12-20", 2, 480).await;
    assert_eq!(reading.status(), StatusCode::CREATED);
    sqlx::query("UPDATE submarine SET name = 'Havfruen', parts = ARRAY['drone']")
        .execute(&pool)
        .await
        .unwrap();
    let folder = Folder::new("round-trip");

    let path = backup(&pool, &folder.0, now()).await.unwrap();

    assert_eq!(folder.files(), vec!["skill-trail-2026-12-21T120000Z.zip"]);
    let saved = fs::read(path).unwrap();
    let export = api(&app, Method::GET, "/api/export", None, Some(&cookie)).await;
    let export = export.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(
        read_export(&saved, now().date_naive()).unwrap().exported_at,
        now()
    );
    assert_eq!(json_entry(&saved), json_entry(&export));

    sqlx::query("TRUNCATE books, book_covers, reading_records RESTART IDENTITY")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE submarine SET name = NULL, parts = '{}'")
        .execute(&pool)
        .await
        .unwrap();
    let file = read_export(&saved, now().date_naive()).unwrap();
    restore(&pool, &file.snapshot).await.unwrap();
    let rows: (i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM books), (SELECT count(*) FROM reading_records)",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(rows, (1, 1));
    let submarine: (String, Vec<String>) = sqlx::query_as("SELECT name, parts FROM submarine")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(
        submarine,
        ("Havfruen".to_string(), vec!["drone".to_string()])
    );
}

fn json_entry(archive: &[u8]) -> String {
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(archive)).unwrap();
    std::io::read_to_string(archive.by_name("skill-trail.json").unwrap()).unwrap()
}

#[sqlx::test]
async fn a_backup_never_replaces_an_earlier_one(pool: PgPool) {
    seed_admin(&pool).await;
    let folder = Folder::new("no-replace");
    let path = backup(&pool, &folder.0, now()).await.unwrap();
    let first = fs::read(&path).unwrap();
    sqlx::query("INSERT INTO books (account_id, title) VALUES (1, 'Senere bok')")
        .execute(&pool)
        .await
        .unwrap();

    let error = backup(&pool, &folder.0, now()).await.unwrap_err();
    assert!(error.to_string().starts_with("write "), "{error:#}");
    assert_eq!(fs::read(&path).unwrap(), first);

    let later = now() + chrono::Duration::days(7);
    backup(&pool, &folder.0, later).await.unwrap();
    assert_eq!(
        folder.files(),
        vec![
            "skill-trail-2026-12-21T120000Z.zip",
            "skill-trail-2026-12-28T120000Z.zip"
        ]
    );
}

#[sqlx::test]
async fn a_backup_that_cannot_be_trusted_is_reported_as_failed(pool: PgPool) {
    let folder = Folder::new("failures");
    assert!(backup(&pool, &folder.0, now()).await.is_err());
    assert!(folder.files().is_empty(), "no account, so nothing to save");

    seed_admin(&pool).await;
    let missing = folder.0.join("missing");
    let error = backup(&pool, &missing, now()).await.unwrap_err();
    assert!(error.to_string().starts_with("write "), "{error:#}");

    // Only possible by changing the database by hand. The file is kept.
    sqlx::query(
        "INSERT INTO books (account_id, title, finished_on) VALUES (1, 'Hemmelig', '2027-01-01')",
    )
    .execute(&pool)
    .await
    .unwrap();
    let error = format!("{:#}", backup(&pool, &folder.0, now()).await.unwrap_err());
    assert!(error.contains("`restore` would refuse it"), "{error}");
    assert!(error.contains("Book 1"), "{error}");
    assert!(!error.contains("Hemmelig"), "{error}");
    assert_eq!(folder.files().len(), 1);
}
