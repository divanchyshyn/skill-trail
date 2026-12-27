use std::collections::BTreeSet;

use chrono::{DateTime, NaiveDate, Utc};
use chrono_tz::Europe::Oslo;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::workshop::{Submarine, SubmarineRow};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    Nb,
    En,
}

impl Language {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Nb => "nb",
            Self::En => "en",
        }
    }

    pub fn from_db(value: &str) -> Option<Self> {
        match value {
            "nb" => Some(Self::Nb),
            "en" => Some(Self::En),
            _ => None,
        }
    }
}

pub fn oslo_today(now: DateTime<Utc>) -> NaiveDate {
    now.with_timezone(&Oslo).date_naive()
}

/// Returns an email address as it is stored: in small letters, without
/// surrounding spaces. Only plain addresses are taken, so that one can never
/// stand for several people or carry anything else into a message.
pub fn normalize_email(input: &str) -> Result<String, &'static str> {
    const WRONG: &str = "That is not an email address.";
    let email = input.trim().to_ascii_lowercase();
    let (name, domain) = email.rsplit_once('@').ok_or(WRONG)?;
    let name_is_fine = (1..=64).contains(&name.len())
        && !name.starts_with('.')
        && !name.ends_with('.')
        && !name.contains("..")
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".!#$%&'*+/=?^_`{|}~-".contains(&byte));
    let domain_is_fine = domain.contains('.')
        && domain.split('.').all(|label| {
            (1..=63).contains(&label.len())
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
        });
    if email.len() <= 254 && name_is_fine && domain_is_fine {
        Ok(email)
    } else {
        Err(WRONG)
    }
}

/// Returns the title as it is stored, without surrounding spaces.
pub fn normalize_title(input: &str) -> Result<String, &'static str> {
    let title = input.trim();
    let length = title.chars().count();
    if length == 0 || length > 200 || title.chars().any(char::is_control) {
        return Err("Book titles must contain 1 to 200 characters and no control characters.");
    }
    Ok(title.to_string())
}

pub fn validate_finish_date(finished_on: NaiveDate, today: NaiveDate) -> Result<(), &'static str> {
    if finished_on > today {
        return Err("The finish date cannot be in the future.");
    }
    Ok(())
}

pub fn validate_reading(
    activity_date: NaiveDate,
    pages: i32,
    active_seconds: i32,
    today: NaiveDate,
) -> Result<(), &'static str> {
    if pages <= 0 {
        return Err("Pages must be a positive whole number.");
    }
    if active_seconds <= 0 {
        return Err("Active reading time must be at least one second.");
    }
    if activity_date > today {
        return Err("The reading date cannot be in the future.");
    }
    Ok(())
}

/// Counts the consecutive reading days ending today, or yesterday when today
/// has no reading yet. A full missed calendar day ends the current run.
pub fn current_streak(today: NaiveDate, dates: &[NaiveDate]) -> i32 {
    let mut remaining: BTreeSet<NaiveDate> = dates.iter().copied().collect();
    let mut cursor = if remaining.contains(&today) {
        today
    } else {
        match today.pred_opt() {
            Some(yesterday) => yesterday,
            None => return 0,
        }
    };

    let mut streak = 0;
    while remaining.remove(&cursor) {
        streak += 1;
        cursor = match cursor.pred_opt() {
            Some(previous) => previous,
            None => break,
        };
    }
    streak
}

