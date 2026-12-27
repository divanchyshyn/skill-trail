use std::{
    collections::{HashMap, HashSet},
    io::{Cursor, Read},
};

use anyhow::{Context, Result, anyhow, bail, ensure};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, de::DeserializeOwned};
use sqlx::{PgPool, Postgres, Transaction};
use zip::ZipArchive;

use crate::{
    backup::{ACCOUNTS_ENTRY, ACCOUNTS_VERSION, BackupAccount, records_entry},
    covers::{validate_cover, validate_page_count},
    db::only_account,
    domain::{normalize_email, normalize_title, validate_finish_date, validate_reading},
    export::{
        ExportBook, ExportReading, ExportSettings, ExportSnapshot, ExportSubmarine, FORMAT_VERSION,
        JSON_ENTRY,
    },
    workshop::{normalize_name, validate_chosen_parts},
};

// Messages here name records by number and never quote the file: in production
// they end up in the cloud logs, where titles do not belong.

#[derive(Debug)]
pub struct ExportFile {
    pub exported_at: DateTime<Utc>,
    pub snapshot: ExportSnapshot,
}

/// What `restore` can read: an export of one account, or a backup of all.
#[derive(Debug)]
pub enum RestoreFile {
    One(ExportFile),
    All(BackupFile),
}

