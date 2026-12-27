//! Links that are sent by email, each good for one use.
//!
//! Whoever opens one has shown that the address is theirs. The secret in it
//! stands after the `#`, so a browser never sends it to a server by itself, and
//! only its hash is stored here.

use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use sqlx::{PgConnection, Postgres, Transaction};
use tokio::{sync::SemaphorePermit, time::timeout};

use crate::{
    auth::{hash_token, new_token},
    domain::Language,
    error::ApiError,
    letters::Letter,
    limits::{
        EMAILS_FOR_ADMINISTRATOR, MOST_ACCOUNTS, MOST_EMAILS_A_MONTH, MOST_LINKS_A_DAY,
        MOST_NOTICES_A_DAY, MOST_OF_A_KIND_A_MONTH, MOST_PASSWORD_LINKS_A_MONTH,
    },
    state::AppState,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Purpose {
    /// Makes an account.
    Invite,
    /// Sets a new password.
    Password,
    /// Gives an account another address.
    Email,
}

impl Purpose {
    fn as_str(self) -> &'static str {
        match self {
            Self::Invite => "invite",
            Self::Password => "password",
            Self::Email => "email",
        }
    }

    fn from_db(value: &str) -> Option<Self> {
        [Self::Invite, Self::Password, Self::Email]
            .into_iter()
            .find(|purpose| purpose.as_str() == value)
    }

    fn lifetime(self) -> Duration {
        match self {
            Self::Invite => Duration::days(7),
            Self::Password | Self::Email => Duration::hours(1),
        }
    }

    fn page(self) -> &'static str {
        match self {
            Self::Invite => "join",
            Self::Password => "new-password",
            Self::Email => "new-email",
        }
    }
}

pub struct Link {
    pub purpose: Purpose,
    /// Where it was sent.
    pub email: String,
    /// Everything but an invitation belongs to an account.
    pub account_id: Option<i64>,
    pub language: Language,
}

type LinkRow = (String, String, Option<i64>, String);

fn read_link((purpose, email, account_id, language): LinkRow) -> Result<Link, ApiError> {
    Ok(Link {
        purpose: Purpose::from_db(&purpose).ok_or_else(ApiError::internal)?,
        email,
        account_id,
        language: Language::from_db(&language).ok_or_else(ApiError::internal)?,
    })
}

/// Looks at a link without using it up.
pub async fn find(state: &AppState, token: &str) -> Result<Link, ApiError> {
    let row: Option<LinkRow> = sqlx::query_as(
        "SELECT purpose, email, account_id, language FROM email_links
         WHERE token_hash = $1 AND expires_at > $2",
    )
    .bind(hash_token(token))
    .bind(state.clock.now())
    .fetch_optional(&state.pool)
    .await?;
    read_link(row.ok_or_else(ApiError::link_not_valid)?)
}

/// Uses a link up. Of two at the same time only one gets it.
pub async fn redeem(
    connection: &mut PgConnection,
    token: &str,
    purpose: Purpose,
    now: DateTime<Utc>,
) -> Result<Link, ApiError> {
    let row: Option<LinkRow> = sqlx::query_as(
        "DELETE FROM email_links
         WHERE token_hash = $1 AND purpose = $2 AND expires_at > $3
         RETURNING purpose, email, account_id, language",
    )
    .bind(hash_token(token))
    .bind(purpose.as_str())
    .bind(now)
    .fetch_optional(connection)
    .await?;
    read_link(row.ok_or_else(ApiError::link_not_valid)?)
}

/// Makes every link of an account worthless, because something about it has changed.
pub async fn forget_all(connection: &mut PgConnection, account_id: i64) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM email_links WHERE account_id = $1")
        .bind(account_id)
        .execute(connection)
        .await?;
    Ok(())
}

/// Says whether there was one.
pub async fn forget_invitation(connection: &mut PgConnection, email: &str) -> sqlx::Result<bool> {
    let forgotten = sqlx::query("DELETE FROM email_links WHERE purpose = 'invite' AND email = $1")
        .bind(email)
        .execute(connection)
        .await?;
    Ok(forgotten.rows_affected() > 0)
}

