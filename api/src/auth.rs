use crate::{
    domain::{Language, oslo_today},
    error::ApiError,
    state::AppState,
};
use axum::{
    extract::FromRequestParts,
    http::{HeaderMap, HeaderValue, header},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Duration, Utc};
use rand::RngCore;
use sha2::{Digest, Sha256};

const SESSION_COOKIE: &str = "skill_trail_session";
/// A browser takes a cookie with this name only from this very host, over HTTPS.
/// No other site under the same domain can put one in its place.
const SECURE_SESSION_COOKIE: &str = "__Host-skill_trail_session";
pub const SESSION_TTL_DAYS: i64 = 30;
/// A session in use is renewed at most this often, so most requests only read.
const SESSION_RENEWAL_DAYS: i64 = 1;

/// A secret nobody can guess, and the hash of it to store.
pub fn new_token() -> (String, Vec<u8>) {
    let mut bytes = [0_u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    let token = URL_SAFE_NO_PAD.encode(bytes);
    let token_hash = hash_token(&token);
    (token, token_hash)
}

pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// The secure cookie goes first. The other name is used without HTTPS, and by
/// devices that signed in before there was a secure one, until they are renewed.
pub fn session_token(headers: &HeaderMap) -> Option<String> {
    let cookie = |wanted: &str| {
        headers
            .get_all(header::COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .flat_map(|value| value.split(';'))
            .find_map(|part| {
                let (name, value) = part.trim().split_once('=')?;
                (name == wanted).then(|| value.trim().to_string())
            })
    };
    cookie(SECURE_SESSION_COOKIE).or_else(|| cookie(SESSION_COOKIE))
}

fn cookie(name: &str, value: &str, max_age_seconds: i64, secure: bool) -> HeaderValue {
    let secure = if secure { "; Secure" } else { "" };
    HeaderValue::from_str(&format!(
        "{name}={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age_seconds}{secure}"
    ))
    .expect("a session token is a valid cookie value")
}

pub fn session_cookie(token: &str, secure: bool) -> HeaderValue {
    let name = if secure {
        SECURE_SESSION_COOKIE
    } else {
        SESSION_COOKIE
    };
    cookie(name, token, SESSION_TTL_DAYS * 24 * 60 * 60, secure)
}

/// Takes the session away from the browser, under both names.
pub fn clear_session_cookies(headers: &mut HeaderMap, secure: bool) {
    headers.append(header::SET_COOKIE, cookie(SESSION_COOKIE, "", 0, secure));
    if secure {
        let clear = cookie(SECURE_SESSION_COOKIE, "", 0, secure);
        headers.append(header::SET_COOKIE, clear);
    }
}

#[derive(sqlx::FromRow)]
struct SessionRow {
    account_id: i64,
    email: Option<String>,
    is_admin: bool,
    language: String,
    admin_until: Option<DateTime<Utc>>,
    expires_at: DateTime<Utc>,
}

/// Who is asking. Every query about records has to be limited to `account_id`.
#[derive(Clone)]
pub struct CurrentSession {
    pub account_id: i64,
    pub email: Option<String>,
    pub is_admin: bool,
    pub language: Language,
    pub token_hash: Vec<u8>,
    /// When the admin area closes again, if it was opened in this session.
    pub admin_until: Option<DateTime<Utc>>,
    expires_at: DateTime<Utc>,
}

impl CurrentSession {
    pub async fn find(state: &AppState, token: &str) -> Result<Self, ApiError> {
        let token_hash = hash_token(token);
        let row = sqlx::query_as::<_, SessionRow>(
            "SELECT a.id AS account_id, a.email, a.is_admin, a.language,
                    s.admin_until, s.expires_at
             FROM sessions s
             JOIN accounts a ON a.id = s.account_id
             WHERE s.token_hash = $1 AND s.expires_at > $2 AND a.blocked_at IS NULL",
        )
        .bind(&token_hash)
        .bind(state.clock.now())
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(ApiError::unauthorized)?;

        let language = Language::from_db(&row.language).ok_or_else(ApiError::internal)?;
        Ok(Self {
            account_id: row.account_id,
            email: row.email,
            is_admin: row.is_admin,
            language,
            token_hash,
            admin_until: row.admin_until,
            expires_at: row.expires_at,
        })
    }

    /// Lets a session that is in use last another 30 days from now, and returns
    /// the cookie that says so to the browser. `None` means it was renewed less
    /// than a day ago, or that it ended while this request was on its way.
    pub async fn renew(
        &self,
        state: &AppState,
        headers: &HeaderMap,
    ) -> Result<Option<HeaderValue>, ApiError> {
        let now = state.clock.now();
        let expires_at = now + Duration::days(SESSION_TTL_DAYS);
        if self.expires_at > expires_at - Duration::days(SESSION_RENEWAL_DAYS) {
            return Ok(None);
        }
        let Some(token) = session_token(headers) else {
            return Ok(None);
        };
        // Only a session that still exists and is still valid: signing out, a new
        // password and the end of the 30 days must stay final. The account is locked
        // first, as everywhere else.
        let renewed = sqlx::query(
            "WITH owner AS (
                 SELECT id FROM accounts WHERE id = $5 FOR UPDATE
             ), renewed AS (
                 UPDATE sessions s SET expires_at = $1
                 FROM owner
                 WHERE s.token_hash = $2 AND s.expires_at > $3 AND s.account_id = owner.id
                 RETURNING s.account_id
             )
             UPDATE accounts a SET last_seen_on = $4
             FROM renewed
             WHERE a.id = renewed.account_id",
        )
        .bind(expires_at)
        .bind(hash_token(&token))
        .bind(now)
        .bind(oslo_today(now))
        .bind(self.account_id)
        .execute(&state.pool)
        .await?
        .rows_affected();
        Ok((renewed == 1).then(|| session_cookie(&token, state.cookie_secure)))
    }
}

impl FromRequestParts<AppState> for CurrentSession {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = session_token(&parts.headers).ok_or_else(ApiError::unauthorized)?;
        Self::find(state, &token).await
    }
}
