use anyhow::{Context, bail, ensure};
use chrono::Utc;
use serde::Serialize;
use sqlx::{PgConnection, PgPool, migrate::Migrator};

use crate::{
    domain::{Language, normalize_email},
    events::{self, Event},
    links, passwords,
};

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

/// Adds an account with its own submarine and nothing else in it.
pub async fn create_account(
    connection: &mut PgConnection,
    email: &str,
    password_hash: &str,
    language: Language,
    is_admin: bool,
) -> sqlx::Result<i64> {
    sqlx::query_scalar(
        "WITH account AS (
             INSERT INTO accounts (email, password_hash, language, is_admin)
             VALUES ($1, $2, $3, $4)
             RETURNING id
         )
         INSERT INTO submarine (id) SELECT id FROM account RETURNING id",
    )
    .bind(email)
    .bind(password_hash)
    .bind(language.as_str())
    .bind(is_admin)
    .fetch_one(connection)
    .await
}

/// The account that the commands for one set of records are about.
pub async fn only_account(connection: &mut PgConnection) -> anyhow::Result<i64> {
    let accounts: Vec<i64> = sqlx::query_scalar("SELECT id FROM accounts ORDER BY id LIMIT 2")
        .fetch_all(connection)
        .await
        .context("look for the account")?;
    match accounts.as_slice() {
        [account] => Ok(*account),
        [] => bail!("There is no account yet. Run `skill-trail admin init` first."),
        _ => bail!("There are several accounts, and this works with only one."),
    }
}

fn checked_credentials(email: &str, password: &str) -> anyhow::Result<(String, String)> {
    let email = normalize_email(email).map_err(anyhow::Error::msg)?;
    passwords::validate(password, &email)?;
    let password_hash =
        passwords::hash(password).map_err(|error| anyhow::anyhow!("hash the password: {error}"))?;
    Ok((email, password_hash))
}

/// Gives an app without accounts its administrator, once.
pub async fn admin_init(pool: &PgPool, email: &str, password: &str) -> anyhow::Result<()> {
    let (email, password_hash) = checked_credentials(email, password)?;
    let mut transaction = pool.begin().await.context("start the setup")?;
    sqlx::query("LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE")
        .execute(&mut *transaction)
        .await
        .context("lock the accounts")?;
    let owners: Vec<Option<String>> = sqlx::query_scalar("SELECT email FROM accounts LIMIT 2")
        .fetch_all(&mut *transaction)
        .await
        .context("look for accounts")?;
    match owners.as_slice() {
        [] => create_account(&mut transaction, &email, &password_hash, Language::En, true)
            .await
            .context("create the account")?,
        [None] => bail!(
            "There are records from before there were accounts. Run `skill-trail admin take-over` to make them the administrator's."
        ),
        _ => bail!("The app already has an account; refusing to change it."),
    };
    transaction.commit().await.context("commit the setup")
}

/// Makes the records from before there were accounts the administrator's, once.
/// Whoever is signed in stays so: it is the same family as before.
///
/// It is not a part of `admin_init`, so that nobody takes over the live records
/// who only wants to set up a new database and has the wrong address.
pub async fn admin_take_over(pool: &PgPool, email: &str, password: &str) -> anyhow::Result<()> {
    let (email, password_hash) = checked_credentials(email, password)?;
    let taken = sqlx::query(
        "UPDATE accounts SET email = $1, password_hash = $2, is_admin = TRUE
         WHERE email IS NULL AND NOT EXISTS (SELECT 1 FROM accounts WHERE is_admin)",
    )
    .bind(&email)
    .bind(&password_hash)
    .execute(pool)
    .await
    .context("give the records an owner")?;
    ensure!(
        taken.rows_affected() == 1,
        "There are no records without an owner; nothing was changed."
    );
    Ok(())
}

/// Lets the administrator back in with a new address and password, whatever
/// happened before. Signs out every device of that account, ends its links and
/// removes the authenticator app.
pub async fn admin_reset(pool: &PgPool, email: &str, password: &str) -> anyhow::Result<()> {
    let (email, password_hash) = checked_credentials(email, password)?;
    let mut transaction = pool.begin().await.context("start the reset")?;
    let admin: Option<i64> = sqlx::query_scalar(
        "UPDATE accounts SET email = $1, password_hash = $2, blocked_at = NULL
         WHERE is_admin
         RETURNING id",
    )
    .bind(&email)
    .bind(&password_hash)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(|error| match error.as_database_error() {
        // Without the cause, which would put the address into the log.
        Some(database) if database.is_unique_violation() => {
            anyhow::anyhow!("Another account already has that email address.")
        }
        _ => anyhow::Error::new(error).context("change the administrator"),
    })?;
    let Some(admin) = admin else {
        bail!("There is no administrator yet. Run `skill-trail admin init` first.");
    };
    sqlx::query("DELETE FROM sessions WHERE account_id = $1")
        .bind(admin)
        .execute(&mut *transaction)
        .await
        .context("sign out every device")?;
    links::forget_all(&mut transaction, admin)
        .await
        .context("end the links")?;
    sqlx::query("DELETE FROM admin_authenticator WHERE account_id = $1")
        .bind(admin)
        .execute(&mut *transaction)
        .await
        .context("remove the authenticator app")?;
    events::record(&mut transaction, Event::AdminReset, Some(admin), Utc::now())
        .await
        .context("record the reset")?;
    transaction.commit().await.context("commit the reset")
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
