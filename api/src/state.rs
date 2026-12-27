use std::{sync::Arc, time::Duration};

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use tokio::sync::Semaphore;

use crate::{
    config::Contact,
    library::Library,
    limits::{AccountLimits, Allowance, Client, SignInLimits},
    mail::Mailer,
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
    /// How often somebody can ask for a new password, whether there is an account or not.
    pub(crate) password_requests: Arc<Allowance<Client>>,
    /// Codes from the authenticator app. Only somebody with the password gets this far.
    pub(crate) admin_codes: Arc<Allowance<i64>>,
    pub(crate) visitor_limits: Arc<VisitorLimits>,
    pub(crate) traffic: Arc<DailyTraffic>,
    pub(crate) passwords: Arc<PasswordDesk>,
    pub(crate) library: Library,
    pub(crate) mailer: Mailer,
    pub(crate) contact: Option<Contact>,
    /// Emails are counted and links stored one at a time.
    pub(crate) email_desk: Arc<Semaphore>,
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
            password_requests: Arc::new(Allowance::new(10, Duration::from_secs(120))),
            admin_codes: Arc::new(Allowance::new(5, Duration::from_secs(300))),
            visitor_limits: Arc::default(),
            traffic: Arc::default(),
            passwords: Arc::default(),
            library: Library::none(),
            mailer: Mailer::none(),
            contact: None,
            email_desk: Arc::new(Semaphore::new(1)),
        }
    }

    /// Where covers come from. Without this no search leaves the server.
    pub fn with_library(self, library: Library) -> Self {
        Self { library, ..self }
    }

    /// Who takes the emails. Without this none is sent.
    pub fn with_mailer(self, mailer: Mailer) -> Self {
        Self { mailer, ..self }
    }

    pub fn with_contact(self, contact: Option<Contact>) -> Self {
        Self { contact, ..self }
    }

    pub(crate) fn public_origin(&self) -> &str {
        &self.public_origin
    }
}
