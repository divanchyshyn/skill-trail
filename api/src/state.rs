use std::sync::Arc;

use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::{
    library::Library,
    limits::{AccountLimits, SignInLimits},
    passwords::PasswordDesk,
    traffic::{DailyTraffic, VisitorLimits},
};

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
    pub(crate) sign_in_limits: Arc<SignInLimits>,
    pub(crate) account_limits: Arc<AccountLimits>,
    pub(crate) visitor_limits: Arc<VisitorLimits>,
    pub(crate) traffic: Arc<DailyTraffic>,
    pub(crate) passwords: Arc<PasswordDesk>,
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
            sign_in_limits: Arc::default(),
            account_limits: Arc::default(),
            visitor_limits: Arc::default(),
            traffic: Arc::default(),
            passwords: Arc::default(),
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
