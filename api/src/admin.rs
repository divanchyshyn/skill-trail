//! Looking after the accounts. Only the administrator gets here, and only for a
//! while after the password and a code from the authenticator app. Nothing here
//! shows what somebody has read.

use axum::{
    Json, Router,
    extract::{FromRequestParts, Path, State},
    http::{StatusCode, request::Parts},
    routing::{get, post},
};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};

use crate::{
    accounts::{Owner, confirm, to_the_end},
    api::ApiJson,
    auth::CurrentSession,
    domain::{Language, normalize_email},
    error::ApiError,
    events::{self, Event},
    letters::Letter,
    limits::{Client, MOST_WRONG_CODES_A_DAY, WRONG_CODES_BEFORE_WARNING},
    links::{self, AskedBy},
    state::AppState,
    totp,
};

/// Then the password and a code are needed again, however busy somebody is.
const OPEN_MINUTES: i64 = 15;
const EVENTS_SHOWN: i64 = 100;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin", get(door))
        .route("/api/admin/authenticator", post(set_up_authenticator))
        .route("/api/admin/open", post(open))
        .route("/api/admin/close", post(close))
        .route("/api/admin/overview", get(overview))
        .route("/api/admin/invitations", post(invite))
        .route("/api/admin/invitations/cancel", post(cancel_invitation))
        .route("/api/admin/accounts/{id}/block", post(block))
        .route("/api/admin/accounts/{id}/unblock", post(unblock))
        .route("/api/admin/accounts/{id}/sign-out", post(sign_out))
        .route(
            "/api/admin/accounts/{id}/password-link",
            post(send_password_link),
        )
        .route("/api/admin/accounts/{id}/delete", post(delete))
}

/// The administrator in front of the door.
struct Administrator(CurrentSession);

impl FromRequestParts<AppState> for Administrator {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let session = CurrentSession::from_request_parts(parts, state).await?;
        if session.is_admin {
            Ok(Self(session))
        } else {
            Err(ApiError::admin_only())
        }
    }
}

/// Proves that the door is open. Everything about other accounts asks for this.
struct AdminArea;

impl FromRequestParts<AppState> for AdminArea {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let Administrator(session) = Administrator::from_request_parts(parts, state).await?;
        open_until(&session, state)
            .map(|_| Self)
            .ok_or_else(ApiError::admin_closed)
    }
}

fn open_until(session: &CurrentSession, state: &AppState) -> Option<DateTime<Utc>> {
    session
        .admin_until
        .filter(|until| *until > state.clock.now())
}

