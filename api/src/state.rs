use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use tokio::sync::Semaphore;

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
    pub(crate) login_semaphore: Arc<Semaphore>,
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
            login_semaphore: Arc::new(Semaphore::new(2)),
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
    pub fn retry_after(&self, role: Role) -> Option<u64> {
        let now = Instant::now();
        let mut attempts = self
            .attempts
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(attempt) = attempts.get(&role)
            && let Some(until) = attempt.blocked_until
        {
            if until > now {
                return Some((until - now).as_secs_f64().ceil() as u64);
            }
            attempts.remove(&role);
        }
        None
    }

    pub fn record_failure(&self, role: Role) {
        let now = Instant::now();
        let mut attempts = self
            .attempts
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let attempt = attempts.entry(role).or_default();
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

    pub fn record_success(&self, role: Role) {
        self.attempts
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(&role);
    }
}
