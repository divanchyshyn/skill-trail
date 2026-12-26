use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use tokio::sync::{Mutex, MutexGuard};

use crate::library::Library;

pub trait Clock: Send + Sync {
    fn now(&self) -> DateTime<Utc>;
}

pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> DateTime<Utc> {
        Utc::now()
    }
}

#[derive(Clone)]
pub struct AppState {
    pub(crate) pool: PgPool,
    pub(crate) public_origin: Arc<str>,
    pub(crate) cookie_secure: bool,
    pub(crate) clock: Arc<dyn Clock>,
    pub(crate) login_throttle: Arc<LoginThrottle>,
    pub(crate) library: Library,
}

impl AppState {
    pub fn new(pool: PgPool, public_origin: impl AsRef<str>, cookie_secure: bool) -> Self {
        Self::with_clock(pool, public_origin, cookie_secure, Arc::new(SystemClock))
    }

    pub fn with_clock(
        pool: PgPool,
        public_origin: impl AsRef<str>,
        cookie_secure: bool,
        clock: Arc<dyn Clock>,
    ) -> Self {
        Self {
            pool,
            public_origin: Arc::from(public_origin.as_ref().trim_end_matches('/')),
            cookie_secure,
            clock,
            login_throttle: Arc::new(LoginThrottle::default()),
            library: Library::none(),
        }
    }

    /// Where covers come from. Without this no search leaves the server.
    pub fn with_library(self, library: Library) -> Self {
        Self { library, ..self }
    }

    pub(crate) fn public_origin(&self) -> &str {
        &self.public_origin
    }
}

const LOGIN_FAILURE_LIMIT: u32 = 5;
const LOGIN_BLOCK: Duration = Duration::from_secs(30);

#[derive(Default)]
struct LoginAttempt {
    failures: u32,
    blocked_until: Option<Instant>,
}

#[derive(Default)]
pub struct LoginThrottle {
    attempt: Mutex<LoginAttempt>,
}

impl LoginThrottle {
    /// Serialises sign-in attempts so a burst cannot pass the check before
    /// the first failure is recorded.
    pub async fn attempt(&self) -> LoginAttemptGuard<'_> {
        LoginAttemptGuard {
            attempt: self.attempt.lock().await,
        }
    }
}

pub struct LoginAttemptGuard<'a> {
    attempt: MutexGuard<'a, LoginAttempt>,
}

impl LoginAttemptGuard<'_> {
    pub fn retry_after(&mut self) -> Option<u64> {
        let now = Instant::now();
        if let Some(until) = self.attempt.blocked_until {
            if until > now {
                return Some((until - now).as_secs_f64().ceil() as u64);
            }
            *self.attempt = LoginAttempt::default();
        }
        None
    }

    pub fn record_failure(&mut self) {
        let now = Instant::now();
        if self.attempt.blocked_until.is_some_and(|until| until > now) {
            return;
        }
        if self.attempt.blocked_until.is_some() {
            *self.attempt = LoginAttempt::default();
        }
        self.attempt.failures += 1;
        if self.attempt.failures >= LOGIN_FAILURE_LIMIT {
            self.attempt.failures = 0;
            self.attempt.blocked_until = Some(now + LOGIN_BLOCK);
        }
    }

    pub fn record_success(&mut self) {
        *self.attempt = LoginAttempt::default();
    }
}