/// Says what the administrator needs to get in.
async fn door(
    Administrator(session): Administrator,
    State(state): State<AppState>,
) -> Result<Json<Value>, ApiError> {
    let has_authenticator: bool = sqlx::query_scalar(
        "SELECT EXISTS (
             SELECT 1 FROM admin_authenticator
             WHERE account_id = $1 AND confirmed_at IS NOT NULL
         )",
    )
    .bind(session.account_id)
    .fetch_one(&state.pool)
    .await?;
    Ok(Json(json!({
        "hasAuthenticator": has_authenticator,
        "secondsLeft": open_until(&session, &state).map(|until| {
            // Rounded up, so that an open door never has 0 seconds left.
            ((until - state.clock.now()).num_milliseconds() + 999) / 1000
        }),
    })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PasswordRequest {
    password: String,
}

/// Makes the secret for the app. As long as no code from it has been used, asking
/// again makes another one. After that only `skill-trail admin reset` does.
async fn set_up_authenticator(
    Administrator(session): Administrator,
    State(state): State<AppState>,
    client: Client,
    ApiJson(body): ApiJson<PasswordRequest>,
) -> Result<Json<Value>, ApiError> {
    let owner = Owner::of(&session);
    confirm(&state, client, &owner, body.password).await?;
    let secret = totp::new_secret();
    let stored = sqlx::query(
        "INSERT INTO admin_authenticator (account_id, secret) VALUES ($1, $2)
         ON CONFLICT (account_id) DO UPDATE SET secret = $2, last_step = NULL
         WHERE admin_authenticator.confirmed_at IS NULL",
    )
    .bind(session.account_id)
    .bind(&secret[..])
    .execute(&state.pool)
    .await?;
    if stored.rows_affected() == 0 {
        return Err(ApiError::authenticator_exists());
    }
    Ok(Json(json!({
        "secret": totp::in_letters(&secret),
        "link": totp::setup_link(&secret, &owner.email),
    })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct OpenRequest {
    password: String,
    code: String,
}

/// Opens the area in this session only.
async fn open(
    Administrator(session): Administrator,
    State(state): State<AppState>,
    client: Client,
    ApiJson(body): ApiJson<OpenRequest>,
) -> Result<Json<Value>, ApiError> {
    let owner = Owner::of(&session);
    let account_id = session.account_id;
    confirm(&state, client, &owner, body.password).await?;
    state
        .admin_codes
        .take(account_id)
        .map_err(ApiError::throttled)?;

    to_the_end(async move {
        let now = state.clock.now();
        let mut transaction = state.pool.begin().await?;
        links::lock_account(&mut transaction, Some(account_id)).await?;
        let wrong = events::wrong_codes(&mut transaction, account_id, now).await?;
        if wrong.len() >= MOST_WRONG_CODES_A_DAY {
            let wait = wrong[0] + Duration::days(1) - now;
            return Err(ApiError::too_many_codes(wait.num_seconds().unsigned_abs()));
        }
        let (secret, is_new): (Vec<u8>, bool) = sqlx::query_as(
            // Locked, so that nobody puts another secret in its place meanwhile.
            "SELECT secret, confirmed_at IS NULL FROM admin_authenticator
             WHERE account_id = $1 FOR UPDATE",
        )
        .bind(account_id)
        .fetch_optional(&mut *transaction)
        .await?
        .ok_or_else(ApiError::wrong_code)?;
        let is_right = match totp::step_of(&body.code, &secret, now) {
            Some(step) => {
                sqlx::query(
                    "UPDATE admin_authenticator
                 SET last_step = $2, confirmed_at = COALESCE(confirmed_at, $3)
                 WHERE account_id = $1 AND (last_step IS NULL OR last_step < $2)",
                )
                .bind(account_id)
                .bind(step)
                .bind(now)
                .execute(&mut *transaction)
                .await?
                .rows_affected()
                    == 1
            }
            None => false,
        };
        if !is_right {
            events::record(&mut transaction, Event::WrongCode, Some(account_id), now).await?;
            // The password was right, so this may be somebody who should not have it.
            let is_guessing = wrong.len() + 1 >= WRONG_CODES_BEFORE_WARNING
                && events::record_once_a_day(&mut transaction, Event::CodesUsedUp, account_id, now)
                    .await?;
            transaction.commit().await?;
            if is_guessing {
                owner.tell(&state, Letter::WrongCodes).await;
            }
            return Err(ApiError::wrong_code());
        }
        let until = now + Duration::minutes(OPEN_MINUTES);
        let opened = sqlx::query("UPDATE sessions SET admin_until = $2 WHERE token_hash = $1")
            .bind(&session.token_hash)
            .bind(until)
            .execute(&mut *transaction)
            .await?;
        if opened.rows_affected() == 0 {
            return Err(ApiError::unauthorized());
        }
        if is_new {
            events::record(
                &mut transaction,
                Event::AuthenticatorAdded,
                Some(account_id),
                now,
            )
            .await?;
        }
        events::record(&mut transaction, Event::AdminOpened, Some(account_id), now).await?;
        transaction.commit().await?;
        state.admin_codes.give_back(&account_id);

        if is_new {
            owner.tell(&state, Letter::AuthenticatorAdded).await;
        }
        Ok(Json(
            json!({"hasAuthenticator": true, "secondsLeft": OPEN_MINUTES * 60}),
        ))
    })
    .await
}

async fn close(
    Administrator(session): Administrator,
    State(state): State<AppState>,
) -> Result<StatusCode, ApiError> {
    sqlx::query("UPDATE sessions SET admin_until = NULL WHERE token_hash = $1")
        .bind(&session.token_hash)
        .execute(&state.pool)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct AccountRow {
    id: i64,
    email: String,
    #[serde(rename = "admin")]
    is_admin: bool,
    #[serde(rename = "joinedAt")]
    created_at: DateTime<Utc>,
    last_seen_on: Option<NaiveDate>,
    blocked: bool,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct InvitationRow {
    email: String,
    #[serde(rename = "madeAt")]
    created_at: DateTime<Utc>,
    expires_at: DateTime<Utc>,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct EventRow {
    id: i64,
    happened_at: DateTime<Utc>,
    kind: String,
    account_id: Option<i64>,
    /// None as well when the account is gone.
    email: Option<String>,
}

#[derive(Serialize)]
struct Overview {
    accounts: Vec<AccountRow>,
    invitations: Vec<InvitationRow>,
    events: Vec<EventRow>,
}

async fn overview(_: AdminArea, State(state): State<AppState>) -> Result<Json<Overview>, ApiError> {
    let accounts = sqlx::query_as(
        "SELECT id, email, is_admin, created_at, last_seen_on, blocked_at IS NOT NULL AS blocked
         FROM accounts ORDER BY is_admin DESC, email, id",
    )
    .fetch_all(&state.pool)
    .await?;
    let invitations = sqlx::query_as(
        "SELECT email, created_at, expires_at FROM email_links
         WHERE purpose = 'invite' AND expires_at > $1 ORDER BY email",
    )
    .bind(state.clock.now())
    .fetch_all(&state.pool)
    .await?;
    let events = sqlx::query_as(
        "SELECT e.id, e.happened_at, e.kind, e.account_id, a.email
         FROM security_events e LEFT JOIN accounts a ON a.id = e.account_id
         ORDER BY e.id DESC LIMIT $1",
    )
    .bind(EVENTS_SHOWN)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(Overview {
        accounts,
        invitations,
        events,
    }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct InvitationRequest {
    email: String,
    /// Of the letter. Whoever joins can choose another one.
    language: Language,
}

async fn invite(
    _: AdminArea,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<InvitationRequest>,
) -> Result<StatusCode, ApiError> {
    let email = normalize_email(&body.email).map_err(ApiError::validation)?;
    to_the_end(async move {
        links::send_invitation(&state, &email, body.language).await?;
        events::note(&state, Event::Invited, None).await;
        Ok(StatusCode::NO_CONTENT)
    })
    .await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CancelRequest {
    email: String,
}

/// The address is in the body, because addresses of pages end up in logs.
async fn cancel_invitation(
    _: AdminArea,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<CancelRequest>,
) -> Result<StatusCode, ApiError> {
    let mut transaction = state.pool.begin().await?;
    if links::forget_invitation(&mut transaction, &body.email).await? {
        let now = state.clock.now();
        events::record(&mut transaction, Event::InvitationCancelled, None, now).await?;
    }
    transaction.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Locks an account that is about to be changed. The administrator's own is not
/// changed from here, so that nobody shuts themselves out.
async fn somebody_else(connection: &mut PgConnection, id: i64) -> Result<(), ApiError> {
    let is_admin: bool =
        sqlx::query_scalar("SELECT is_admin FROM accounts WHERE id = $1 FOR UPDATE")
            .bind(id)
            .fetch_optional(connection)
            .await?
            .ok_or_else(ApiError::account_not_found)?;
    if is_admin {
        return Err(ApiError::admin_stays());
    }
    Ok(())
}

async fn end_sessions(connection: &mut PgConnection, id: i64) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM sessions WHERE account_id = $1")
        .bind(id)
        .execute(connection)
        .await?;
    Ok(())
}

/// Ends everything at once: the devices, and links that could open the account again.
async fn block(
    _: AdminArea,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiError> {
    let now = state.clock.now();
    let mut transaction = state.pool.begin().await?;
    somebody_else(&mut transaction, id).await?;
    let blocked =
        sqlx::query("UPDATE accounts SET blocked_at = $2 WHERE id = $1 AND blocked_at IS NULL")
            .bind(id)
            .bind(now)
            .execute(&mut *transaction)
            .await?;
    end_sessions(&mut transaction, id).await?;
    links::forget_all(&mut transaction, id).await?;
    if blocked.rows_affected() == 1 {
        events::record(&mut transaction, Event::Blocked, Some(id), now).await?;
    }
    transaction.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn unblock(
    _: AdminArea,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiError> {
    let mut transaction = state.pool.begin().await?;
    somebody_else(&mut transaction, id).await?;
    let unblocked = sqlx::query(
        "UPDATE accounts SET blocked_at = NULL WHERE id = $1 AND blocked_at IS NOT NULL",
    )
    .bind(id)
    .execute(&mut *transaction)
    .await?;
    if unblocked.rows_affected() == 1 {
        let now = state.clock.now();
        events::record(&mut transaction, Event::Unblocked, Some(id), now).await?;
    }
    transaction.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn sign_out(
    _: AdminArea,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiError> {
    let mut transaction = state.pool.begin().await?;
    somebody_else(&mut transaction, id).await?;
    end_sessions(&mut transaction, id).await?;
    let now = state.clock.now();
    events::record(&mut transaction, Event::SignedOut, Some(id), now).await?;
    transaction.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn send_password_link(
    _: AdminArea,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiError> {
    to_the_end(async move {
        // Only looks who it is. The link is made in a transaction of its own.
        let mut transaction = state.pool.begin().await?;
        somebody_else(&mut transaction, id).await?;
        transaction.rollback().await?;
        links::send_password_link(&state, id, AskedBy::Administrator).await?;
        events::note(&state, Event::PasswordLinkSent, Some(id)).await;
        Ok(StatusCode::NO_CONTENT)
    })
    .await
}

/// Removes the account and everything in it, for good, and tells the owner.
async fn delete(
    _: AdminArea,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiError> {
    to_the_end(async move {
        let mut transaction = state.pool.begin().await?;
        somebody_else(&mut transaction, id).await?;
        let (email, language): (String, String) =
            sqlx::query_as("DELETE FROM accounts WHERE id = $1 RETURNING email, language")
                .bind(id)
                .fetch_one(&mut *transaction)
                .await?;
        let now = state.clock.now();
        events::record(&mut transaction, Event::Deleted, Some(id), now).await?;
        transaction.commit().await?;
        if let Some(language) = Language::from_db(&language) {
            let owner = Owner {
                account_id: None,
                email,
                language,
            };
            owner.tell(&state, Letter::AccountDeleted).await;
        }
        Ok(StatusCode::NO_CONTENT)
    })
    .await
}
