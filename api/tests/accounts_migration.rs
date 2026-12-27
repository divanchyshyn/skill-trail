//! Migration 9 gives the records of the one family from before to account 1, and
//! migration 13 shuts out the versions from that time.

mod common;

use axum::http::{Method, StatusCode};
use common::{
    ADMIN_EMAIL, ADMIN_PASSWORD, TestClock, admin_cookie, api, json_body, seed_admin, test_app,
};
use serde_json::json;
use skill_trail::{auth::hash_token, passwords};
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
const NEXT: [&str; 3] = [
    include_str!("../migrations/0010_traffic.sql"),
    include_str!("../migrations/0011_email_links.sql"),
    include_str!("../migrations/0012_admin.sql"),
];
const ONLY_ACCOUNTS: &str = include_str!("../migrations/0013_only_accounts.sql");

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
    for migration in NEXT {
        run(&pool, migration).await;
    }
    // Nobody could sign in to these records, so the last one waits for an owner.
    let too_early = sqlx::raw_sql(ONLY_ACCOUNTS).execute(&pool).await;
    assert!(too_early.is_err());
    // What `skill-trail admin take-over` did in the version of that time.
    let password_hash = passwords::hash(ADMIN_PASSWORD).unwrap();
    sqlx::query("UPDATE accounts SET email = $1, password_hash = $2, is_admin = TRUE")
        .bind(ADMIN_EMAIL)
        .bind(password_hash)
        .execute(&pool)
        .await
        .unwrap();
    run(&pool, ONLY_ACCOUNTS).await;

    let app = test_app(pool.clone(), TestClock::default_test());
    let tablet = Some("skill_trail_session=tablet");
    let see = async |uri: &str| {
        let response = api(&app, Method::GET, uri, None, tablet).await;
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
        json_body(response).await
    };
    assert_eq!(
        see("/api/auth/session").await,
        json!({"accountId": 1, "email": ADMIN_EMAIL, "admin": true, "language": "nb"})
    );
    let progress = see("/api/progress").await;
    assert_eq!(progress["summary"]["totalPages"], 13);
    assert_eq!(progress["submarine"]["name"], "Havfruen");
    assert_eq!(progress["submarine"]["parts"], json!(["drone"]));
    assert_eq!(see("/api/books").await.as_array().unwrap().len(), 2);

    let cookie = admin_cookie(&app).await;
    let same = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    assert_eq!(json_body(same).await["summary"]["totalPages"], 13);
    assert_eq!(common::seed_other(&pool).await, 2, "numbers continue");
}

/// They would show the records of everybody to whoever had the one password.
#[sqlx::test]
async fn the_versions_from_before_accounts_are_shut_out(pool: PgPool) {
    seed_admin(&pool).await;
    for (statement, code) in [
        ("SELECT password_hash FROM app_access", "42P01"),
        (
            "INSERT INTO sessions (token_hash, expires_at) VALUES ('\\x01', '2027-01-15')",
            "23502",
        ),
        ("INSERT INTO books (title) VALUES ('Månebok')", "23502"),
        (
            "INSERT INTO reading_records (book_id, activity_date, pages, active_seconds)
             VALUES (1, '2026-12-20', 1, 60)",
            "23502",
        ),
    ] {
        let error = sqlx::query(statement).execute(&pool).await.unwrap_err();
        let found = error.as_database_error().and_then(|error| error.code());
        assert_eq!(found.as_deref(), Some(code), "{statement}");
    }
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
