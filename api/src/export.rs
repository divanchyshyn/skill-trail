use std::io::{Cursor, Write};

use anyhow::{Context, Result};
use chrono::{DateTime, SecondsFormat, Utc};
use serde::Serialize;
use sqlx::FromRow;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::domain::{Language, ReadingRow};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportProfile {
    pub display_name: String,
    pub language: Language,
}

#[derive(Debug, FromRow, Serialize)]
pub struct ExportBook {
    pub id: i64,
    pub title: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportDocument<'a> {
    format_version: u32,
    exported_at: String,
    profile: &'a ExportProfile,
    books: &'a [ExportBook],
    reading_records: &'a [ExportReading],
}

fn csv_text(value: &str) -> String {
    let mut safe = value.to_owned();
    if matches!(
        safe.chars().next(),
        Some('=' | '+' | '-' | '@' | '\t' | '\r')
    ) {
        safe.insert(0, '\'');
    }
    format!("\"{}\"", safe.replace('"', "\"\""))
}

fn books_csv(books: &[ExportBook]) -> String {
    let mut output = String::from("\u{feff}book_id,title\r\n");
    for book in books {
        output.push_str(&format!("{},{}\r\n", book.id, csv_text(&book.title)));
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

pub fn build_archive(
    exported_at: DateTime<Utc>,
    profile: &ExportProfile,
    books: &[ExportBook],
    readings: &[ExportReading],
) -> Result<Vec<u8>> {
    let exported_at = exported_at.to_rfc3339_opts(SecondsFormat::Secs, true);
    let document = ExportDocument {
        format_version: 1,
        exported_at,
        profile,
        books,
        reading_records: readings,
    };
    let mut json = serde_json::to_string_pretty(&document).context("serialize export JSON")?;
    json.push('\n');

    let mut archive = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    archive
        .start_file("skill-trail.json", options)
        .context("start export JSON entry")?;
    archive
        .write_all(json.as_bytes())
        .context("write export JSON entry")?;
    archive
        .start_file("books.csv", options)
        .context("start books CSV entry")?;
    archive
        .write_all(books_csv(books).as_bytes())
        .context("write books CSV entry")?;
    archive
        .start_file("reading_records.csv", options)
        .context("start readings CSV entry")?;
    archive
        .write_all(readings_csv(readings).as_bytes())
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
    }
}
