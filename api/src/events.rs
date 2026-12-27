//! What has happened to the accounts, for the administrator to look through.
//! It never says which address, only the number of the account.

use chrono::{DateTime, Duration, Utc};
use sqlx::PgConnection;

use crate::state::AppState;

const KEPT_DAYS: i64 = 90;
/// Far more than there will be, unless somebody makes them on purpose.
const MOST_EVENTS: i64 = 10_000;
const MOST_REPEATS_A_DAY: i64 = 5;

/// Each one also has a sentence in both languages in `web/src/i18n.ts`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    Invited,
    InvitationCancelled,
    Joined,
    PasswordChanged,
    /// With a link from an email.
    PasswordReset,
    /// Somebody typed the address and asked for a new password.
    PasswordLinkAsked,
    PasswordLinkSent,
    AddressChanged,
    OthersSignedOut,
    SignedOut,
    Blocked,
    Unblocked,
    DeletedByOwner,
    Deleted,
    AuthenticatorAdded,
    AdminOpened,
    WrongCode,
    /// So many in a day that somebody may be guessing.
    CodesUsedUp,
    /// `skill-trail admin reset`
    AdminReset,
}

impl Event {
    fn as_str(self) -> &'static str {
        match self {
            Self::Invited => "invited",
            Self::InvitationCancelled => "invitation_cancelled",
            Self::Joined => "joined",
            Self::PasswordChanged => "password_changed",
            Self::PasswordReset => "password_reset",
            Self::PasswordLinkAsked => "password_link_asked",
            Self::PasswordLinkSent => "password_link_sent",
            Self::AddressChanged => "address_changed",
            Self::OthersSignedOut => "others_signed_out",
            Self::SignedOut => "signed_out",
            Self::Blocked => "blocked",
            Self::Unblocked => "unblocked",
            Self::DeletedByOwner => "deleted_by_owner",
            Self::Deleted => "deleted",
            Self::AuthenticatorAdded => "authenticator_added",
            Self::AdminOpened => "admin_opened",
            Self::WrongCode => "wrong_code",
            Self::CodesUsedUp => "codes_used_up",
            Self::AdminReset => "admin_reset",
        }
    }

    /// Whoever is signed in can do these again and again. After a few in a day
    /// they say nothing new, and would push everything else out of the log.
    fn can_be_repeated(self) -> bool {
        matches!(self, Self::PasswordChanged | Self::OthersSignedOut)
    }
}

/// Belongs in the transaction of what has happened, if there is one.
pub async fn record(
    connection: &mut PgConnection,
    event: Event,
    account_id: Option<i64>,
    now: DateTime<Utc>,
) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO security_events (happened_at, kind, account_id)
         SELECT $1, $2, $3
         WHERE NOT $4 OR $5 > (
             SELECT count(*) FROM security_events
             WHERE kind = $2 AND account_id = $3 AND happened_at > $6
         )",
    )
    .bind(now)
    .bind(event.as_str())
    .bind(account_id)
    .bind(event.can_be_repeated())
    .bind(MOST_REPEATS_A_DAY)
    .bind(now - Duration::days(1))
    .execute(connection)
    .await?;
    Ok(())
}

/// When wrong codes were typed in the last day, the first one first. A reset by
/// the operator starts over, because the password is a new one.
pub async fn wrong_codes(
    connection: &mut PgConnection,
    account_id: i64,
    now: DateTime<Utc>,
) -> sqlx::Result<Vec<DateTime<Utc>>> {
    sqlx::query_scalar(
        "SELECT happened_at FROM security_events
         WHERE kind = $1 AND account_id = $2 AND happened_at > $3 AND id > (
             SELECT COALESCE(max(id), 0) FROM security_events
             WHERE kind = $4 AND account_id = $2
         )
         ORDER BY happened_at",
    )
    .bind(Event::WrongCode.as_str())
    .bind(account_id)
    .bind(now - Duration::days(1))
    .bind(Event::AdminReset.as_str())
    .fetch_all(connection)
    .await
}

/// Says whether it was the first time in a day, or since a reset by the operator.
pub async fn record_once_a_day(
    connection: &mut PgConnection,
    event: Event,
    account_id: i64,
    now: DateTime<Utc>,
) -> sqlx::Result<bool> {
    let is_first: bool = sqlx::query_scalar(
        "SELECT NOT EXISTS (
             SELECT 1 FROM security_events
             WHERE kind = $1 AND account_id = $2 AND happened_at > $3 AND id > (
                 SELECT COALESCE(max(id), 0) FROM security_events
                 WHERE kind = $4 AND account_id = $2
             )
         )",
    )
    .bind(event.as_str())
    .bind(account_id)
    .bind(now - Duration::days(1))
    .bind(Event::AdminReset.as_str())
    .fetch_one(&mut *connection)
    .await?;
    if is_first {
        record(connection, event, Some(account_id), now).await?;
    }
    Ok(is_first)
}

/// For what has happened outside a transaction, such as an email that was sent.
pub async fn note(state: &AppState, event: Event, account_id: Option<i64>) {
    let noted = async {
        let mut connection = state.pool.acquire().await?;
        record(&mut connection, event, account_id, state.clock.now()).await
    };
    if let Err(error) = noted.await {
        tracing::error!(%error, ?event, "an event was not recorded");
    }
}

pub async fn forget_old(connection: &mut PgConnection, now: DateTime<Utc>) -> sqlx::Result<()> {
    sqlx::query(
        "DELETE FROM security_events WHERE id IN (
             SELECT id FROM security_events
             WHERE happened_at <= $1 OR id <= (SELECT max(id) FROM security_events) - $2
             FOR UPDATE SKIP LOCKED
         )",
    )
    .bind(now - Duration::days(KEPT_DAYS))
    .bind(MOST_EVENTS)
    .execute(connection)
    .await?;
    Ok(())
}
