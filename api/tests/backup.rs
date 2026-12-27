mod common;

use std::{
    collections::BTreeMap,
    fs,
    io::{Cursor, Write},
    path::PathBuf,
};

use axum::{
    Router,
    http::{Method, StatusCode},
};
use chrono::{DateTime, TimeZone, Utc};
use common::{
    ADMIN_EMAIL, ADMIN_PASSWORD, OTHER_EMAIL, TestClock, admin_cookie, api, create_book,
    create_reading, jpeg, json_body, login, other_cookie, seed_admin, seed_other, test_app,
    try_login, waits_for_a_lock,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use skill_trail::{
    backup::backup,
    db,
    restore::{BackupFile, RestoreFile, read_file, restore_all},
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

type Entries = BTreeMap<String, String>;

fn entries(archive: &[u8]) -> Entries {
    let mut archive = zip::ZipArchive::new(Cursor::new(archive)).unwrap();
    (0..archive.len())
        .map(|index| {
            let entry = archive.by_index(index).unwrap();
            let name = entry.name().unwrap().into_owned();
            (name, std::io::read_to_string(entry).unwrap())
        })
        .collect()
}

fn archive(entries: &Entries) -> Vec<u8> {
    let mut archive = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in entries {
        let options = zip::write::SimpleFileOptions::default();
        archive.start_file(name.as_str(), options).unwrap();
        archive.write_all(content.as_bytes()).unwrap();
    }
    archive.finish().unwrap().into_inner()
}

fn read_backup(file: &[u8]) -> BackupFile {
    match read_file(file, now().date_naive()).unwrap() {
        RestoreFile::All(backup) => backup,
        RestoreFile::One(_) => panic!("this is an export of one account"),
    }
}

/// Two accounts with records that look alike, the second one blocked.
async fn fill(pool: &PgPool) -> (Router, String) {
    seed_admin(pool).await;
    seed_other(pool).await;
    let app = test_app(pool.clone(), TestClock::new(now()));
    let cookies = [admin_cookie(&app).await, other_cookie(&app).await];
    for (cookie, pages) in cookies.iter().zip([2, 7]) {
        let book = create_book(&app, cookie, "Månebok").await["id"].as_i64();
        let reading = create_reading(&app, cookie, book.unwrap(), "2026-12-20", pages, 480).await;
        assert_eq!(reading.status(), StatusCode::CREATED);
    }
    for change in [
        "UPDATE submarine SET name = 'Havfruen', parts = ARRAY['drone'] WHERE id = 1",
        "UPDATE submarine SET name = 'Nautilus' WHERE id = 2",
        "INSERT INTO book_covers (book_id, image, pages) VALUES (2, $1, 96)",
        "UPDATE accounts SET blocked_at = '2026-12-19T10:00:00.123456Z' WHERE id = 2",
    ] {
        let query = sqlx::query(change);
        let query = if change.contains("$1") {
            query.bind(jpeg(1))
        } else {
            query
        };
        query.execute(pool).await.unwrap();
    }
    let [admin, _] = cookies;
    (app, admin)
}

/// As after `migrate` and `admin init` in a new database.
async fn start_over(pool: &PgPool, email: &str) {
    sqlx::query("TRUNCATE accounts RESTART IDENTITY CASCADE")
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("ALTER TABLE books ALTER COLUMN id RESTART")
        .execute(pool)
        .await
        .unwrap();
    db::admin_init(pool, email, "nine slow turtles")
        .await
        .unwrap();
}

#[sqlx::test]
async fn a_backup_brings_back_every_account(pool: PgPool) {
    let (app, cookie) = fill(&pool).await;
    let folder = Folder::new("round-trip");

    let path = backup(&pool, &folder.0, now()).await.unwrap();

    assert_eq!(folder.files(), vec!["skill-trail-2026-12-21T120000Z.zip"]);
    let saved = fs::read(path).unwrap();
    let files = entries(&saved);
    assert_eq!(
        files.keys().collect::<Vec<_>>(),
        [
            "accounts.json",
            "accounts/1/skill-trail.json",
            "accounts/2/skill-trail.json"
        ]
    );
    let export = api(&app, Method::GET, "/api/export", None, Some(&cookie)).await;
    let export = export.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(
        files["accounts/1/skill-trail.json"],
        entries(&export)["skill-trail.json"]
    );
    for content in files.values() {
        assert!(!content.contains("argon2"), "a password is in the backup");
    }

    start_over(&pool, ADMIN_EMAIL).await;
    let file = read_backup(&saved);
    assert_eq!(file.exported_at, now());
    restore_all(&pool, &file).await.unwrap();

    let again = Folder::new("round-trip-again");
    let path = backup(&pool, &again.0, now()).await.unwrap();
    assert_eq!(entries(&fs::read(path).unwrap()), files);

    // The administrator has the password from `admin init`, and nobody else has any.
    let old = try_login(&app, ADMIN_EMAIL, ADMIN_PASSWORD).await;
    assert_eq!(old.status(), StatusCode::UNAUTHORIZED);
    let cookie = login(&app, ADMIN_EMAIL, "nine slow turtles").await;
    let session = api(&app, Method::GET, "/api/auth/session", None, Some(&cookie)).await;
    assert_eq!(json_body(session).await["admin"], true);
    let with_password: Vec<i64> =
        sqlx::query_scalar("SELECT id FROM accounts WHERE password_hash IS NOT NULL")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(with_password, vec![1]);

    // New records and accounts continue after the restored ones.
    assert_eq!(create_book(&app, &cookie, "Ny bok").await["id"], 3);
    let next: i64 = sqlx::query_scalar(
        "INSERT INTO accounts (email, language) VALUES ('third@example.test', 'nb') RETURNING id",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(next, 3);
    let error = restore_all(&pool, &file).await.unwrap_err();
    assert!(error.to_string().contains("already contains"), "{error:#}");
}

#[sqlx::test]
async fn the_administrator_can_come_back_with_another_address(pool: PgPool) {
    let _ = fill(&pool).await;
    // As the backups are until `admin init` has run after the first release with accounts.
    sqlx::query("DELETE FROM accounts WHERE id = 2")
        .execute(&pool)
        .await
        .unwrap();
    // Being blocked must not follow into the new database either.
    sqlx::query("UPDATE accounts SET email = NULL, is_admin = FALSE, blocked_at = now()")
        .execute(&pool)
        .await
        .unwrap();
    let folder = Folder::new("new-address");
    let path = backup(&pool, &folder.0, now()).await.unwrap();
    let file = read_backup(&fs::read(path).unwrap());

    start_over(&pool, "new@example.test").await;
    restore_all(&pool, &file).await.unwrap();
    let accounts: Vec<(i64, String, bool, i64)> = sqlx::query_as(
        "SELECT id, email, is_admin, (SELECT count(*) FROM books WHERE account_id = a.id)
         FROM accounts a",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(accounts, vec![(1, "new@example.test".to_string(), true, 1)]);
    let app = test_app(pool, TestClock::new(now()));
    login(&app, "new@example.test", "nine slow turtles").await;
}

#[sqlx::test]
async fn a_backup_that_does_not_fit_changes_nothing(pool: PgPool) {
    let _ = fill(&pool).await;
    let folder = Folder::new("does-not-fit");
    let path = backup(&pool, &folder.0, now()).await.unwrap();
    let file = read_backup(&fs::read(path).unwrap());

    sqlx::query("TRUNCATE accounts CASCADE")
        .execute(&pool)
        .await
        .unwrap();
    let error = restore_all(&pool, &file).await.unwrap_err();
    assert!(error.to_string().contains("admin init"), "{error:#}");

    // The new administrator typed the address of somebody else.
    start_over(&pool, OTHER_EMAIL).await;
    let error = format!("{:?}", restore_all(&pool, &file).await.unwrap_err());
    assert!(error.contains("Account 2 has the email address"), "{error}");
    assert!(!error.contains('@'), "{error}");
    let state: (i64, String, i64) =
        sqlx::query_as("SELECT id, email, (SELECT count(*) FROM books) FROM accounts")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(state, (1, OTHER_EMAIL.to_string(), 0));
}

#[sqlx::test]
async fn only_a_whole_backup_is_accepted(pool: PgPool) {
    let _ = fill(&pool).await;
    let folder = Folder::new("whole");
    let path = backup(&pool, &folder.0, now()).await.unwrap();
    let good = entries(&fs::read(path).unwrap());
    read_backup(&archive(&good));
    let refuse = |files: &Entries, expected: &str| {
        let error = read_file(&archive(files), now().date_naive()).unwrap_err();
        let error = format!("{error:#}");
        assert!(error.contains(expected), "{expected}: {error}");
        assert!(!error.contains("example.test"), "{error}");
        assert!(!error.contains("Månebok"), "{error}");
    };

    let list: Value = serde_json::from_str(&good["accounts.json"]).unwrap();
    for (pointer, value, expected) in [
        ("/formatVersion", json!(2), "format version 2"),
        ("/extra", json!(1), "accounts.json is not a valid"),
        ("/accounts/0/passwordHash", json!("x"), "not a valid"),
        ("/accounts/0/id", json!(0), "Account 0"),
        ("/accounts/0/id", json!(2), "Account 2 is in the file twice"),
        ("/accounts/0/id", json!(3), "Account 3"),
        (
            "/accounts/1/admin",
            json!(true),
            "more than one administrator",
        ),
        ("/accounts/0/admin", json!(false), "no administrator"),
        (
            "/accounts/1/email",
            json!("Other@example.test"),
            "not an email",
        ),
        ("/accounts/1/email", json!(ADMIN_EMAIL), "of another one"),
    ] {
        let mut changed = list.clone();
        let (parent, field) = pointer.rsplit_once('/').unwrap();
        changed.pointer_mut(parent).unwrap()[field] = value;
        let mut files = good.clone();
        files.insert("accounts.json".to_string(), changed.to_string());
        refuse(&files, expected);
    }
    for field in [
        "id",
        "email",
        "admin",
        "createdAt",
        "blockedAt",
        "lastSeenOn",
    ] {
        let mut changed = list.clone();
        let account = changed["accounts"][0].as_object_mut().unwrap();
        account.remove(field).unwrap();
        let mut files = good.clone();
        files.insert("accounts.json".to_string(), changed.to_string());
        refuse(&files, "accounts.json is not a valid");
    }

    let second = "accounts/2/skill-trail.json";
    let mut files = good.clone();
    let records = files.remove(second).unwrap();
    refuse(&files, "exactly one file of records");
    files.insert("accounts/3/skill-trail.json".to_string(), records.clone());
    refuse(&files, "Account 2");
    let mut files = good.clone();
    files.insert(second.to_string(), records.replace("Nautilus", " Nautilus"));
    refuse(&files, "Account 2: The submarine's name");
    let records: Value = serde_json::from_str(&records).unwrap();
    for (pointers, expected) in [
        (
            &["/books/0/id", "/readingRecords/0/bookId"][..],
            "Book 1 is in two accounts",
        ),
        (
            &["/readingRecords/0/id"][..],
            "Reading 1 is in two accounts",
        ),
    ] {
        let mut changed = records.clone();
        for pointer in pointers {
            *changed.pointer_mut(pointer).unwrap() = json!(1);
        }
        let mut files = good.clone();
        files.insert(second.to_string(), changed.to_string());
        refuse(&files, expected);
    }
}

/// Everything is from the same moment, also what is read last.
#[sqlx::test]
async fn a_change_during_a_backup_is_not_half_in_it(pool: PgPool) {
    let _ = fill(&pool).await;
    let folder = Folder::new("one-moment");
    let mut transaction = pool.begin().await.unwrap();
    sqlx::query("LOCK TABLE books IN ACCESS EXCLUSIVE MODE")
        .execute(&mut *transaction)
        .await
        .unwrap();
    let saving = tokio::spawn({
        let (pool, folder) = (pool.clone(), folder.0.clone());
        async move { backup(&pool, &folder, now()).await }
    });
    assert!(waits_for_a_lock(&pool, &saving).await);
    sqlx::query("INSERT INTO books (account_id, title) VALUES (1, 'Senere'), (2, 'Senere')")
        .execute(&mut *transaction)
        .await
        .unwrap();
    transaction.commit().await.unwrap();

    let path = saving.await.unwrap().unwrap();
    for (name, content) in entries(&fs::read(path).unwrap()) {
        assert!(!content.contains("Senere"), "{name}");
    }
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
