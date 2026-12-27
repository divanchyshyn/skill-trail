use std::{
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, ensure};
use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::{
    db::only_account,
    domain::oslo_today,
    export::{build_archive, load_export_snapshot},
    restore::read_export,
};

/// Save an export as a new file in `folder` and prove that it can be restored.
///
/// In production the folder is a storage bucket, so the file is read back
/// instead of trusting that the upload worked.
pub async fn backup(pool: &PgPool, folder: &Path, now: DateTime<Utc>) -> Result<PathBuf> {
    let account = only_account(&mut *pool.acquire().await?).await?;
    let snapshot = load_export_snapshot(pool, account).await?;
    let archive = build_archive(now, &snapshot)?;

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
    // Checked last: a file that needs repair by hand is still better than none.
    read_export(&saved, oslo_today(now)).with_context(|| {
        format!(
            "{} was saved, but `restore` would refuse it",
            path.display()
        )
    })?;
    Ok(path)
}

fn save(path: &Path, content: &[u8]) -> std::io::Result<()> {
    // Never replaces an earlier backup.
    let mut file = File::create_new(path)?;
    file.write_all(content)?;
    // Closing a file hides errors, so ask for them here.
    file.sync_all()
}
