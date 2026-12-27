//! Signing in, the links that are sent by email, and one's own account.

use std::time::Duration;

use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, HeaderValue, StatusCode, header::SET_COOKIE},
    response::{IntoResponse, Response},
    routing::{get, patch, post, put},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;
use tokio::time::sleep;

use crate::{
    api::{ApiJson, is_unique_violation},
    auth::{
        CurrentSession, SESSION_TTL_DAYS, clear_session_cookies, hash_token, new_token,
        session_cookie, session_token,
    },
    db::create_account,
    domain::{Language, normalize_email, oslo_today},
    error::ApiError,
    events::{self, Event},
    letters::Letter,
    limits::{Client, MOST_SESSIONS},
    links::{self, AskedBy, Purpose},
    passwords,
    state::AppState,
};

/// When the answer depends on whether there is an account, it comes after this
/// time, so that neither the answer nor the wait says it. The email has usually
/// been sent by then. That matters, because the server may stand still after an answer.
const ANSWER_AFTER: Duration = Duration::from_secs(3);

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/session", get(session))
        .route("/api/auth/forgot-password", post(forgot_password))
        .route("/api/links/open", post(open_link))
        .route("/api/links/join", post(join))
        .route("/api/links/password", post(set_forgotten_password))
        .route("/api/links/email", post(confirm_email))
        .route("/api/settings/language", patch(update_language))
        .route("/api/account/password", put(change_password))
        .route("/api/account/email", post(ask_for_new_email))
        .route("/api/account/sign-out-others", post(sign_out_others))
        .route("/api/account/delete", post(delete_account))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionResponse {
    account_id: i64,
    /// `null` only for the records from before there were accounts, until they get an owner.
    email: Option<String>,
    admin: bool,
    language: Language,
}

impl From<CurrentSession> for SessionResponse {
    fn from(session: CurrentSession) -> Self {
        Self {
            account_id: session.account_id,
            email: session.email,
            admin: session.is_admin,
            language: session.language,
        }
    }
}

impl SessionResponse {
    fn with_cookie(self, cookie: HeaderValue) -> Response {
        ([(SET_COOKIE, cookie)], Json(self)).into_response()
    }
}

