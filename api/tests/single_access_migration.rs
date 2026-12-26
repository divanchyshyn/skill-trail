mod common;

use std::time::Duration;

use axum::http::Method;
use common::{TestClock, api, json_body, login, test_app};
use skill_trail::auth::hash_password;
use sqlx::PgPool;

async fn apply_old_schema(pool: &PgPool) {
    for migration in [
        include_str!("../migrations/0001_initial.sql"),
        include_str!("../migrations/0002_reading_corrections.sql"),
        include_str!("../migrations/0003_adult_language.sql"),
    ] {
        sqlx::raw_sql(migration).execute(pool).await.unwrap();
    }
}

#[sqlx::test(migrations = false)]
async fn single_access_migration_keeps_history_and_the_main_password(pool: PgPool) {
    apply_old_schema(&pool).await;
    let main_hash = hash_password("migrated-main-password").unwrap();
    let child_hash = hash_password("removed-child-password").unwrap();
    sqlx::query(
        "INSERT INTO accounts (role, display_name, password_hash, language)
         VALUES ('adult', 'Main name', $1, 'nb'), ('child', 'Child name', $2, 'en')",
    )
    .bind(&main_hash)
    .bind(&child_hash)
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO sessions (token_hash, account_role, expires_at)
         VALUES ('\\x01'::bytea, 'adult', now() + interval '1 day'),
                ('\\x02'::bytea, 'child', now() + interval '1 day')",
    )
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO books (title) VALUES ('Beholdt bok')")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO reading_records (book_id, activity_date, pages, active_seconds)
         VALUES (1, DATE '2026-12-20', 2, 480)",
    )
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query("UPDATE reading_records SET deleted_at = now(), updated_at = now() WHERE id = 1")
        .execute(&pool)
        .await
        .unwrap();

    sqlx::raw_sql(include_str!("../migrations/0004_single_access.sql"))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::raw_sql(include_str!("../migrations/0005_finished_books.sql"))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::raw_sql(include_str!("../migrations/0006_reading_request_id.sql"))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::raw_sql(include_str!("../migrations/0008_book_covers.sql"))
        .execute(&pool)
        .await
        .unwrap();

    let access: (String, String) =
        sqlx::query_as("SELECT password_hash, language FROM app_access WHERE id = 1")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(access.0, main_hash);
    assert_eq!(access.1, "nb");
    let sessions: i64 = sqlx::query_scalar("SELECT count(*) FROM sessions")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(sessions, 0, "no old session may gain the new permissions");
    let books: i64 = sqlx::query_scalar("SELECT count(*) FROM books")
        .fetch_one(&pool)
        .await
        .unwrap();
    let readings: (i64, i64) = sqlx::query_as(
        "SELECT count(*), count(*) FILTER (WHERE deleted_at IS NOT NULL) FROM reading_records",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(books, 1);
    assert_eq!(readings, (1, 1), "active and soft-deleted history is kept");
    let accounts_table: Option<String> = sqlx::query_scalar("SELECT to_regclass('accounts')::text")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(accounts_table.is_none());

    let app = test_app(pool, TestClock::default_test());
    let cookie = login(&app, "migrated-main-password").await.unwrap();
    let books = json_body(api(&app, Method::GET, "/api/books", None, Some(&cookie)).await).await;
    assert_eq!(books[0]["title"], "Beholdt bok");
    assert!(books[0]["finishedOn"].is_null());
    let old_child = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(serde_json::json!({"password": "removed-child-password"})),
        None,
    )
    .await;
    assert_eq!(old_child.status(), axum::http::StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrations = false)]
async fn an_old_server_session_insert_cannot_survive_the_migration(pool: PgPool) {
    apply_old_schema(&pool).await;
    let main_hash = hash_password("migrated-main-password").unwrap();
    sqlx::query(
        "INSERT INTO accounts (role, display_name, password_hash, language)
         VALUES ('adult', 'Main name', $1, 'en'), ('child', 'Child name', 'child-hash', 'en')",
    )
    .bind(main_hash)
    .execute(&pool)
    .await
    .unwrap();

    let mut old_login = pool.begin().await.unwrap();
    sqlx::query(
        "INSERT INTO sessions (token_hash, account_role, expires_at)
         VALUES ('\\x03'::bytea, 'child', now() + interval '1 day')",
    )
    .execute(&mut *old_login)
    .await
    .unwrap();

    let migration_pool = pool.clone();
    let migration = tokio::spawn(async move {
        sqlx::raw_sql(include_str!("../migrations/0004_single_access.sql"))
            .execute(&migration_pool)
            .await
    });

    let mut waiting_for_sessions = false;
    for _ in 0..500 {
        waiting_for_sessions = sqlx::query_scalar(
            "SELECT EXISTS (
                 SELECT 1
                 FROM pg_locks l
                 JOIN pg_class c ON c.oid = l.relation
                 WHERE c.relname = 'sessions'
                   AND l.mode = 'AccessExclusiveLock'
                   AND NOT l.granted
             )",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        if waiting_for_sessions {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(
        waiting_for_sessions,
        "the migration must lock sessions before purging them"
    );

    old_login.commit().await.unwrap();
    migration.await.unwrap().unwrap();

    let sessions: i64 = sqlx::query_scalar("SELECT count(*) FROM sessions")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(
        sessions, 0,
        "a session inserted by the old server while migrating must not survive"
    );
}

#[sqlx::test(migrations = false)]
async fn a_database_without_a_main_credential_requires_operator_setup(pool: PgPool) {
    apply_old_schema(&pool).await;
    sqlx::query(
        "INSERT INTO accounts (role, display_name, password_hash, language)
         VALUES ('child', 'Child name', 'child-hash', 'nb')",
    )
    .execute(&pool)
    .await
    .unwrap();

    sqlx::raw_sql(include_str!("../migrations/0004_single_access.sql"))
        .execute(&pool)
        .await
        .unwrap();

    let access_rows: i64 = sqlx::query_scalar("SELECT count(*) FROM app_access")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(
        access_rows, 0,
        "a former child password must not become the shared password"
    );
}
