//! Migration 9 gives the records of the one family from before to account 1.

mod common;

use axum::http::{Method, StatusCode};
use common::{
    ADMIN_EMAIL, ADMIN_PASSWORD, TestClock, admin_cookie, api, json_body, seed_admin, test_app,
};
use serde_json::json;
use skill_trail::{auth::hash_token, db};
use sqlx::PgPool;

const BEFORE: [&str; 8] = [
    include_str!("../migrations/0001_initial.sql"),
    include_str!("../migrations/0002_reading_corrections.sql"),
    include_str!("../migrations/0003_adult_language.sql"),
    include_str!("../migrations/0004_single_access.sql"),
    include_str!("../migrations/0005_finished_books.sql"),
    include_str!("../migrations/0006_reading_request_id.sql"),
    include_str!("../migrations/0007_submarine.sql"),
    include_str!("../migrations/0008_book_covers.sql"),
];
const ACCOUNTS: &str = include_str!("../migrations/0009_accounts.sql");
/// The app of today needs these too.
const AFTER: [&str; 3] = [
    include_str!("../migrations/0010_traffic.sql"),
    include_str!("../migrations/0011_email_links.sql"),
    include_str!("../migrations/0012_admin.sql"),
];

async fn run(pool: &PgPool, sql: &str) {
    sqlx::raw_sql(sql).execute(pool).await.unwrap();
}

#[sqlx::test(migrations = false)]
async fn the_family_keeps_its_records_and_stays_signed_in(pool: PgPool) {
    for migration in BEFORE {
        run(&pool, migration).await;
    }
    run(
        &pool,
        "INSERT INTO app_access (password_hash, language) VALUES ('the old hash', 'nb');
         INSERT INTO books (title, finished_on) VALUES ('Månebok', '2026-12-20'), ('Havbok', NULL);
         INSERT INTO reading_records (book_id, activity_date, pages, active_seconds, request_id)
             VALUES (1, '2026-12-19', 12, 600, 'page-1'), (2, '2026-12-20', 1, 60, NULL);
         UPDATE submarine SET name = 'Havfruen', parts = ARRAY['drone'];",
    )
    .await;
    sqlx::query("INSERT INTO sessions (token_hash, expires_at) VALUES ($1, '2027-01-15')")
        .bind(hash_token("tablet"))
        .execute(&pool)
        .await
        .unwrap();

    run(&pool, ACCOUNTS).await;
    for migration in AFTER {
        run(&pool, migration).await;
    }

    let app = test_app(pool.clone(), TestClock::default_test());
    let tablet = Some("skill_trail_session=tablet");
    let see = async |uri: &str| {
        let response = api(&app, Method::GET, uri, None, tablet).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
        json_body(response).await
    };
    assert_eq!(
        see("/api/auth/session").await,
        json!({"accountId": 1, "email": null, "admin": false, "language": "nb"})
    );
    let progress = see("/api/progress").await;
    assert_eq!(progress["summary"]["totalPages"], 13);
    assert_eq!(progress["submarine"]["name"], "Havfruen");
    assert_eq!(progress["submarine"]["parts"], json!(["drone"]));
    assert_eq!(see("/api/books").await.as_array().unwrap().len(), 2);

    // Setting up a new database must never take these records over by mistake.
    let setup = db::admin_init(&pool, "practice@example.test", ADMIN_PASSWORD).await;
    assert!(setup.unwrap_err().to_string().contains("take-over"));
    assert_eq!(see("/api/auth/session").await["email"], json!(null));

    db::admin_take_over(&pool, ADMIN_EMAIL, ADMIN_PASSWORD)
        .await
        .unwrap();
    assert_eq!(
        see("/api/auth/session").await,
        json!({"accountId": 1, "email": ADMIN_EMAIL, "admin": true, "language": "nb"})
    );
    let cookie = admin_cookie(&app).await;
    let same = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    assert_eq!(json_body(same).await["summary"]["totalPages"], 13);
    for again in [
        db::admin_init(&pool, ADMIN_EMAIL, ADMIN_PASSWORD).await,
        db::admin_take_over(&pool, ADMIN_EMAIL, ADMIN_PASSWORD).await,
    ] {
        assert!(again.is_err());
    }
    assert_eq!(common::seed_other(&pool).await, 2, "numbers continue");
}

/// Until the switch, and after a rollback, the version before this one runs on
/// the changed database. These are its own statements.
#[sqlx::test(migrations = false)]
async fn the_version_from_before_still_works_afterwards(pool: PgPool) {
    for migration in BEFORE {
        run(&pool, migration).await;
    }
    run(
        &pool,
        "INSERT INTO app_access (password_hash, language) VALUES ('the old hash', 'nb');
         INSERT INTO books (title) VALUES ('Månebok');",
    )
    .await;
    run(&pool, ACCOUNTS).await;
    run(
        &pool,
        "INSERT INTO sessions (token_hash, expires_at) VALUES ('\\x01', '2027-01-15');
         UPDATE app_access SET language = 'en' WHERE id = 1;
         INSERT INTO books (title) VALUES ('Havbok');
         UPDATE books SET title = 'Havboka' WHERE id = 2;
         INSERT INTO reading_records (book_id, activity_date, pages, active_seconds, request_id)
             VALUES (2, '2026-12-20', 1, 60, 'page-1') ON CONFLICT (request_id) DO NOTHING;
         INSERT INTO reading_records (book_id, activity_date, pages, active_seconds, request_id)
             VALUES (2, '2026-12-20', 1, 60, 'page-1') ON CONFLICT (request_id) DO NOTHING;
         UPDATE reading_records SET book_id = 1, updated_at = now() WHERE id = 1;
         INSERT INTO book_covers (book_id, image, pages) VALUES (1, '\\x01', 1)
             ON CONFLICT (book_id) DO UPDATE SET image = EXCLUDED.image, pages = EXCLUDED.pages;
         UPDATE submarine SET parts = array_append(parts, 'drone') WHERE id = 1;
         UPDATE submarine SET name = 'Havfruen' WHERE id = 1;",
    )
    .await;

    for (wrong, code) in [
        ("INSERT INTO books (title) VALUES ('MÅNEBOK')", "23505"),
        (
            "INSERT INTO reading_records (book_id, activity_date, pages, active_seconds)
             VALUES (99, '2026-12-20', 1, 60)",
            "23503",
        ),
    ] {
        let error = sqlx::query(wrong).execute(&pool).await.unwrap_err();
        let found = error.as_database_error().and_then(|error| error.code());
        assert_eq!(found.as_deref(), Some(code), "{wrong}");
    }
    let owners: Vec<i64> = sqlx::query_scalar(
        "SELECT account_id FROM books UNION SELECT account_id FROM reading_records
         UNION SELECT account_id FROM sessions UNION SELECT id FROM submarine",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(owners, [1]);
}

#[sqlx::test]
async fn a_new_database_starts_without_accounts_and_the_first_is_number_one(pool: PgPool) {
    let submarines: i64 = sqlx::query_scalar("SELECT count(*) FROM submarine")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(submarines, 0);
    seed_admin(&pool).await;
    let account: i64 = sqlx::query_scalar("SELECT id FROM submarine")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(account, 1);
}