#[derive(FromRow)]
pub(crate) struct LoginAccount {
    id: i64,
    password_hash: Option<String>,
    is_admin: bool,
    language: String,
    blocked: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LoginRequest {
    email: String,
    password: String,
}

/// An address nobody has gets the same answer as a wrong password, after the same work.
async fn login(
    State(state): State<AppState>,
    client: Client,
    ApiJson(body): ApiJson<LoginRequest>,
) -> Result<Response, ApiError> {
    let email = normalize_email(&body.email).map_err(|_| ApiError::invalid_credentials())?;
    let account = account_with_password(&state, client, &email, body.password)
        .await?
        .ok_or_else(ApiError::invalid_credentials)?;
    if account.blocked {
        return Err(ApiError::account_blocked());
    }
    let cookie = start_session(&state, account.id, account.password_hash.as_deref()).await?;
    Ok(SessionResponse {
        account_id: account.id,
        email: Some(email),
        admin: account.is_admin,
        language: Language::from_db(&account.language).ok_or_else(ApiError::internal)?,
    }
    .with_cookie(cookie))
}

/// The account, if this is its password. Wrong guesses are counted and slowed down.
async fn account_with_password(
    state: &AppState,
    client: Client,
    email: &str,
    password: String,
) -> Result<Option<LoginAccount>, ApiError> {
    state
        .sign_in_limits
        .attempt(client, email)
        .map_err(ApiError::throttled)?;
    let account = compare_password(state, email, password).await;
    if !matches!(account, Ok(None)) {
        state.sign_in_limits.take_back(client, email);
    }
    account
}

async fn compare_password(
    state: &AppState,
    email: &str,
    password: String,
) -> Result<Option<LoginAccount>, ApiError> {
    let account = sqlx::query_as::<_, LoginAccount>(
        "SELECT id, password_hash, is_admin, language, blocked_at IS NOT NULL AS blocked
         FROM accounts WHERE email = $1",
    )
    .bind(email)
    .fetch_optional(&state.pool)
    .await?;
    let password_hash = account.as_ref().and_then(|a| a.password_hash.clone());
    let verified = state.passwords.check(password_hash, password).await?;
    Ok(account.filter(|_| verified))
}

/// Signs a browser in, and returns the cookie that proves it.
async fn start_session(
    state: &AppState,
    account_id: i64,
    password_hash: Option<&str>,
) -> Result<HeaderValue, ApiError> {
    let now = state.clock.now();
    let expires_at = now + chrono::Duration::days(SESSION_TTL_DAYS);
    let (token, token_hash) = new_token();
    let mut transaction = state.pool.begin().await?;
    // Checking the password took a moment. If it was changed or the account was
    // blocked meanwhile, everybody has just been signed out, and that has to last.
    let still_valid = sqlx::query(
        "UPDATE accounts SET last_seen_on = $3
         WHERE id = $1 AND password_hash = $2 AND blocked_at IS NULL",
    )
    .bind(account_id)
    .bind(password_hash)
    .bind(oslo_today(now))
    .execute(&mut *transaction)
    .await?;
    if still_valid.rows_affected() == 0 {
        return Err(ApiError::invalid_credentials());
    }
    sqlx::query("DELETE FROM sessions WHERE expires_at <= $1")
        .bind(now)
        .execute(&mut *transaction)
        .await?;
    links::forget_expired(&mut transaction, now).await?;
    events::forget_old(&mut transaction, now).await?;
    sqlx::query(
        "DELETE FROM sessions
         WHERE token_hash IN (
             SELECT token_hash FROM sessions WHERE account_id = $1
             ORDER BY expires_at DESC
             OFFSET $2
         )",
    )
    .bind(account_id)
    .bind(MOST_SESSIONS - 1)
    .execute(&mut *transaction)
    .await?;
    sqlx::query("INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, $3)")
        .bind(account_id)
        .bind(&token_hash)
        .bind(expires_at)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    Ok(session_cookie(&token, state.cookie_secure))
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Result<Response, ApiError> {
    if let Some(token) = session_token(&headers) {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(hash_token(&token))
            .execute(&state.pool)
            .await?;
    }
    Ok(signed_out(&state))
}

fn signed_out(state: &AppState) -> Response {
    let mut response = StatusCode::NO_CONTENT.into_response();
    clear_session_cookies(response.headers_mut(), state.cookie_secure);
    response
}

async fn session(session: CurrentSession) -> Json<SessionResponse> {
    Json(session.into())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LanguageRequest {
    language: Language,
}

async fn update_language(
    session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<LanguageRequest>,
) -> Result<Json<SessionResponse>, ApiError> {
    sqlx::query("UPDATE accounts SET language = $2 WHERE id = $1")
        .bind(session.account_id)
        .bind(body.language.as_str())
        .execute(&state.pool)
        .await?;
    Ok(Json(SessionResponse {
        language: body.language,
        ..session.into()
    }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EmailRequest {
    email: String,
}

/// Always the same answer after the same time, whether there is an account or
/// not. So it cannot say either when the email could not be sent.
async fn forgot_password(
    State(state): State<AppState>,
    client: Client,
    ApiJson(body): ApiJson<EmailRequest>,
) -> Result<StatusCode, ApiError> {
    let email = normalize_email(&body.email).map_err(ApiError::validation)?;
    state
        .password_requests
        .take(client)
        .map_err(ApiError::too_many_requests)?;
    if !state.mailer.is_connected() {
        return Err(ApiError::email_not_sent());
    }
    let account: Option<i64> = sqlx::query_scalar("SELECT id FROM accounts WHERE email = $1")
        .bind(email)
        .fetch_optional(&state.pool)
        .await?;
    // On its own, so that it goes on when the answer is due before it is done.
    // What goes wrong is in the log.
    tokio::spawn(async move {
        if let Some(account) = account {
            let sent = links::send_password_link(&state, account, AskedBy::Anybody).await;
            if sent.is_ok() {
                events::note(&state, Event::PasswordLinkAsked, Some(account)).await;
            }
        }
    });
    sleep(ANSWER_AFTER).await;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TokenRequest {
    token: String,
}

/// Shows what a link is for. Only pressing the button uses it up, because some
/// email programs open every link to look for something bad.
async fn open_link(
    State(state): State<AppState>,
    ApiJson(body): ApiJson<TokenRequest>,
) -> Result<Json<Value>, ApiError> {
    let link = links::find(&state, &body.token).await?;
    Ok(Json(json!({
        "purpose": link.purpose,
        "email": link.email,
        "language": link.language,
    })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JoinRequest {
    token: String,
    password: String,
    language: Language,
}

async fn join(
    State(state): State<AppState>,
    ApiJson(body): ApiJson<JoinRequest>,
) -> Result<Response, ApiError> {
    let (_, password_hash) =
        password_for_link(&state, &body.token, Purpose::Invite, body.password).await?;
    let mut transaction = state.pool.begin().await?;
    let link = links::redeem(
        &mut transaction,
        &body.token,
        Purpose::Invite,
        state.clock.now(),
    )
    .await?;
    let account_id = create_account(
        &mut transaction,
        &link.email,
        &password_hash,
        body.language,
        false,
    )
    .await
    .map_err(address_error)?;
    let now = state.clock.now();
    events::record(&mut transaction, Event::Joined, Some(account_id), now).await?;
    transaction.commit().await?;

    let cookie = start_session(&state, account_id, Some(&password_hash)).await?;
    Ok(SessionResponse {
        account_id,
        email: Some(link.email),
        admin: false,
        language: body.language,
    }
    .with_cookie(cookie))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ForgottenPasswordRequest {
    token: String,
    password: String,
}

/// Signs out every device. Whoever set the old password may still be on one.
async fn set_forgotten_password(
    State(state): State<AppState>,
    ApiJson(body): ApiJson<ForgottenPasswordRequest>,
) -> Result<StatusCode, ApiError> {
    let (account_id, password_hash) =
        password_for_link(&state, &body.token, Purpose::Password, body.password).await?;
    to_the_end(async move {
        let mut transaction = state.pool.begin().await?;
        links::lock_account(&mut transaction, account_id).await?;
        let link = links::redeem(
            &mut transaction,
            &body.token,
            Purpose::Password,
            state.clock.now(),
        )
        .await?;
        let account_id: i64 = sqlx::query_scalar(
            "UPDATE accounts SET password_hash = $3
             WHERE id = $1 AND email = $2 AND blocked_at IS NULL
             RETURNING id",
        )
        .bind(link.account_id)
        .bind(&link.email)
        .bind(&password_hash)
        .fetch_optional(&mut *transaction)
        .await?
        .ok_or_else(ApiError::link_not_valid)?;
        sqlx::query("DELETE FROM sessions WHERE account_id = $1")
            .bind(account_id)
            .execute(&mut *transaction)
            .await?;
        links::forget_all(&mut transaction, account_id).await?;
        let now = state.clock.now();
        events::record(
            &mut transaction,
            Event::PasswordReset,
            Some(account_id),
            now,
        )
        .await?;
        transaction.commit().await?;

        let owner = Owner {
            account_id: Some(account_id),
            email: link.email,
            language: link.language,
        };
        owner.tell(&state, Letter::PasswordChanged).await;
        Ok(StatusCode::NO_CONTENT)
    })
    .await
}

/// Checks the new password before the link is used up, so that a bad one can be
/// corrected. Without a valid link there is no slow work to do. Returns the
/// account of the link and the hash of the password.
async fn password_for_link(
    state: &AppState,
    token: &str,
    purpose: Purpose,
    password: String,
) -> Result<(Option<i64>, String), ApiError> {
    let link = links::find(state, token).await?;
    if link.purpose != purpose {
        return Err(ApiError::link_not_valid());
    }
    passwords::validate(&password, &link.email)?;
    Ok((link.account_id, state.passwords.hash(password).await?))
}

/// The link proves that the address works, and the session that it is the owner
/// of the account who wants it. A stranger can get such a link by a typing error.
async fn confirm_email(
    session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<TokenRequest>,
) -> Result<Json<SessionResponse>, ApiError> {
    to_the_end(async move {
        let mut transaction = state.pool.begin().await?;
        links::lock_account(&mut transaction, Some(session.account_id)).await?;
        let link = links::redeem(
            &mut transaction,
            &body.token,
            Purpose::Email,
            state.clock.now(),
        )
        .await?;
        if link.account_id != Some(session.account_id) {
            return Err(ApiError::link_not_valid());
        }
        // Before the address is taken, in the same order as somebody who joins with it.
        links::forget_invitation(&mut transaction, &link.email).await?;
        sqlx::query("UPDATE accounts SET email = $2 WHERE id = $1")
            .bind(session.account_id)
            .bind(&link.email)
            .execute(&mut *transaction)
            .await
            .map_err(address_error)?;
        links::forget_all(&mut transaction, session.account_id).await?;
        let now = state.clock.now();
        events::record(
            &mut transaction,
            Event::AddressChanged,
            Some(session.account_id),
            now,
        )
        .await?;
        transaction.commit().await?;

        if let Ok(owner) = Owner::of(&session) {
            owner.tell(&state, Letter::AddressChanged).await;
        }
        Ok(Json(SessionResponse {
            email: Some(link.email),
            ..session.into()
        }))
    })
    .await
}

fn address_error(error: sqlx::Error) -> ApiError {
    if is_unique_violation(&error) {
        ApiError::account_exists()
    } else {
        error.into()
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ChangePasswordRequest {
    password: String,
    new_password: String,
}

/// Signs out the other devices, and leaves this one.
async fn change_password(
    session: CurrentSession,
    State(state): State<AppState>,
    client: Client,
    ApiJson(body): ApiJson<ChangePasswordRequest>,
) -> Result<StatusCode, ApiError> {
    let owner = Owner::of(&session)?;
    let account = confirm(&state, client, &owner, body.password).await?;
    passwords::validate(&body.new_password, &owner.email)?;
    let password_hash = state.passwords.hash(body.new_password).await?;

    to_the_end(async move {
        let mut transaction = state.pool.begin().await?;
        let changed = sqlx::query(
            "UPDATE accounts SET password_hash = $3
             WHERE id = $1 AND password_hash = $2 AND blocked_at IS NULL",
        )
        .bind(session.account_id)
        .bind(&account.password_hash)
        .bind(&password_hash)
        .execute(&mut *transaction)
        .await?;
        if changed.rows_affected() == 0 {
            return Err(ApiError::unauthorized());
        }
        sqlx::query("DELETE FROM sessions WHERE account_id = $1 AND token_hash <> $2")
            .bind(session.account_id)
            .bind(&session.token_hash)
            .execute(&mut *transaction)
            .await?;
        links::forget_all(&mut transaction, session.account_id).await?;
        let now = state.clock.now();
        events::record(
            &mut transaction,
            Event::PasswordChanged,
            Some(session.account_id),
            now,
        )
        .await?;
        transaction.commit().await?;

        owner.tell(&state, Letter::PasswordChanged).await;
        Ok(StatusCode::NO_CONTENT)
    })
    .await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewEmailRequest {
    email: String,
    password: String,
}

/// Sends a link to the new address. Nothing changes until it is used. An address
/// that somebody else has gets no link, and the answer does not say so. Only while
/// the email service has trouble is there a difference: somebody who is signed in
/// should learn that no email is coming.
async fn ask_for_new_email(
    session: CurrentSession,
    State(state): State<AppState>,
    client: Client,
    ApiJson(body): ApiJson<NewEmailRequest>,
) -> Result<StatusCode, ApiError> {
    let owner = Owner::of(&session)?;
    let email = normalize_email(&body.email).map_err(ApiError::validation)?;
    if email == owner.email {
        return Err(ApiError::validation("That is your address already."));
    }
    confirm(&state, client, &owner, body.password).await?;
    if !state.mailer.is_connected() {
        return Err(ApiError::email_not_sent());
    }
    let (sent, ()) = tokio::join!(
        links::send_address_link(&state, session.account_id, &email),
        sleep(ANSWER_AFTER),
    );
    sent?;
    Ok(StatusCode::NO_CONTENT)
}

async fn sign_out_others(
    session: CurrentSession,
    State(state): State<AppState>,
) -> Result<Json<Value>, ApiError> {
    let ended = sqlx::query(
        "DELETE FROM sessions WHERE account_id = $1 AND token_hash <> $2 AND expires_at > $3",
    )
    .bind(session.account_id)
    .bind(&session.token_hash)
    .bind(state.clock.now())
    .execute(&state.pool)
    .await?;
    if ended.rows_affected() > 0 {
        events::note(&state, Event::OthersSignedOut, Some(session.account_id)).await;
    }
    Ok(Json(json!({"signedOut": ended.rows_affected()})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PasswordRequest {
    password: String,
}

/// Removes the account and everything in it, for good.
async fn delete_account(
    session: CurrentSession,
    State(state): State<AppState>,
    client: Client,
    ApiJson(body): ApiJson<PasswordRequest>,
) -> Result<Response, ApiError> {
    if session.is_admin {
        return Err(ApiError::admin_stays());
    }
    let mut owner = Owner::of(&session)?;
    let account = confirm(&state, client, &owner, body.password).await?;
    to_the_end(async move {
        let mut transaction = state.pool.begin().await?;
        let deleted = sqlx::query(
            "DELETE FROM accounts WHERE id = $1 AND password_hash = $2 AND NOT is_admin",
        )
        .bind(session.account_id)
        .bind(&account.password_hash)
        .execute(&mut *transaction)
        .await?;
        if deleted.rows_affected() == 0 {
            return Err(ApiError::unauthorized());
        }
        let now = state.clock.now();
        events::record(
            &mut transaction,
            Event::DeletedByOwner,
            owner.account_id,
            now,
        )
        .await?;
        transaction.commit().await?;
        owner.account_id = None;
        owner.tell(&state, Letter::AccountDeleted).await;
        Ok(signed_out(&state))
    })
    .await
}

/// Asks for the password again before something important. Somebody else may
/// have picked up a device that is signed in.
pub(crate) async fn confirm(
    state: &AppState,
    client: Client,
    owner: &Owner,
    password: String,
) -> Result<LoginAccount, ApiError> {
    account_with_password(state, client, &owner.email, password)
        .await?
        .filter(|account| Some(account.id) == owner.account_id)
        .ok_or_else(ApiError::wrong_password)
}

/// Goes on when whoever asked has left. Otherwise somebody could change an account
/// and leave at the right moment, and the owner would never hear of it.
pub(crate) async fn to_the_end<T: Send + 'static>(
    work: impl Future<Output = Result<T, ApiError>> + Send + 'static,
) -> Result<T, ApiError> {
    tokio::spawn(work).await.unwrap_or_else(|error| {
        tracing::error!(%error, "a change of an account stopped");
        Err(ApiError::internal())
    })
}

/// Who gets a letter about an account.
pub(crate) struct Owner {
    /// None when the account is gone.
    pub account_id: Option<i64>,
    pub email: String,
    pub language: Language,
}

impl Owner {
    pub fn of(session: &CurrentSession) -> Result<Self, ApiError> {
        Ok(Self {
            account_id: Some(session.account_id),
            email: session.email.clone().ok_or_else(ApiError::internal)?,
            language: session.language,
        })
    }

    /// Waits until the letter is on its way, because the server may stand still
    /// after an answer.
    pub async fn tell(&self, state: &AppState, letter: Letter<'_>) {
        links::send_notice(state, self.account_id, &self.email, self.language, letter).await;
    }
}
