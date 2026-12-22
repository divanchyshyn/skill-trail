use sqlx::PgPool;

#[sqlx::test(migrations = false)]
async fn adult_language_migration_preserves_accounts_and_checks_invariants(pool: PgPool) {
    sqlx::raw_sql(include_str!("../migrations/0001_initial.sql"))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::raw_sql(include_str!("../migrations/0002_reading_corrections.sql"))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO accounts (role, display_name, password_hash, language)
         VALUES ('adult', 'Adult', 'hash', NULL), ('child', 'Child', 'hash', 'nb')",
    )
    .execute(&pool)
    .await
    .unwrap();

    sqlx::raw_sql(include_str!("../migrations/0003_adult_language.sql"))
        .execute(&pool)
        .await
        .unwrap();

    let existing: Vec<(String, Option<String>)> =
        sqlx::query_as("SELECT role, language FROM accounts ORDER BY role")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(
        existing,
        vec![
            ("adult".to_string(), None),
            ("child".to_string(), Some("nb".to_string())),
        ]
    );

    for language in ["nb", "en"] {
        sqlx::query("UPDATE accounts SET language = $1 WHERE role = 'adult'")
            .bind(language)
            .execute(&pool)
            .await
            .unwrap();
    }
    assert!(
        sqlx::query("UPDATE accounts SET language = 'fr' WHERE role = 'adult'")
            .execute(&pool)
            .await
            .is_err(),
        "an unsupported adult language must be rejected"
    );
    assert!(
        sqlx::query("UPDATE accounts SET language = NULL WHERE role = 'child'")
            .execute(&pool)
            .await
            .is_err(),
        "the child language must remain required"
    );
}
