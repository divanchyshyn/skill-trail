use anyhow::{Context, bail};
use serde::Serialize;
use sqlx::{PgPool, migrate::Migrator};

use crate::{auth::hash_password, domain::Role};

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

pub async fn migrate(pool: &PgPool) -> anyhow::Result<()> {
    MIGRATOR.run(pool).await.context("run database migrations")
}

#[derive(Debug, Serialize)]
pub struct PendingMigration {
    pub version: i64,
    pub description: String,
}

#[derive(Debug, Serialize)]
pub struct MigrationStatus {
    pub pending: Vec<PendingMigration>,
    pub failed: Vec<i64>,
    pub checksum_mismatches: Vec<i64>,
    pub unknown_applied: Vec<i64>,
    pub out_of_order: Vec<i64>,
}

impl MigrationStatus {
    /// A history that is failed, changed, out of order or unknown must not be applied automatically.
    pub fn is_consistent(&self) -> bool {
        self.failed.is_empty()
            && self.checksum_mismatches.is_empty()
            && self.unknown_applied.is_empty()
            && self.out_of_order.is_empty()
    }
}

fn out_of_order_pending(
    compiled_versions: &[i64],
    pending_versions: &[i64],
    applied_successfully: &[i64],
) -> Vec<i64> {
    let mut compiled = compiled_versions.to_vec();
    compiled.sort_unstable();
    compiled.dedup();
    let last_applied = compiled
        .iter()
        .rposition(|version| applied_successfully.contains(version));
    match last_applied {
        Some(index) => compiled[..index]
            .iter()
            .copied()
            .filter(|version| pending_versions.contains(version))
            .collect(),
        None => Vec::new(),
    }
}

/// Compare the compiled migrations with SQLx's history without applying or changing anything.
pub async fn migration_status(pool: &PgPool) -> anyhow::Result<MigrationStatus> {
    let history_exists: bool =
        sqlx::query_scalar("SELECT to_regclass('_sqlx_migrations') IS NOT NULL")
            .fetch_one(pool)
            .await
            .context("check migration history")?;

    let mut pending = MIGRATOR
        .migrations
        .iter()
        .map(|migration| PendingMigration {
            version: migration.version,
            description: migration.description.to_string(),
        })
        .collect::<Vec<_>>();
    let mut status = MigrationStatus {
        pending: Vec::new(),
        failed: Vec::new(),
        checksum_mismatches: Vec::new(),
        unknown_applied: Vec::new(),
        out_of_order: Vec::new(),
    };

    if !history_exists {
        status.pending = pending;
        return Ok(status);
    }

    let applied: Vec<(i64, Vec<u8>, bool)> =
        sqlx::query_as("SELECT version, checksum, success FROM _sqlx_migrations ORDER BY version")
            .fetch_all(pool)
            .await
            .context("read migration history")?;

    let mut applied_successfully = Vec::new();
    for (version, checksum, success) in &applied {
        if !success {
            status.failed.push(*version);
        } else {
            applied_successfully.push(*version);
        }

        match MIGRATOR
            .migrations
            .iter()
            .find(|migration| migration.version == *version)
        {
            Some(migration) => {
                if checksum.as_slice() != migration.checksum.as_ref() {
                    status.checksum_mismatches.push(*version);
                }
                pending.retain(|migration| migration.version != *version);
            }
            None => status.unknown_applied.push(*version),
        }
    }

    let compiled_versions = MIGRATOR
        .migrations
        .iter()
        .map(|migration| migration.version)
        .collect::<Vec<_>>();
    let pending_versions = pending
        .iter()
        .map(|migration| migration.version)
        .collect::<Vec<_>>();
    status.out_of_order =
        out_of_order_pending(&compiled_versions, &pending_versions, &applied_successfully);
    status.pending = pending;
    Ok(status)
}

fn validate_password(password: &str) -> anyhow::Result<()> {
    let length = password.chars().count();
    if !(8..=256).contains(&length) {
        bail!("Passwords must contain between 8 and 256 characters.");
    }
    Ok(())
}

fn validate_display_name(name: &str) -> anyhow::Result<&str> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 60 || name.chars().any(char::is_control) {
        bail!("The child's display name must contain 1 to 60 characters.");
    }
    Ok(name)
}

fn hash_or_error(password: &str) -> anyhow::Result<String> {
    hash_password(password).map_err(|error| anyhow::anyhow!("hash password: {error}"))
}

pub async fn create_initial_accounts(
    pool: &PgPool,
    child_display_name: &str,
    adult_password: &str,
    child_password: &str,
) -> anyhow::Result<()> {
    let child_display_name = validate_display_name(child_display_name)?;
    validate_password(adult_password)?;
    validate_password(child_password)?;

    let adult_hash = hash_or_error(adult_password)?;
    let child_hash = hash_or_error(child_password)?;
    let mut transaction = pool.begin().await.context("start account setup")?;
    sqlx::query("SELECT pg_advisory_xact_lock(53211)")
        .execute(&mut *transaction)
        .await
        .context("lock account setup")?;
    let existing: i64 = sqlx::query_scalar("SELECT count(*) FROM accounts")
        .fetch_one(&mut *transaction)
        .await
        .context("count accounts")?;
    if existing != 0 {
        bail!("Accounts already exist; refusing to overwrite them.");
    }

    sqlx::query(
        "INSERT INTO accounts (role, display_name, password_hash, language)
         VALUES ('adult', $1, $2, NULL)",
    )
    .bind("Grown-up")
    .bind(&adult_hash)
    .execute(&mut *transaction)
    .await
    .context("create adult account")?;
    sqlx::query(
        "INSERT INTO accounts (role, display_name, password_hash, language)
         VALUES ('child', $1, $2, 'nb')",
    )
    .bind(child_display_name)
    .bind(&child_hash)
    .execute(&mut *transaction)
    .await
    .context("create child account")?;
    transaction.commit().await.context("commit account setup")?;
    Ok(())
}

pub async fn reset_password(pool: &PgPool, role: Role, password: &str) -> anyhow::Result<()> {
    validate_password(password)?;
    let password_hash = hash_or_error(password)?;
    let mut transaction = pool.begin().await.context("start password reset")?;
    let updated = sqlx::query("UPDATE accounts SET password_hash = $1 WHERE role = $2")
        .bind(&password_hash)
        .bind(role.as_str())
        .execute(&mut *transaction)
        .await
        .context("update password")?;
    if updated.rows_affected() == 0 {
        bail!("That account does not exist.");
    }
    sqlx::query("DELETE FROM sessions WHERE account_role = $1")
        .bind(role.as_str())
        .execute(&mut *transaction)
        .await
        .context("revoke account sessions")?;
    transaction
        .commit()
        .await
        .context("commit password reset")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::out_of_order_pending;

    #[test]
    fn pending_migrations_must_not_precede_an_applied_migration() {
        assert_eq!(out_of_order_pending(&[1, 2], &[1], &[2]), vec![1]);
        assert_eq!(out_of_order_pending(&[1, 2, 3], &[2], &[1, 3]), vec![2]);
        assert!(out_of_order_pending(&[1, 2], &[2], &[1]).is_empty());
        assert!(out_of_order_pending(&[1, 2], &[1, 2], &[]).is_empty());
    }
}