#[derive(Debug)]
pub struct BackupFile {
    pub exported_at: DateTime<Utc>,
    pub accounts: Vec<(BackupAccount, ExportSnapshot)>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct AccountsDocument {
    #[serde(rename = "formatVersion")]
    _format_version: u32,
    exported_at: DateTime<Utc>,
    accounts: Vec<BackupAccount>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VersionOnly {
    format_version: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Document {
    #[serde(rename = "formatVersion")]
    _format_version: u32,
    exported_at: DateTime<Utc>,
    settings: ExportSettings,
    submarine: ExportSubmarine,
    books: Vec<ExportBook>,
    reading_records: Vec<ExportReading>,
}

/// From before there were covers.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct BookV4 {
    id: i64,
    title: String,
    #[serde(deserialize_with = "Option::deserialize")]
    finished_on: Option<NaiveDate>,
}

impl From<BookV4> for ExportBook {
    fn from(old: BookV4) -> Self {
        Self {
            id: old.id,
            title: old.title,
            finished_on: old.finished_on,
            cover: None,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct DocumentV4 {
    #[serde(rename = "formatVersion")]
    format_version: u32,
    exported_at: DateTime<Utc>,
    settings: ExportSettings,
    submarine: ExportSubmarine,
    books: Vec<BookV4>,
    reading_records: Vec<ExportReading>,
}

impl From<DocumentV4> for Document {
    fn from(old: DocumentV4) -> Self {
        Self {
            _format_version: old.format_version,
            exported_at: old.exported_at,
            settings: old.settings,
            submarine: old.submarine,
            books: old.books.into_iter().map(ExportBook::from).collect(),
            reading_records: old.reading_records,
        }
    }
}

/// From before the Workshop, when there was nothing to say about the submarine.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct DocumentV3 {
    #[serde(rename = "formatVersion")]
    format_version: u32,
    exported_at: DateTime<Utc>,
    settings: ExportSettings,
    books: Vec<BookV4>,
    reading_records: Vec<ExportReading>,
}

impl From<DocumentV3> for DocumentV4 {
    fn from(old: DocumentV3) -> Self {
        Self {
            format_version: old.format_version,
            exported_at: old.exported_at,
            settings: old.settings,
            submarine: ExportSubmarine::default(),
            books: old.books,
            reading_records: old.reading_records,
        }
    }
}

/// Read and check a file from the Export button or from `skill-trail backup`.
/// Nothing is written.
pub fn read_file(file: &[u8], today: NaiveDate) -> Result<RestoreFile> {
    if file.starts_with(b"PK") {
        let archive = open_archive(file)?;
        if archive
            .file_names()
            .any(|name| name.is_ok_and(|name| name == ACCOUNTS_ENTRY))
        {
            return read_backup(archive, today).map(RestoreFile::All);
        }
    }
    read_export(file, today).map(RestoreFile::One)
}

fn read_backup(mut archive: Archive<'_>, today: NaiveDate) -> Result<BackupFile> {
    let json = entry(&mut archive, ACCOUNTS_ENTRY)?;
    let version = parse::<VersionOnly>(ACCOUNTS_ENTRY, &json)?.format_version;
    ensure!(
        version == ACCOUNTS_VERSION,
        "{ACCOUNTS_ENTRY} has format version {version}, but this program only reads version {ACCOUNTS_VERSION}."
    );
    let list = parse::<AccountsDocument>(ACCOUNTS_ENTRY, &json)?;
    check_accounts(&list.accounts)?;
    ensure!(
        archive.len() == list.accounts.len() + 1,
        "The backup does not have exactly one file of records for each account."
    );
    let accounts = list
        .accounts
        .into_iter()
        .map(|account| {
            let id = account.id;
            let records = entry(&mut archive, &records_entry(id))
                .and_then(|json| read_export(&json, today))
                .with_context(|| format!("Account {id}"))?;
            Ok((account, records.snapshot))
        })
        .collect::<Result<Vec<_>>>()?;
    let (mut books, mut readings) = (HashSet::new(), HashSet::new());
    for (_, snapshot) in &accounts {
        for ExportBook { id, .. } in &snapshot.books {
            ensure!(books.insert(*id), "Book {id} is in two accounts.");
        }
        for ExportReading { id, .. } in &snapshot.readings {
            ensure!(readings.insert(*id), "Reading {id} is in two accounts.");
        }
    }
    Ok(BackupFile {
        exported_at: list.exported_at,
        accounts,
    })
}

fn check_accounts(accounts: &[BackupAccount]) -> Result<()> {
    let (mut ids, mut emails) = (HashSet::new(), HashSet::new());
    for account in accounts {
        let id = account.id;
        check_id(id).with_context(|| format!("Account {id}"))?;
        ensure!(ids.insert(id), "Account {id} is in the file twice.");
        if let Some(email) = &account.email {
            ensure!(
                normalize_email(email).is_ok_and(|stored| stored == *email),
                "Account {id}: that is not an email address."
            );
            ensure!(
                emails.insert(email),
                "Account {id} has the email address of another one."
            );
        }
    }
    ensure!(
        accounts.iter().filter(|account| account.admin).count() <= 1,
        "The backup has more than one administrator."
    );
    administrator(accounts.iter()).map(|_| ())
}

/// The account that belongs to whoever ran `admin init`. In a backup from before
/// that, it is the one without an address.
fn administrator<'a>(accounts: impl Iterator<Item = &'a BackupAccount> + Clone) -> Result<i64> {
    accounts
        .clone()
        .find(|account| account.admin)
        .or_else(|| accounts.clone().find(|account| account.email.is_none()))
        .map(|account| account.id)
        .context("The backup has no administrator.")
}

/// Read and check an export: the ZIP file from the app, or the
/// `skill-trail.json` inside it. Nothing is written.
pub fn read_export(file: &[u8], today: NaiveDate) -> Result<ExportFile> {
    let json = if file.starts_with(b"PK") {
        entry(&mut open_archive(file)?, JSON_ENTRY)?
    } else {
        file.to_vec()
    };

    let version = parse::<VersionOnly>(JSON_ENTRY, &json)?.format_version;
    let document = match version {
        FORMAT_VERSION => parse::<Document>(JSON_ENTRY, &json)?,
        4 => parse::<DocumentV4>(JSON_ENTRY, &json)?.into(),
        3 => DocumentV4::from(parse::<DocumentV3>(JSON_ENTRY, &json)?).into(),
        _ => bail!(
            "The export has format version {version}, but this program only reads versions 3 to {FORMAT_VERSION}."
        ),
    };
    check_submarine(&document.submarine)?;
    check(&document.books, &document.reading_records, today)?;

    Ok(ExportFile {
        exported_at: document.exported_at,
        snapshot: ExportSnapshot {
            settings: document.settings,
            submarine: document.submarine,
            books: document.books,
            readings: document.reading_records,
        },
    })
}

type Archive<'a> = ZipArchive<Cursor<&'a [u8]>>;

fn open_archive(file: &[u8]) -> Result<Archive<'_>> {
    ZipArchive::new(Cursor::new(file)).context("The ZIP file is damaged")
}

fn entry(archive: &mut Archive<'_>, name: &str) -> Result<Vec<u8>> {
    let mut json = Vec::new();
    archive
        .by_name(name)
        .with_context(|| {
            format!("Cannot read {name} from the ZIP file; try the unpacked {JSON_ENTRY} instead")
        })?
        // Reading to the end also checks the checksum stored in the ZIP file.
        .read_to_end(&mut json)
        .with_context(|| format!("{name} is damaged"))?;
    Ok(json)
}

fn parse<T: DeserializeOwned>(name: &str, json: &[u8]) -> Result<T> {
    serde_json::from_slice(json).map_err(|error| {
        anyhow!(
            "{name} is not a valid Skill Trail export: line {}, column {}.",
            error.line(),
            error.column()
        )
    })
}

fn check_submarine(submarine: &ExportSubmarine) -> Result<()> {
    if let Some(name) = &submarine.name {
        let stored = normalize_name(name).map_err(|reason| anyhow!(reason))?;
        ensure!(
            stored == *name,
            "The submarine's name starts or ends with a space."
        );
    }
    validate_chosen_parts(&submarine.parts).map_err(|reason| anyhow!(reason))
}

fn check(books: &[ExportBook], readings: &[ExportReading], today: NaiveDate) -> Result<()> {
    let mut titles = HashMap::new();
    for book in books {
        let id = book.id;
        check_id(id).with_context(|| format!("Book {id}"))?;
        let title =
            normalize_title(&book.title).map_err(|reason| anyhow!("Book {id}: {reason}"))?;
        ensure!(
            title == book.title,
            "Book {id}: the title starts or ends with a space."
        );
        if let Some(finished_on) = book.finished_on {
            validate_finish_date(finished_on, today)
                .map_err(|reason| anyhow!("Book {id}: {reason}"))?;
        }
        if let Some(cover) = &book.cover {
            validate_cover(&cover.image)
                .and_then(|()| validate_page_count(cover.pages))
                .map_err(|reason| anyhow!("Book {id}: {reason}"))?;
        }
        ensure!(
            titles.insert(id, title).is_none(),
            "Book {id} is in the file twice."
        );
    }

    let mut reading_ids = HashSet::new();
    for reading in readings {
        let id = reading.id;
        check_id(id).with_context(|| format!("Reading {id}"))?;
        validate_reading(
            reading.activity_date,
            reading.pages,
            reading.active_seconds,
            today,
        )
        .map_err(|reason| anyhow!("Reading {id}: {reason}"))?;
        match titles.get(&reading.book_id) {
            None => bail!(
                "Reading {id} belongs to book {}, which is not in the file.",
                reading.book_id
            ),
            Some(title) => ensure!(
                *title == reading.book_title,
                "Reading {id}: its title is not the title of book {}.",
                reading.book_id
            ),
        }
        ensure!(reading_ids.insert(id), "Reading {id} is in the file twice.");
    }
    Ok(())
}

fn check_id(id: i64) -> Result<()> {
    // The highest possible number would leave none for the next record.
    ensure!((1..i64::MAX).contains(&id), "The number is out of range.");
    Ok(())
}

/// Fill the only account of an empty database from a checked export, or change nothing.
///
/// Books and readings keep their numbers. The order of readings on the same day
/// depends on them, and a new export then matches the old one exactly.
pub async fn restore(pool: &PgPool, snapshot: &ExportSnapshot) -> Result<()> {
    let mut transaction = begin_restore(pool).await?;
    let account = only_account(&mut transaction).await?;
    insert_records(&mut transaction, account, snapshot).await?;
    finish_restore(transaction).await
}

/// Bring back every account from a checked backup, or change nothing.
///
/// The database has to be empty except for the administrator that `admin init`
/// has just made. That address and password stay, because a backup has no
/// passwords; everybody else has to choose a new one.
pub async fn restore_all(pool: &PgPool, backup: &BackupFile) -> Result<()> {
    let mut transaction = begin_restore(pool).await?;
    only_account(&mut transaction).await?;
    let (email, password_hash): (String, String) = sqlx::query_as(
        "DELETE FROM accounts
         WHERE is_admin AND email IS NOT NULL AND password_hash IS NOT NULL
         RETURNING email, password_hash",
    )
    .fetch_optional(&mut *transaction)
    .await
    .context("take over from the new administrator")?
    .context("There is no administrator yet. Run `skill-trail admin init` first.")?;

    let administrator = administrator(backup.accounts.iter().map(|(account, _)| account))?;
    for (account, snapshot) in &backup.accounts {
        let id = account.id;
        let is_admin = id == administrator;
        sqlx::query(
            "INSERT INTO accounts
                 (id, email, password_hash, language, is_admin, created_at, blocked_at, last_seen_on)
             OVERRIDING SYSTEM VALUE
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(id)
        .bind(if is_admin { Some(&email) } else { account.email.as_ref() })
        .bind(is_admin.then_some(&password_hash))
        .bind(snapshot.settings.language.as_str())
        .bind(is_admin)
        .bind(account.created_at)
        // Whoever restores has just proved to be the administrator.
        .bind(account.blocked_at.filter(|_| !is_admin))
        .bind(account.last_seen_on)
        .execute(&mut *transaction)
        .await
        .map_err(|error| match error.as_database_error() {
            // Without the cause, which could put an address into the log.
            Some(database) if database.is_unique_violation() => anyhow!(
                "Account {id} has the email address that was given to `admin init`."
            ),
            _ => anyhow::Error::new(error).context(format!("restore account {id}")),
        })?;
        sqlx::query("INSERT INTO submarine (id) VALUES ($1)")
            .bind(id)
            .execute(&mut *transaction)
            .await
            .with_context(|| format!("restore the submarine of account {id}"))?;
        insert_records(&mut transaction, id, snapshot)
            .await
            .with_context(|| format!("Account {id}"))?;
    }
    finish_restore(transaction).await
}

/// Makes sure that nothing can be overwritten.
async fn begin_restore(pool: &PgPool) -> Result<Transaction<'_, Postgres>> {
    let mut transaction = pool.begin().await.context("start the restore")?;
    // Other writers wait until the end, so the app cannot add anything between
    // the check and the commit.
    // A cover needs its book, so waiting for the books is enough for both.
    sqlx::query(
        "LOCK TABLE accounts, books, reading_records, submarine IN SHARE ROW EXCLUSIVE MODE",
    )
    .execute(&mut *transaction)
    .await
    .context("lock accounts, books, readings and submarines")?;
    let occupied: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM books)
             OR EXISTS (SELECT 1 FROM reading_records)
             OR EXISTS (SELECT 1 FROM submarine WHERE name IS NOT NULL OR parts <> '{}')",
    )
    .fetch_one(&mut *transaction)
    .await
    .context("check that the database is empty")?;
    if occupied {
        bail!(
            "The database already contains books, readings or a changed submarine; refusing to restore into it."
        );
    }
    Ok(transaction)
}

