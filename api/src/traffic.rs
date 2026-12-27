//! How much one address and everybody together may load.
//!
//! What leaves the server costs money, and anybody can ask for the files of the
//! app. So there is an amount for each day, after which new visitors wait until
//! tomorrow. Whoever is signed in can go on using the app.

use std::{
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::Duration,
};

use chrono::NaiveDate;
use sqlx::PgPool;
use tokio::time::timeout;

use crate::limits::{Allowance, Client};

/// Much more than all readers need: the whole app is about 5 MB, once.
pub const MOST_IN_A_DAY: u64 = 2_000_000_000;
/// An instance goes to sleep when nobody asks and then forgets everything. So
/// the amount is also stored, each time this much has come together.
const SAVE_EVERY: u64 = 5_000_000;
/// A visitor waits for the database no longer than this.
const SAVE_WITHIN: Duration = Duration::from_secs(1);

const REQUESTS_AT_ONCE: u32 = 600;
const REQUEST_EVERY: Duration = Duration::from_millis(100);
/// 300 MB that grow back within a day, counted in kilobytes.
const KILOBYTES_AT_ONCE: u32 = 300_000;
const KILOBYTE_EVERY: Duration = Duration::from_millis(288);

/// For each network address. A household with several devices stays far below.
pub struct VisitorLimits {
    requests: Allowance<Client>,
    kilobytes: Allowance<Client>,
}

impl Default for VisitorLimits {
    fn default() -> Self {
        Self {
            requests: Allowance::new(REQUESTS_AT_ONCE, REQUEST_EVERY),
            kilobytes: Allowance::new(KILOBYTES_AT_ONCE, KILOBYTE_EVERY),
        }
    }
}

impl VisitorLimits {
    /// Counts a request, or says how many seconds to wait.
    pub fn admit(&self, client: Client) -> Result<(), u64> {
        self.kilobytes.check(&client)?;
        self.requests.take(client)
    }

    pub fn sent(&self, client: Client, bytes: u64) {
        let kilobytes = u32::try_from(bytes.div_ceil(1000)).unwrap_or(u32::MAX);
        self.kilobytes.charge(client, kilobytes);
    }
}

#[derive(Default)]
pub struct DailyTraffic {
    today: Mutex<Day>,
}

#[derive(Default)]
struct Day {
    date: Option<NaiveDate>,
    sent: u64,
    unsaved: u64,
}

impl DailyTraffic {
    pub fn is_used_up(&self, today: NaiveDate) -> bool {
        let day = self.day();
        day.date == Some(today) && day.sent >= MOST_IN_A_DAY
    }

    pub fn count(&self, today: NaiveDate, bytes: u64) {
        let mut day = self.day();
        // An answer that began before midnight can still be on its way after it.
        if day.date < Some(today) {
            *day = Day {
                date: Some(today),
                ..Day::default()
            };
        }
        day.sent += bytes;
        day.unsaved += bytes;
    }

    /// Stores the amount when enough has come together. The server gets no time
    /// to work after an answer, so this happens before the next one.
    pub async fn save(self: &Arc<Self>, pool: &PgPool, today: NaiveDate) {
        let unsaved = {
            let mut day = self.day();
            if day.date != Some(today) || day.unsaved < SAVE_EVERY {
                return;
            }
            std::mem::take(&mut day.unsaved)
        };
        let (traffic, pool) = (Arc::clone(self), pool.clone());
        // A task of its own comes to its end also when the visitor leaves.
        let saving = tokio::spawn(async move {
            let stored = timeout(SAVE_WITHIN, store(&pool, today, unsaved)).await;
            let mut day = traffic.day();
            if day.date != Some(today) {
                return;
            }
            match stored {
                // More than this instance knows of, if it has slept today.
                Ok(Ok(stored)) => day.sent = day.sent.max(stored),
                Ok(Err(_)) | Err(_) => {
                    day.unsaved += unsaved;
                    tracing::warn!("the traffic of today was not stored");
                }
            }
        });
        let _ = saving.await;
    }

    fn day(&self) -> MutexGuard<'_, Day> {
        // The numbers are whole after every step, so a panic elsewhere does no harm to them.
        self.today.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Adds to what is stored for the day, and returns the sum.
async fn store(pool: &PgPool, today: NaiveDate, bytes: u64) -> Result<u64, sqlx::Error> {
    let sum: i64 = sqlx::query_scalar(
        "INSERT INTO traffic (day, bytes) VALUES ($1, $2)
         ON CONFLICT (day) DO UPDATE SET bytes = traffic.bytes + EXCLUDED.bytes
         RETURNING bytes",
    )
    .bind(today)
    .bind(i64::try_from(bytes).unwrap_or(i64::MAX))
    .fetch_one(pool)
    .await?;
    Ok(sum.unsigned_abs())
}