/// Clears away what has ended. Whatever somebody else is busy with can wait for the next time.
pub async fn forget_expired(connection: &mut PgConnection, now: DateTime<Utc>) -> sqlx::Result<()> {
    sqlx::query(
        "DELETE FROM email_links WHERE token_hash IN (
             SELECT token_hash FROM email_links WHERE expires_at <= $1 FOR UPDATE SKIP LOCKED
         )",
    )
    .bind(now)
    .execute(connection)
    .await?;
    Ok(())
}

/// Keeps an account as it is until the transaction is over. Whoever changes an
/// account together with its links or emails has to do this first, so that two
/// of them never wait for each other.
pub async fn lock_account(
    connection: &mut PgConnection,
    account_id: Option<i64>,
) -> sqlx::Result<Option<i64>> {
    sqlx::query_scalar("SELECT id FROM accounts WHERE id = $1 FOR UPDATE")
        .bind(account_id)
        .fetch_optional(connection)
        .await
}

/// The work in the database before an email goes out, for one email at a time.
/// However many are asked for, they never hold more than one connection. If they
/// took more, everybody would have to wait, and the wait would tell that there is
/// an account behind an address.
struct Desk<'a> {
    transaction: Transaction<'static, Postgres>,
    now: DateTime<Utc>,
    _place: SemaphorePermit<'a>,
}

/// The database needs a moment for this. If a connection to it has died, the
/// others must not wait for the only place forever.
async fn at_the_desk<T>(work: impl Future<Output = Result<T, ApiError>>) -> Result<T, ApiError> {
    timeout(std::time::Duration::from_secs(10), work)
        .await
        .unwrap_or_else(|_| {
            tracing::error!("preparing an email took too long");
            Err(ApiError::internal())
        })
}

/// How many emails of one kind may go out.
struct Quota {
    kind: &'static str,
    /// To one account.
    a_day: i64,
    /// To one account.
    a_month: i64,
    /// To all together.
    in_all: i64,
    /// The last ones of the month are for the administrator.
    is_for_administrator: bool,
}

impl Quota {
    /// The administrator may send as long as there is something left.
    fn of_administrator(kind: &'static str) -> Self {
        Self {
            kind,
            a_day: MOST_EMAILS_A_MONTH,
            a_month: MOST_EMAILS_A_MONTH,
            in_all: MOST_EMAILS_A_MONTH,
            is_for_administrator: true,
        }
    }
}

impl<'a> Desk<'a> {
    async fn open(state: &'a AppState) -> Result<Self, ApiError> {
        let place = state
            .email_desk
            .acquire()
            .await
            .map_err(|_| ApiError::internal())?;
        Ok(Self {
            transaction: state.pool.begin().await?,
            now: state.clock.now(),
            _place: place,
        })
    }

    async fn close(self) -> sqlx::Result<()> {
        self.transaction.commit().await
    }

