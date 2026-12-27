//! All accounts in one file, for the nightly backup.
//!
//! The ZIP file has a list of the accounts and, for each of them, the same
//! document that the Export button gives. Passwords are not in it.

use std::{
    fs::{self, File},
    io::{Cursor, Write},
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, ensure};
use chrono::{DateTime, NaiveDate, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

use crate::{
    domain::oslo_today,
    export::{begin_export_snapshot, document_json, read_export_snapshot},
    restore::read_file,
};

pub const ACCOUNTS_ENTRY: &str = "accounts.json";
/// The version of `accounts.json`. Raise it when the format changes, and teach
/// `restore` to read both versions so older backups stay usable.
pub const ACCOUNTS_VERSION: u32 = 1;

/// Where the records of an account are inside the file.
pub fn records_entry(account_id: i64) -> String {
    format!("accounts/{account_id}/{}", crate::export::JSON_ENTRY)
}

/// The language is with the records, as in an export.
#[derive(Debug, Serialize, Deserialize, FromRow)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupAccount {
    pub id: i64,
    /// Missing only until `admin init` has given the first account an owner.
    #[serde(deserialize_with = "Option::deserialize")]
    pub email: Option<String>,
    #[sqlx(rename = "is_admin")]
    pub admin: bool,
    pub created_at: DateTime<Utc>,
    #[serde(deserialize_with = "Option::deserialize")]
    pub blocked_at: Option<DateTime<Utc>>,
    #[serde(deserialize_with = "Option::deserialize")]
    pub last_seen_on: Option<NaiveDate>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AccountsDocument<'a> {
    format_version: u32,
    exported_at: String,
    accounts: &'a [BackupAccount],
}

/// Save everything as a new file in `folder` and prove that it can be restored.
///
/// In production the folder is a storage bucket, so the file is read back
/// instead of trusting that the upload worked.
pub async fn backup(pool: &PgPool, folder: &Path, now: DateTime<Utc>) -> Result<PathBuf> {
    let archive = build_backup(pool, now).await?;

    let path = folder.join(format!(
        "skill-trail-{}.zip",
        now.format("%Y-%m-%dT%H%M%SZ")
    ));
    save(&path, &archive).with_context(|| format!("write {}", path.display()))?;
    let saved = fs::read(&path).with_context(|| format!("read back {}", path.display()))?;
    ensure!(
        saved == archive,
        "{} does not contain what was written.",
        path.display()
    );
    // Checking takes memory again, so there should not be two copies then.
    drop(archive);
    // Checked last: a file that needs repair by hand is still better than none.
    read_file(&saved, oslo_today(now)).with_context(|| {
        format!(
            "{} was saved, but `restore` would refuse it",
            path.display()
        )
    })?;
    Ok(path)
}

async fn build_backup(pool: &PgPool, now: DateTime<Utc>) -> Result<Vec<u8>> {
    let mut transaction = begin_export_snapshot(pool).await?;
    let accounts = sqlx::query_as::<_, BackupAccount>(
        "SELECT id, email, is_admin, created_at, blocked_at, last_seen_on
         FROM accounts ORDER BY id",
    )
    .fetch_all(&mut *transaction)
    .await
    .context("read the accounts")?;
    ensure!(
        !accounts.is_empty(),
        "There is no account yet, so there is nothing to save."
    );

    let mut archive = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    let mut add = |name: String, content: &str| -> Result<()> {
        archive
            .start_file(name.as_str(), options)
            .and_then(|()| Ok(archive.write_all(content.as_bytes())?))
            .with_context(|| format!("add {name}"))
    };
    let document = AccountsDocument {
        format_version: ACCOUNTS_VERSION,
        exported_at: now.to_rfc3339_opts(SecondsFormat::Secs, true),
        accounts: &accounts,
    };
    let list = serde_json::to_string_pretty(&document).context("serialize the accounts")?;
    add(ACCOUNTS_ENTRY.to_owned(), &format!("{list}\n"))?;
    // One after the other, so that only one is in memory besides the file.
    for account in &accounts {
        let snapshot = read_export_snapshot(&mut transaction, account.id).await?;
        add(records_entry(account.id), &document_json(now, &snapshot)?)?;
    }
    transaction
        .commit()
        .await
        .context("end the backup's reading")?;
    let file = archive.finish().context("finish the backup")?;
    Ok(file.into_inner())
}

fn save(path: &Path, content: &[u8]) -> std::io::Result<()> {
    // Never replaces an earlier backup.
    let mut file = File::create_new(path)?;
    file.write_all(content)?;
    // Closing a file hides errors, so ask for them here.
    file.sync_all()
}
