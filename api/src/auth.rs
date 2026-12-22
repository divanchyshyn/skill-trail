use crate::{
    domain::{Language, Role},
    error::ApiError,
    state::AppState,
};
use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng as PasswordOsRng},
};
use axum::{
    extract::FromRequestParts,
    http::{HeaderMap, HeaderValue, header},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::RngCore;
use sha2::{Digest, Sha256};

pub const SESSION_COOKIE: &str = "skill_trail_session";
pub const SESSION_TTL_DAYS: i64 = 30;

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

pub fn session_cookie(token: &str, secure: bool, max_age_seconds: i64) -> HeaderValue {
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
struct SessionAccount {
    role: String,
    display_name: String,
    language: Option<String>,
}

#[derive(Clone, Debug)]
pub struct CurrentAccount {
    pub role: Role,
    pub display_name: String,
    pub language: Option<Language>,
}

impl CurrentAccount {
    pub fn require_adult(&self) -> Result<(), ApiError> {
        if self.role == Role::Adult {
            Ok(())
        } else {
            Err(ApiError::forbidden_role())
        }
    }
}

/// An adult-only extractor that rejects a child before any request body is parsed.
#[derive(Clone, Debug)]
pub struct AdultAccount(pub CurrentAccount);

impl FromRequestParts<AppState> for AdultAccount {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let account = CurrentAccount::from_request_parts(parts, state).await?;
        account.require_adult()?;
        Ok(Self(account))
    }
}

impl FromRequestParts<AppState> for CurrentAccount {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = session_token(&parts.headers).ok_or_else(ApiError::unauthorized)?;
        let row = sqlx::query_as::<_, SessionAccount>(
            "SELECT a.role, a.display_name, a.language
             FROM sessions s
             JOIN accounts a ON a.role = s.account_role
             WHERE s.token_hash = $1 AND s.expires_at > $2",
        )
        .bind(hash_session_token(&token))
        .bind(state.clock.now())
        .fetch_optional(&state.pool)
        .await
        .map_err(ApiError::database)?
        .ok_or_else(ApiError::unauthorized)?;

        let role = Role::from_db(&row.role).ok_or_else(ApiError::internal)?;
        let language = match row.language.as_deref() {
            Some(value) => Some(Language::from_db(value).ok_or_else(ApiError::internal)?),
            None => None,
        };
        Ok(Self {
            role,
            display_name: row.display_name,
            language,
        })
    }
}