    /// Stores a link in place of the one before it.
    async fn store(mut self, link: Link) -> Result<ReadyLink, ApiError> {
        forget_expired(&mut self.transaction, self.now).await?;
        sqlx::query(
            "DELETE FROM email_links
             WHERE purpose = $1 AND (account_id = $2 OR (purpose = 'invite' AND email = $3))",
        )
        .bind(link.purpose.as_str())
        .bind(link.account_id)
        .bind(&link.email)
        .execute(&mut *self.transaction)
        .await?;
        let (token, token_hash) = new_token();
        sqlx::query(
            "INSERT INTO email_links
                 (token_hash, purpose, email, account_id, language, created_at, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(token_hash)
        .bind(link.purpose.as_str())
        .bind(&link.email)
        .bind(link.account_id)
        .bind(link.language.as_str())
        .bind(self.now)
        .bind(self.now + link.purpose.lifetime())
        .execute(&mut *self.transaction)
        .await?;
        self.close().await?;
        Ok(ReadyLink { link, token })
    }

    /// Counts an email before it is sent, or refuses it.
    async fn count(&mut self, quota: Quota, account_id: Option<i64>) -> Result<(), ApiError> {
        // For the moment when two versions of the app are running.
        sqlx::query("LOCK TABLE sent_emails IN SHARE ROW EXCLUSIVE MODE")
            .execute(&mut *self.transaction)
            .await?;
        sqlx::query("DELETE FROM sent_emails WHERE sent_at <= $1")
            .bind(self.now - Duration::days(31))
            .execute(&mut *self.transaction)
            .await?;
        let (all, of_this_kind, this_month, today): (i64, i64, i64, i64) = sqlx::query_as(
            "SELECT count(*),
                    count(*) FILTER (WHERE kind = $2),
                    count(*) FILTER (WHERE kind = $2 AND account_id = $1),
                    count(*) FILTER (WHERE kind = $2 AND account_id = $1 AND sent_at > $3)
             FROM sent_emails",
        )
        .bind(account_id)
        .bind(quota.kind)
        .bind(self.now - Duration::days(1))
        .fetch_one(&mut *self.transaction)
        .await?;
        let most = if quota.is_for_administrator {
            MOST_EMAILS_A_MONTH
        } else {
            MOST_EMAILS_A_MONTH - EMAILS_FOR_ADMINISTRATOR
        };
        if all >= most
            || of_this_kind >= quota.in_all
            || this_month >= quota.a_month
            || today >= quota.a_day
        {
            let kind = quota.kind;
            tracing::warn!(
                kind,
                all,
                of_this_kind,
                this_month,
                today,
                "too many emails were sent"
            );
            return Err(ApiError::too_many_emails());
        }
        sqlx::query("INSERT INTO sent_emails (sent_at, kind, account_id) VALUES ($1, $2, $3)")
            .bind(self.now)
            .bind(quota.kind)
            .bind(account_id)
            .execute(&mut *self.transaction)
            .await?;
        Ok(())
    }
}

/// Who asked for a link to choose a new password.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum AskedBy {
    /// Anybody who typed the address. They must not use up all the emails there are.
    Anybody,
    /// Can still help when somebody else has used up the links for the day.
    Administrator,
}

pub async fn send_password_link(
    state: &AppState,
    account_id: i64,
    asked_by: AskedBy,
) -> Result<(), ApiError> {
    let ready = at_the_desk(password_link(state, account_id, asked_by)).await?;
    ready.send(state).await
}

async fn password_link(
    state: &AppState,
    account_id: i64,
    asked_by: AskedBy,
) -> Result<ReadyLink, ApiError> {
    let mut desk = Desk::open(state).await?;
    let (email, language): (String, String) = sqlx::query_as(
        "SELECT email, language FROM accounts
         WHERE id = $1 AND email IS NOT NULL AND blocked_at IS NULL
         FOR UPDATE",
    )
    .bind(account_id)
    .fetch_optional(&mut *desk.transaction)
    .await?
    .ok_or_else(ApiError::account_not_found)?;
    let quota = match asked_by {
        AskedBy::Anybody => Quota {
            kind: "password",
            a_day: MOST_LINKS_A_DAY,
            // Otherwise a stranger could keep somebody from getting one for weeks.
            a_month: MOST_PASSWORD_LINKS_A_MONTH,
            in_all: MOST_PASSWORD_LINKS_A_MONTH,
            is_for_administrator: false,
        },
        AskedBy::Administrator => Quota::of_administrator("password"),
    };
    desk.count(quota, Some(account_id)).await?;
    let link = Link {
        purpose: Purpose::Password,
        email,
        account_id: Some(account_id),
        language: Language::from_db(&language).ok_or_else(ApiError::internal)?,
    };
    desk.store(link).await
}

/// Sends a link to the address that an account is to have from now on. If somebody
/// else has that address, nothing is sent and nothing is said.
pub async fn send_address_link(
    state: &AppState,
    account_id: i64,
    new_email: &str,
) -> Result<(), ApiError> {
    match at_the_desk(address_link(state, account_id, new_email)).await? {
        Some(ready) => ready.send(state).await,
        None => Ok(()),
    }
}

async fn address_link(
    state: &AppState,
    account_id: i64,
    new_email: &str,
) -> Result<Option<ReadyLink>, ApiError> {
    let mut desk = Desk::open(state).await?;
    let language: String = sqlx::query_scalar(
        "SELECT language FROM accounts WHERE id = $1 AND blocked_at IS NULL FOR UPDATE",
    )
    .bind(account_id)
    .fetch_optional(&mut *desk.transaction)
    .await?
    .ok_or_else(ApiError::account_not_found)?;
    let quota = Quota {
        kind: "email",
        a_day: MOST_LINKS_A_DAY,
        a_month: MOST_OF_A_KIND_A_MONTH,
        in_all: MOST_EMAILS_A_MONTH,
        is_for_administrator: false,
    };
    desk.count(quota, Some(account_id)).await?;
    let taken: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM accounts WHERE email = $1)")
        .bind(new_email)
        .fetch_one(&mut *desk.transaction)
        .await?;
    if taken {
        // It counts all the same. Otherwise the limit would tell what the answer does not.
        desk.close().await?;
        return Ok(None);
    }
    let link = Link {
        purpose: Purpose::Email,
        email: new_email.to_owned(),
        account_id: Some(account_id),
        language: Language::from_db(&language).ok_or_else(ApiError::internal)?,
    };
    desk.store(link).await.map(Some)
}

