//! Links that are sent by email, each good for one use.
//!
//! Whoever opens one has shown that the address is theirs. The secret in it
//! stands after the `#`, so a browser never sends it to a server by itself, and
//! only its hash is stored here.

use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use sqlx::{PgConnection, Postgres, Transaction};

use crate::{
    auth::{hash_token, new_token},
    domain::Language,
    error::ApiError,
    letters::Letter,
    limits::{MOST_ACCOUNTS, MOST_EMAILS_A_DAY, MOST_EMAILS_A_MONTH, MOST_PASSWORD_EMAILS_A_MONTH},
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

pub async fn forget_invitation(connection: &mut PgConnection, email: &str) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM email_links WHERE purpose = 'invite' AND email = $1")
        .bind(email)
        .execute(connection)
        .await?;
    Ok(())
}

/// Who asked for a link to choose a new password.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum AskedBy {
    /// Anybody who typed the address. They cannot use up all the emails there are.
    Anybody,
    Administrator,
}

pub async fn send_password_link(
    state: &AppState,
    account_id: i64,
    asked_by: AskedBy,
) -> Result<(), ApiError> {
    let now = state.clock.now();
    let mut transaction = state.pool.begin().await?;
    // Locked first, always before the emails: deleting an account does it in that order.
    let (email, language): (String, String) = sqlx::query_as(
        "SELECT email, language FROM accounts
         WHERE id = $1 AND email IS NOT NULL AND blocked_at IS NULL
         FOR UPDATE",
    )
    .bind(account_id)
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or_else(ApiError::account_not_found)?;
    let language = Language::from_db(&language).ok_or_else(ApiError::internal)?;
    let most = match asked_by {
        AskedBy::Anybody => MOST_PASSWORD_EMAILS_A_MONTH,
        AskedBy::Administrator => MOST_EMAILS_A_MONTH,
    };
    count_email(&mut transaction, "password", Some(account_id), most, now).await?;
    let link = Link {
        purpose: Purpose::Password,
        email,
        account_id: Some(account_id),
        language,
    };
    send_link(state, transaction, &link, now).await
}

/// Sends a link to the address that an account is to have from now on. If somebody
/// else has that address, nothing is sent and nothing is said.
pub async fn send_address_link(
    state: &AppState,
    account_id: i64,
    new_email: &str,
) -> Result<(), ApiError> {
    let now = state.clock.now();
    let mut transaction = state.pool.begin().await?;
    let language: String = sqlx::query_scalar(
        "SELECT language FROM accounts WHERE id = $1 AND blocked_at IS NULL FOR UPDATE",
    )
    .bind(account_id)
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or_else(ApiError::account_not_found)?;
    count_email(
        &mut transaction,
        "email",
        Some(account_id),
        MOST_EMAILS_A_MONTH,
        now,
    )
    .await?;
    let taken: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM accounts WHERE email = $1)")
        .bind(new_email)
        .fetch_one(&mut *transaction)
        .await?;
    if taken {
        // It counts all the same. Otherwise the limit would tell what the answer does not.
        transaction.commit().await?;
        return Ok(());
    }
    let link = Link {
        purpose: Purpose::Email,
        email: new_email.to_owned(),
        account_id: Some(account_id),
        language: Language::from_db(&language).ok_or_else(ApiError::internal)?,
    };
    send_link(state, transaction, &link, now).await
}

/// Invites somebody. A second invitation to the same address replaces the first.
pub async fn send_invitation(
    state: &AppState,
    email: &str,
    language: Language,
) -> Result<(), ApiError> {
    let now = state.clock.now();
    let mut transaction = state.pool.begin().await?;
    // This also makes sure that two invitations are counted one after the other.
    count_email(&mut transaction, "invite", None, MOST_EMAILS_A_MONTH, now).await?;
    let (exists, others): (bool, i64) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM accounts WHERE email = $1),
                (SELECT count(*) FROM accounts)
                + (SELECT count(*) FROM email_links
                   WHERE purpose = 'invite' AND email <> $1 AND expires_at > $2)",
    )
    .bind(email)
    .bind(now)
    .fetch_one(&mut *transaction)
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
    send_link(state, transaction, &link, now).await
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
    let counted = async {
        let mut transaction = state.pool.begin().await?;
        let now = state.clock.now();
        count_email(
            &mut transaction,
            "notice",
            account_id,
            MOST_EMAILS_A_MONTH,
            now,
        )
        .await?;
        transaction.commit().await?;
        Ok::<_, ApiError>(())
    };
    if let Err(error) = counted.await {
        tracing::warn!(?error, "a notice was not sent");
    } else if let Err(error) = state.mailer.send(letter.to(email, language)).await {
        tracing::warn!(%error, "a notice was not sent");
    }
}

/// Counts an email before it is sent, or refuses it. Nobody else can count until
/// the transaction is over.
async fn count_email(
    transaction: &mut Transaction<'_, Postgres>,
    kind: &str,
    account_id: Option<i64>,
    most_a_month: i64,
    now: DateTime<Utc>,
) -> Result<(), ApiError> {
    sqlx::query("LOCK TABLE sent_emails IN SHARE ROW EXCLUSIVE MODE")
        .execute(&mut **transaction)
        .await?;
    sqlx::query("DELETE FROM sent_emails WHERE sent_at <= $1")
        .bind(now - Duration::days(31))
        .execute(&mut **transaction)
        .await?;
    let (all, today): (i64, i64) = sqlx::query_as(
        "SELECT count(*),
                count(*) FILTER (WHERE account_id = $1 AND kind = $2 AND sent_at > $3)
         FROM sent_emails",
    )
    .bind(account_id)
    .bind(kind)
    .bind(now - Duration::days(1))
    .fetch_one(&mut **transaction)
    .await?;
    if all >= most_a_month || today >= MOST_EMAILS_A_DAY {
        tracing::warn!(kind, all, today, "too many emails have been sent");
        return Err(ApiError::too_many_emails());
    }
    sqlx::query("INSERT INTO sent_emails (sent_at, kind, account_id) VALUES ($1, $2, $3)")
        .bind(now)
        .bind(kind)
        .bind(account_id)
        .execute(&mut **transaction)
        .await?;
    Ok(())
}

/// Stores the link in place of the one before it, and sends it.
async fn send_link(
    state: &AppState,
    mut transaction: Transaction<'_, Postgres>,
    link: &Link,
    now: DateTime<Utc>,
) -> Result<(), ApiError> {
    sqlx::query(
        "DELETE FROM email_links
         WHERE expires_at <= $1
            OR (purpose = $2 AND (account_id = $3 OR (purpose = 'invite' AND email = $4)))",
    )
    .bind(now)
    .bind(link.purpose.as_str())
    .bind(link.account_id)
    .bind(&link.email)
    .execute(&mut *transaction)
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
    .bind(now)
    .bind(now + link.purpose.lifetime())
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await?;

    // The address of the app is ours to know. A request could claim another one.
    let address = format!(
        "{}/#/{}/{token}",
        state.public_origin(),
        link.purpose.page()
    );
    let link_in_letter = address.as_str();
    let letter = match link.purpose {
        Purpose::Invite => Letter::Invitation {
            link: link_in_letter,
        },
        Purpose::Password => Letter::NewPassword {
            link: link_in_letter,
        },
        Purpose::Email => Letter::NewAddress {
            link: link_in_letter,
        },
    };
    state
        .mailer
        .send(letter.to(&link.email, link.language))
        .await
        .map_err(|error| {
            tracing::warn!(%error, purpose = link.purpose.as_str(), "a link was not sent");
            ApiError::email_not_sent()
        })
}
