use skill_trail::db;
use sqlx::PgPool;

#[sqlx::test(migrations = false)]
async fn status_reports_pending_without_creating_history_or_applying_anything(pool: PgPool) {
    let before = db::migration_status(&pool).await.unwrap();

    assert_eq!(
        before
            .pending
            .iter()
            .map(|migration| migration.version)
            .collect::<Vec<_>>(),
        vec![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
    );
    assert!(before.out_of_order.is_empty());
    assert!(before.is_consistent());
    let history_exists: bool =
        sqlx::query_scalar("SELECT to_regclass('_sqlx_migrations') IS NOT NULL")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(!history_exists, "status must not create migration history");

    db::migrate(&pool).await.unwrap();
    let after = db::migration_status(&pool).await.unwrap();
    assert!(after.pending.is_empty());
    assert!(after.is_consistent());
}

#[sqlx::test]
async fn status_refuses_changed_and_failed_migration_history(pool: PgPool) {
    sqlx::query("UPDATE _sqlx_migrations SET checksum = '\\x00'::bytea WHERE version = 1")
        .execute(&pool)
        .await
        .unwrap();
    let changed = db::migration_status(&pool).await.unwrap();
    assert_eq!(changed.checksum_mismatches, vec![1]);
    assert!(!changed.is_consistent());

    sqlx::query("UPDATE _sqlx_migrations SET success = FALSE WHERE version = 1")
        .execute(&pool)
        .await
        .unwrap();
    let failed = db::migration_status(&pool).await.unwrap();
    assert_eq!(failed.failed, vec![1]);
    assert!(!failed.is_consistent());
}

#[sqlx::test]
async fn status_refuses_history_written_by_a_newer_application(pool: PgPool) {
    sqlx::query(
        "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
         VALUES (999, 'from a newer release', TRUE, '\\x00'::bytea, 0)",
    )
    .execute(&pool)
    .await
    .unwrap();

    let status = db::migration_status(&pool).await.unwrap();
    assert_eq!(status.unknown_applied, vec![999]);
    assert!(!status.is_consistent());
}
