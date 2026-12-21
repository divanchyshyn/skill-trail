use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use tokio::sync::{Mutex, MutexGuard};

use crate::domain::Role;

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
        }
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
    attempts: Mutex<HashMap<Role, LoginAttempt>>,
}

impl LoginThrottle {
    /// Serialises sign-in attempts for the same role so a burst cannot all
    /// pass the check before the first failure is recorded.
    pub async fn attempt(&self, role: Role) -> LoginAttemptGuard<'_> {
        LoginAttemptGuard {
            attempts: self.attempts.lock().await,
            role,
        }
    }
}

pub struct LoginAttemptGuard<'a> {
    attempts: MutexGuard<'a, HashMap<Role, LoginAttempt>>,
    role: Role,
}

impl LoginAttemptGuard<'_> {
    pub fn retry_after(&mut self) -> Option<u64> {
        let now = Instant::now();
        if let Some(attempt) = self.attempts.get(&self.role)
            && let Some(until) = attempt.blocked_until
        {
            if until > now {
                return Some((until - now).as_secs_f64().ceil() as u64);
            }
            self.attempts.remove(&self.role);
        }
        None
    }

    pub fn record_failure(&mut self) {
        let now = Instant::now();
        let attempt = self.attempts.entry(self.role).or_default();
        if attempt.blocked_until.is_some_and(|until| until > now) {
            return;
        }
        if attempt.blocked_until.is_some() {
            *attempt = LoginAttempt::default();
        }
        attempt.failures += 1;
        if attempt.failures >= LOGIN_FAILURE_LIMIT {
            attempt.failures = 0;
            attempt.blocked_until = Some(now + LOGIN_BLOCK);
        }
    }

    pub fn record_success(&mut self) {
        self.attempts.remove(&self.role);
    }
}
