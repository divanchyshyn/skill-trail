use std::io::{Cursor, Write};

use anyhow::{Context, Result};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Deserializer, Serialize, Serializer, de::Error as _};
use sqlx::{FromRow, PgPool, Postgres, Transaction};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::{
    domain::{Language, ReadingRow},
    workshop::SubmarineRow,
};

/// The version of `skill-trail.json`. Raise it when the format changes, and
/// teach `restore` to read both versions so older backups stay usable.
pub const FORMAT_VERSION: u32 = 5;
pub const JSON_ENTRY: &str = "skill-trail.json";

// These types describe the file in both directions: `restore` reads them back.

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExportSettings {
    pub language: Language,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExportBook {
    pub id: i64,
    pub title: String,
    // Serde would read a missing optional field as null and lose the date.
    #[serde(deserialize_with = "Option::deserialize")]
    pub finished_on: Option<chrono::NaiveDate>,
    #[serde(deserialize_with = "Option::deserialize")]
    pub cover: Option<ExportCover>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExportCover {
    /// How many pages the edition with this cover has.
    #[serde(deserialize_with = "Option::deserialize")]
    pub pages: Option<i32>,
    /// The JPEG picture, as Base64 text in the file.
    #[serde(serialize_with = "to_base64", deserialize_with = "from_base64")]
    pub image: Vec<u8>,
}

fn to_base64<S: Serializer>(image: &[u8], serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(&STANDARD.encode(image))
}

fn from_base64<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<u8>, D::Error> {
    let text = String::deserialize(deserializer)?;
    // The message may end up in a log, so it does not say more.
    STANDARD
        .decode(text)
        .map_err(|_| D::Error::custom("not Base64"))
}

#[derive(FromRow)]
struct BookRow {
    id: i64,
    title: String,
    finished_on: Option<chrono::NaiveDate>,
    image: Option<Vec<u8>>,
    pages: Option<i32>,
}

impl From<BookRow> for ExportBook {
    fn from(row: BookRow) -> Self {
        let pages = row.pages;
        Self {
            id: row.id,
            title: row.title,
            finished_on: row.finished_on,
            cover: row.image.map(|image| ExportCover { pages, image }),
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExportReading {
    pub id: i64,
    pub book_id: i64,
    pub book_title: String,
    pub activity_date: chrono::NaiveDate,
    pub pages: i32,
    pub active_seconds: i32,
    pub seconds_per_page: f64,
}

impl From<ReadingRow> for ExportReading {
    fn from(row: ReadingRow) -> Self {
        Self {
            seconds_per_page: row.active_seconds as f64 / row.pages as f64,
            id: row.id,
            book_id: row.book_id,
            book_title: row.book_title,
            activity_date: row.activity_date,
            pages: row.pages,
            active_seconds: row.active_seconds,
        }
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExportSubmarine {
    #[serde(deserialize_with = "Option::deserialize")]
    pub name: Option<String>,
    /// In the order they were chosen.
    pub parts: Vec<String>,
}

impl From<SubmarineRow> for ExportSubmarine {
    fn from(row: SubmarineRow) -> Self {
        Self {
            name: row.name,
            parts: row.parts,
        }
    }
}

#[derive(Debug)]
pub struct ExportSnapshot {
    pub settings: ExportSettings,
    pub submarine: ExportSubmarine,
    pub books: Vec<ExportBook>,
    pub readings: Vec<ExportReading>,
}

#[derive(FromRow)]
struct SettingsRow {
    language: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportDocument<'a> {
    format_version: u32,
    exported_at: String,
    settings: &'a ExportSettings,
    submarine: &'a ExportSubmarine,
    books: &'a [ExportBook],
    reading_records: &'a [ExportReading],
}

fn csv_text(value: &str) -> String {
    let mut safe = value.to_owned();
    if matches!(
        safe.chars().next(),
        Some('=' | '+' | '-' | '@' | '\t' | '\r' | '\n')
    ) {
        safe.insert(0, '\'');
    }
    format!("\"{}\"", safe.replace('"', "\"\""))
}

fn books_csv(books: &[ExportBook]) -> String {
    let mut output = String::from("\u{feff}book_id,title,finished_on,pages\r\n");
    for book in books {
        output.push_str(&format!(
            "{},{},{},{}\r\n",
            book.id,
            csv_text(&book.title),
            book.finished_on
                .map(|date| date.to_string())
                .unwrap_or_default(),
            book.cover
                .as_ref()
                .and_then(|cover| cover.pages)
                .map(|pages| pages.to_string())
                .unwrap_or_default(),
        ));
    }
    output
}

fn readings_csv(readings: &[ExportReading]) -> String {
    let mut output = String::from(
        "\u{feff}reading_id,activity_date,book_id,book_title,pages,active_seconds,seconds_per_page\r\n",
    );
    for reading in readings {
        output.push_str(&format!(
            "{},{},{},{},{},{},{:.3}\r\n",
            reading.id,
            reading.activity_date,
            reading.book_id,
            csv_text(&reading.book_title),
            reading.pages,
            reading.active_seconds,
            reading.seconds_per_page,
        ));
    }
    output
}

/// Start the read-only transaction used for one export and establish its snapshot.
pub async fn begin_export_snapshot(pool: &PgPool) -> Result<Transaction<'_, Postgres>> {
    let mut transaction = pool.begin().await.context("start export snapshot")?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *transaction)
        .await
        .context("set export snapshot isolation")?;
    // PostgreSQL takes the repeatable-read snapshot at the first query.
    sqlx::query("SELECT 1")
        .execute(&mut *transaction)
        .await
        .context("establish export snapshot")?;
    Ok(transaction)
}

/// Everything that belongs to one account.
pub async fn read_export_snapshot(
    transaction: &mut Transaction<'_, Postgres>,
    account_id: i64,
) -> Result<ExportSnapshot> {
    let settings = sqlx::query_as::<_, SettingsRow>("SELECT language FROM accounts WHERE id = $1")
        .bind(account_id)
        .fetch_optional(&mut **transaction)
        .await
        .context("read the settings for export")?
        .ok_or_else(|| anyhow::anyhow!("the account is missing"))?;
    let language = Language::from_db(&settings.language)
        .ok_or_else(|| anyhow::anyhow!("app language is invalid"))?;
    let settings = ExportSettings { language };
    let submarine =
        sqlx::query_as::<_, SubmarineRow>("SELECT name, parts FROM submarine WHERE id = $1")
            .bind(account_id)
            .fetch_one(&mut **transaction)
            .await
            .context("read the submarine for export")?
            .into();

    let books = sqlx::query_as::<_, BookRow>(
        "SELECT b.id, b.title, b.finished_on, c.image, c.pages
         FROM books b
         LEFT JOIN book_covers c ON c.book_id = b.id
         WHERE b.account_id = $1
         ORDER BY b.id",
    )
    .bind(account_id)
    .fetch_all(&mut **transaction)
    .await
    .context("read books for export")?
    .into_iter()
    .map(ExportBook::from)
    .collect();
    let readings = sqlx::query_as::<_, ReadingRow>(
        "SELECT r.id, r.book_id, b.title AS book_title, r.activity_date, r.pages, r.active_seconds
         FROM reading_records r
         JOIN books b ON b.id = r.book_id
         WHERE r.account_id = $1 AND r.deleted_at IS NULL
         ORDER BY r.activity_date, r.id",
    )
    .bind(account_id)
    .fetch_all(&mut **transaction)
    .await
    .context("read readings for export")?
    .into_iter()
    .map(ExportReading::from)
    .collect();
    Ok(ExportSnapshot {
        settings,
        submarine,
        books,
        readings,
    })
}

pub async fn load_export_snapshot(pool: &PgPool, account_id: i64) -> Result<ExportSnapshot> {
    let mut transaction = begin_export_snapshot(pool).await?;
    let snapshot = read_export_snapshot(&mut transaction, account_id).await?;
    transaction
        .commit()
        .await
        .context("commit export snapshot")?;
    Ok(snapshot)
}

/// The text of `skill-trail.json`.
pub fn document_json(exported_at: DateTime<Utc>, snapshot: &ExportSnapshot) -> Result<String> {
    let exported_at = exported_at.to_rfc3339_opts(SecondsFormat::Secs, true);
    let document = ExportDocument {
        format_version: FORMAT_VERSION,
        exported_at,
        settings: &snapshot.settings,
        submarine: &snapshot.submarine,
        books: &snapshot.books,
        reading_records: &snapshot.readings,
    };
    let mut json = serde_json::to_string_pretty(&document).context("serialize export JSON")?;
    json.push('\n');
    Ok(json)
}

pub fn build_archive(exported_at: DateTime<Utc>, snapshot: &ExportSnapshot) -> Result<Vec<u8>> {
    let json = document_json(exported_at, snapshot)?;
    let mut archive = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    archive
        .start_file(JSON_ENTRY, options)
        .context("start export JSON entry")?;
    archive
        .write_all(json.as_bytes())
        .context("write export JSON entry")?;
    archive
        .start_file("books.csv", options)
        .context("start books CSV entry")?;
    archive
        .write_all(books_csv(&snapshot.books).as_bytes())
        .context("write books CSV entry")?;
    archive
        .start_file("reading_records.csv", options)
        .context("start readings CSV entry")?;
    archive
        .write_all(readings_csv(&snapshot.readings).as_bytes())
        .context("write readings CSV entry")?;
    let cursor = archive.finish().context("finish export archive")?;
    Ok(cursor.into_inner())
}

#[cfg(test)]
mod tests {
    use super::csv_text;

    #[test]
    fn csv_text_quotes_and_neutralises_spreadsheet_formulas() {
        assert_eq!(csv_text("Månebok"), "\"Månebok\"");
        assert_eq!(csv_text("En \"god\" bok"), "\"En \"\"god\"\" bok\"");
        assert_eq!(csv_text("=1+1"), "\"'=1+1\"");
        assert_eq!(csv_text("+1+1"), "\"'+1+1\"");
        assert_eq!(csv_text("-1+1"), "\"'-1+1\"");
        assert_eq!(csv_text("@SUM(A1:A2)"), "\"'@SUM(A1:A2)\"");
        assert_eq!(csv_text("\t=1+1"), "\"'\t=1+1\"");
        assert_eq!(csv_text("\r=1+1"), "\"'\r=1+1\"");
        assert_eq!(csv_text("\n=1+1"), "\"'\n=1+1\"");
    }
}