#[derive(Clone, Debug, FromRow)]
pub struct ReadingRow {
    pub id: i64,
    pub book_id: i64,
    pub book_title: String,
    pub activity_date: NaiveDate,
    pub pages: i32,
    pub active_seconds: i32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressResponse {
    pub today: NaiveDate,
    pub summary: ProgressSummary,
    pub readings: Vec<ReadingProgress>,
    pub submarine: Submarine,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressSummary {
    pub total_seconds: i64,
    pub total_pages: i64,
    pub seconds_per_page: Option<f64>,
    pub current_streak_days: i32,
    pub finished_books: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadingProgress {
    pub id: i64,
    pub book_id: i64,
    pub book_title: String,
    pub activity_date: NaiveDate,
    pub pages: i32,
    pub active_seconds: i32,
    pub seconds_per_page: f64,
}

impl ReadingProgress {
    pub fn from_row(row: ReadingRow) -> Self {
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

pub fn seconds_per_page(seconds: i64, pages: i64) -> Option<f64> {
    (pages > 0).then(|| seconds as f64 / pages as f64)
}

pub fn build_progress(
    today: NaiveDate,
    mut rows: Vec<ReadingRow>,
    finished_books: i64,
    submarine: SubmarineRow,
) -> ProgressResponse {
    rows.sort_by_key(|row| (row.activity_date, row.id));
    let total_seconds: i64 = rows.iter().map(|row| i64::from(row.active_seconds)).sum();
    let total_pages: i64 = rows.iter().map(|row| i64::from(row.pages)).sum();
    let dates: Vec<NaiveDate> = rows.iter().map(|row| row.activity_date).collect();

    let readings = rows.into_iter().map(ReadingProgress::from_row).collect();

    ProgressResponse {
        today,
        summary: ProgressSummary {
            total_seconds,
            total_pages,
            seconds_per_page: seconds_per_page(total_seconds, total_pages),
            current_streak_days: current_streak(today, &dates),
            finished_books,
        },
        readings,
        submarine: Submarine::new(submarine, total_pages),
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;

    fn date(year: i32, month: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(year, month, day).unwrap()
    }

    #[test]
    fn an_address_is_kept_in_one_way_only() {
        for typed in ["reader@example.test", "  Reader@Example.TEST "] {
            assert_eq!(normalize_email(typed).unwrap(), "reader@example.test");
        }
        for fine in [
            "a@b.no",
            "first.last+dive@mail.example.test",
            "o'neil@example.test",
        ] {
            assert_eq!(normalize_email(fine).unwrap(), fine);
        }
    }

    #[test]
    fn refuses_what_is_not_one_plain_address() {
        let too_long = format!("{}@example.test", "a".repeat(65));
        for wrong in [
            "",
            "reader",
            "@example.test",
            "reader@",
            "reader@localhost",
            "reader@example..test",
            "reader@-example.test",
            ".reader@example.test",
            "rea..der@example.test",
            "one@example.test,two@example.test",
            "one@two@example.test",
            "Reader <reader@example.test>",
            "reader@example.test\r\nBcc: other@example.test",
            "rea der@example.test",
            "lærer@example.test",
            too_long.as_str(),
        ] {
            assert!(normalize_email(wrong).is_err(), "{wrong:?}");
        }
    }

    fn reading(id: i64, activity_date: NaiveDate, pages: i32, active_seconds: i32) -> ReadingRow {
        ReadingRow {
            id,
            book_id: 1,
            book_title: "Bok".to_string(),
            activity_date,
            pages,
            active_seconds,
        }
    }

    #[test]
    fn streak_counts_distinct_days_ending_today_or_yesterday() {
        let today = date(2026, 12, 21);
        let yesterday = date(2026, 12, 20);
        let day_before = date(2026, 12, 19);
        let older = date(2026, 12, 17);

        assert_eq!(current_streak(today, &[]), 0);
        assert_eq!(current_streak(today, &[today, yesterday, today]), 2);
        assert_eq!(current_streak(today, &[today, yesterday, day_before]), 3);
        assert_eq!(current_streak(today, &[yesterday, day_before]), 2);
        assert_eq!(current_streak(today, &[older]), 0);
        assert_eq!(current_streak(today, &[today, day_before]), 1);
        assert_eq!(
            current_streak(today, &[today, yesterday, day_before, older]),
            3
        );
    }

    #[test]
    fn oslo_today_changes_at_oslo_midnight() {
        let before = Utc.with_ymd_and_hms(2026, 12, 21, 22, 59, 59).unwrap();
        let after = Utc.with_ymd_and_hms(2026, 12, 21, 23, 0, 0).unwrap();

        assert_eq!(oslo_today(before), date(2026, 12, 21));
        assert_eq!(oslo_today(after), date(2026, 12, 22));
    }

    #[test]
    fn totals_use_total_seconds_over_total_pages_not_rounded_ratios() {
        let today = date(2026, 12, 21);
        let progress = build_progress(
            today,
            vec![reading(2, today, 2, 8 * 60), reading(1, today, 1, 10 * 60)],
            0,
            SubmarineRow::default(),
        );

        assert_eq!(progress.summary.total_seconds, 18 * 60);
        assert_eq!(progress.summary.total_pages, 3);
        assert_eq!(progress.summary.seconds_per_page, Some(6.0 * 60.0));
        assert_ne!(progress.summary.seconds_per_page, Some(7.0 * 60.0));
        assert_eq!(progress.readings[0].id, 1);
        assert_eq!(progress.readings[0].seconds_per_page, 10.0 * 60.0);
        assert_eq!(progress.readings[1].seconds_per_page, 4.0 * 60.0);
        assert_eq!(progress.summary.current_streak_days, 1);
        assert_eq!(progress.submarine.waiting, 0);
    }

    #[test]
    fn empty_progress_has_zero_totals_and_no_average() {
        let today = date(2026, 12, 21);
        let progress = build_progress(today, vec![], 0, SubmarineRow::default());

        assert_eq!(progress.summary.total_seconds, 0);
        assert_eq!(progress.summary.total_pages, 0);
        assert_eq!(progress.summary.seconds_per_page, None);
        assert_eq!(progress.summary.current_streak_days, 0);
        assert_eq!(progress.summary.finished_books, 0);
    }
}
