use crate::{domain::Language, error::ApiError, state::AppState};
use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng as PasswordOsRng},
};
use axum::{
    extract::FromRequestParts,
    http::{HeaderMap, HeaderValue, header},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Duration, Utc};
use rand::RngCore;
use sha2::{Digest, Sha256};

pub const SESSION_COOKIE: &str = "skill_trail_session";
pub const SESSION_TTL_DAYS: i64 = 30;
/// A session in use is renewed at most this often, so most requests only read.
const SESSION_RENEWAL_DAYS: i64 = 1;

pub fn hash_password(password: &str) -> Result<String, argon2::password_hash::Error> {
    let salt = SaltString::generate(&mut PasswordOsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
}

pub fn verify_password(password_hash: &str, password: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(password_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

pub fn new_session_token() -> (String, Vec<u8>) {
    let mut bytes = [0_u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    let token = URL_SAFE_NO_PAD.encode(bytes);
    let token_hash = hash_session_token(&token);
    (token, token_hash)
}

pub fn hash_session_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

pub fn session_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .find_map(|part| {
            let (name, value) = part.trim().split_once('=')?;
            (name == SESSION_COOKIE).then(|| value.trim().to_string())
        })
}

pub fn session_cookie(token: &str, secure: bool) -> HeaderValue {
    let max_age_seconds = SESSION_TTL_DAYS * 24 * 60 * 60;
    let mut cookie = format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age_seconds}"
    );
    if secure {
        cookie.push_str("; Secure");
    }
    HeaderValue::from_str(&cookie).expect("a generated session token is a valid cookie value")
}

pub fn clear_session_cookie(secure: bool) -> HeaderValue {
    let mut cookie = format!("{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
    if secure {
        cookie.push_str("; Secure");
    }
    HeaderValue::from_str(&cookie).expect("the session cookie is a valid header value")
}

#[derive(sqlx::FromRow)]
struct SessionRow {
    language: String,
    expires_at: DateTime<Utc>,
}

#[derive(Clone, Debug)]
pub struct CurrentSession {
    pub language: Language,
    expires_at: DateTime<Utc>,
}

impl CurrentSession {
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
        // password and the end of the 30 days must stay final.
        let renewed = sqlx::query(
            "UPDATE sessions SET expires_at = $1 WHERE token_hash = $2 AND expires_at > $3",
        )
        .bind(expires_at)
        .bind(hash_session_token(&token))
        .bind(now)
        .execute(&state.pool)
        .await
        .map_err(ApiError::database)?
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
        let row = sqlx::query_as::<_, SessionRow>(
            "SELECT a.language, s.expires_at
             FROM sessions s
             JOIN app_access a ON a.id = 1
             WHERE s.token_hash = $1 AND s.expires_at > $2",
        )
        .bind(hash_session_token(&token))
        .bind(state.clock.now())
        .fetch_optional(&state.pool)
        .await
        .map_err(ApiError::database)?
        .ok_or_else(ApiError::unauthorized)?;

        let language = Language::from_db(&row.language).ok_or_else(ApiError::internal)?;
        Ok(Self {
            language,
            expires_at: row.expires_at,
        })
    }
}