/// Invites somebody. A second invitation to the same address replaces the first.
pub async fn send_invitation(
    state: &AppState,
    email: &str,
    language: Language,
) -> Result<(), ApiError> {
    let ready = at_the_desk(invitation(state, email, language)).await?;
    ready.send(state).await
}

async fn invitation(
    state: &AppState,
    email: &str,
    language: Language,
) -> Result<ReadyLink, ApiError> {
    let mut desk = Desk::open(state).await?;
    desk.count(Quota::of_administrator("invite"), None).await?;
    let (exists, others): (bool, i64) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM accounts WHERE email = $1),
                (SELECT count(*) FROM accounts)
                + (SELECT count(*) FROM email_links
                   WHERE purpose = 'invite' AND email <> $1 AND expires_at > $2)",
    )
    .bind(email)
    .bind(desk.now)
    .fetch_one(&mut *desk.transaction)
    .await?;
    if exists {
        return Err(ApiError::account_exists());
    }
    if others >= MOST_ACCOUNTS {
        return Err(ApiError::accounts_full());
    }
    let link = Link {
        purpose: Purpose::Invite,
        email: email.to_owned(),
        account_id: None,
        language,
    };
    desk.store(link).await
}

/// Tells the owner what has happened to the account. It has happened already, so
/// an email that cannot be sent is only written to the log.
pub async fn send_notice(
    state: &AppState,
    account_id: Option<i64>,
    email: &str,
    language: Language,
    letter: Letter<'_>,
) {
    let counted = at_the_desk(async {
        let mut desk = Desk::open(state).await?;
        // The account can be gone by now.
        let account_id = lock_account(&mut desk.transaction, account_id).await?;
        let is_for_administrator: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM accounts WHERE id = $1 AND is_admin)")
                .bind(account_id)
                .fetch_one(&mut *desk.transaction)
                .await?;
        let quota = Quota {
            kind: "notice",
            a_day: MOST_NOTICES_A_DAY,
            a_month: if is_for_administrator {
                MOST_EMAILS_A_MONTH
            } else {
                MOST_OF_A_KIND_A_MONTH
            },
            in_all: MOST_EMAILS_A_MONTH,
            is_for_administrator,
        };
        desk.count(quota, account_id).await?;
        desk.close().await?;
        Ok(())
    });
    if let Err(error) = counted.await {
        tracing::warn!(?error, "a notice was not sent");
    } else if let Err(error) = state
        .mailer
        .send(letter.to(email, language, state.public_origin()))
        .await
    {
        tracing::warn!(%error, "a notice was not sent");
    }
}

/// A link that is stored and can be sent.
struct ReadyLink {
    link: Link,
    token: String,
}

impl ReadyLink {
    async fn send(&self, state: &AppState) -> Result<(), ApiError> {
        let Link {
            purpose,
            email,
            language,
            ..
        } = &self.link;
        // The address of the app is ours to know. A request could claim another one.
        let address = format!(
            "{}/#/{}/{}",
            state.public_origin(),
            purpose.page(),
            self.token
        );
        let link = address.as_str();
        let letter = match purpose {
            Purpose::Invite => Letter::Invitation { link },
            Purpose::Password => Letter::NewPassword { link },
            Purpose::Email => Letter::NewAddress { link },
        };
        state
            .mailer
            .send(letter.to(email, *language, state.public_origin()))
            .await
            .map_err(|error| {
                tracing::warn!(%error, purpose = purpose.as_str(), "a link was not sent");
                ApiError::email_not_sent()
            })
    }
}