async fn insert_records(
    transaction: &mut Transaction<'_, Postgres>,
    account: i64,
    snapshot: &ExportSnapshot,
) -> Result<()> {
    sqlx::query("UPDATE accounts SET language = $2 WHERE id = $1")
        .bind(account)
        .bind(snapshot.settings.language.as_str())
        .execute(&mut **transaction)
        .await
        .context("restore the language")?;

    let submarine = &snapshot.submarine;
    let changed = sqlx::query("UPDATE submarine SET name = $2, parts = $3 WHERE id = $1")
        .bind(account)
        .bind(&submarine.name)
        .bind(&submarine.parts)
        .execute(&mut **transaction)
        .await
        .context("restore the submarine")?;
    ensure!(
        changed.rows_affected() == 1,
        "The submarine is missing from the database."
    );

    let books = &snapshot.books;
    sqlx::query(
        "INSERT INTO books (account_id, id, title, finished_on) OVERRIDING SYSTEM VALUE
         SELECT $1, * FROM unnest($2::bigint[], $3::text[], $4::date[])",
    )
    .bind(account)
    .bind(books.iter().map(|book| book.id).collect::<Vec<_>>())
    .bind(books.iter().map(|b| b.title.as_str()).collect::<Vec<_>>())
    .bind(books.iter().map(|b| b.finished_on).collect::<Vec<_>>())
    .execute(&mut **transaction)
    .await
    .map_err(|error| match error.as_database_error() {
        Some(database) if database.is_unique_violation() => {
            anyhow!("Two books in the file have the same title.")
        }
        _ => anyhow::Error::new(error).context("restore the books"),
    })?;
    for book in books {
        let Some(cover) = &book.cover else { continue };
        sqlx::query("INSERT INTO book_covers (book_id, image, pages) VALUES ($1, $2, $3)")
            .bind(book.id)
            .bind(&cover.image)
            .bind(cover.pages)
            .execute(&mut **transaction)
            .await
            .context("restore the covers")?;
    }

    let readings = &snapshot.readings;
    sqlx::query(
        "INSERT INTO reading_records
             (account_id, id, book_id, activity_date, pages, active_seconds)
         OVERRIDING SYSTEM VALUE
         SELECT $1, * FROM
             unnest($2::bigint[], $3::bigint[], $4::date[], $5::integer[], $6::integer[])",
    )
    .bind(account)
    .bind(readings.iter().map(|r| r.id).collect::<Vec<_>>())
    .bind(readings.iter().map(|r| r.book_id).collect::<Vec<_>>())
    .bind(readings.iter().map(|r| r.activity_date).collect::<Vec<_>>())
    .bind(readings.iter().map(|r| r.pages).collect::<Vec<_>>())
    .bind(
        readings
            .iter()
            .map(|r| r.active_seconds)
            .collect::<Vec<_>>(),
    )
    .execute(&mut **transaction)
    .await
    .context("restore the readings")?;
    Ok(())
}

async fn finish_restore(mut transaction: Transaction<'_, Postgres>) -> Result<()> {
    // Postgres does not count numbers that were given to it, so continue after
    // the highest one. Otherwise the next new account, book or reading would collide.
    for statement in [
        "SELECT setval(pg_get_serial_sequence('accounts', 'id'), max(id)) FROM accounts",
        "SELECT setval(pg_get_serial_sequence('books', 'id'), max(id))
         FROM books HAVING max(id) IS NOT NULL",
        "SELECT setval(pg_get_serial_sequence('reading_records', 'id'), max(id))
         FROM reading_records HAVING max(id) IS NOT NULL",
    ] {
        sqlx::query(statement)
            .execute(&mut *transaction)
            .await
            .context("continue the numbering")?;
    }

    transaction.commit().await.context("commit the restore")?;
    Ok(())
}
