use axum::{
    Json,
    http::{HeaderValue, StatusCode, header::RETRY_AFTER},
    response::{IntoResponse, Response},
};
use serde_json::json;

use crate::passwords::BadPassword;

#[derive(Debug)]
pub struct ApiError {
    status: StatusCode,
    code: &'static str,
    message: String,
    retry_after: Option<u64>,
}

impl ApiError {
    fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
            retry_after: None,
        }
    }

    pub fn unauthorized() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "Sign in to continue.",
        )
    }

    pub fn invalid_credentials() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
            "The email address and the password do not match.",
        )
    }

    /// Said only to somebody who knows the password.
    pub fn account_blocked() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "account_blocked",
            "This account is blocked.",
        )
    }

    /// For somebody who is signed in, so it must not look like the end of the session.
    pub fn wrong_password() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "wrong_password",
            "That is not your password.",
        )
    }

    pub fn wrong_code() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "wrong_code",
            "That code is not right, or it has been used.",
        )
    }

    pub fn admin_only() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "admin_only",
            "Only the administrator can do that.",
        )
    }

    pub fn admin_closed() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "admin_closed",
            "Open the admin area with your password and a code first.",
        )
    }

    pub fn authenticator_exists() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "authenticator_exists",
            "There is an authenticator app already.",
        )
    }

    pub fn link_not_valid() -> Self {
        Self::new(
            StatusCode::GONE,
            "link_not_valid",
            "That link has been used or is too old.",
        )
    }

    pub fn account_not_found() -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            "account_not_found",
            "That account was not found.",
        )
    }

    pub fn account_exists() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "account_exists",
            "There is an account with that email address already.",
        )
    }

    pub fn accounts_full() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "accounts_full",
            "There is no room for more accounts.",
        )
    }

    pub fn admin_stays() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "admin_stays",
            "The administrator's account cannot be changed like that.",
        )
    }

    pub fn too_many_emails() -> Self {
        Self::new(
            StatusCode::TOO_MANY_REQUESTS,
            "too_many_emails",
            "Too many emails have been sent. Please try again tomorrow.",
        )
    }

    pub fn email_not_sent() -> Self {
        Self::new(
            StatusCode::BAD_GATEWAY,
            "email_not_sent",
            "The email could not be sent. Please try again later.",
        )
    }

    pub fn forbidden_origin() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "forbidden_origin",
            "The request did not come from this application.",
        )
    }

    pub fn validation(message: impl Into<String>) -> Self {
        Self::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_error",
            message,
        )
    }

    pub fn book_not_found() -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            "book_not_found",
            "That book was not found.",
        )
    }

    pub fn reading_not_found() -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            "reading_not_found",
            "That reading was not found.",
        )
    }

    pub fn book_exists() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "book_exists",
            "A book with that title already exists.",
        )
    }

    pub fn cover_not_found() -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            "cover_not_found",
            "That book has no cover.",
        )
    }

    pub fn library_unavailable() -> Self {
        Self::new(
            StatusCode::BAD_GATEWAY,
            "library_unavailable",
            "The library did not answer. Please try again later.",
        )
    }

    pub fn part_not_offered() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "part_not_offered",
            "That part cannot be chosen now.",
        )
    }

    pub fn not_found() -> Self {
        Self::new(StatusCode::NOT_FOUND, "not_found", "Not found.")
    }

    pub fn throttled(retry_after_seconds: u64) -> Self {
        Self::new(
            StatusCode::TOO_MANY_REQUESTS,
            "too_many_attempts",
            "Too many sign-in attempts. Wait a moment and try again.",
        )
        .retry_after(retry_after_seconds)
    }

    pub fn too_many_codes(retry_after_seconds: u64) -> Self {
        Self::new(
            StatusCode::TOO_MANY_REQUESTS,
            "too_many_codes",
            "Too many wrong codes. Please try again tomorrow.",
        )
        .retry_after(retry_after_seconds)
    }

    pub fn too_many_requests(retry_after_seconds: u64) -> Self {
        Self::new(
            StatusCode::TOO_MANY_REQUESTS,
            "too_many_requests",
            "Too many requests. Wait a moment and try again.",
        )
        .retry_after(retry_after_seconds)
    }

    pub fn closed_for_today() -> Self {
        Self::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "closed_for_today",
            "This site has been loaded too often today. Please come back tomorrow.",
        )
    }

    pub fn account_full() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "account_full",
            "There is no room for more in this account.",
        )
    }

    fn retry_after(self, seconds: u64) -> Self {
        Self {
            retry_after: Some(seconds.max(1)),
            ..self
        }
    }

    pub fn internal() -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "internal_error",
            "Something went wrong. Please try again.",
        )
    }
}

impl From<BadPassword> for ApiError {
    fn from(problem: BadPassword) -> Self {
        let code = match problem {
            BadPassword::Length => "password_length",
            BadPassword::WellKnown => "password_well_known",
        };
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, code, problem.to_string())
    }
}

/// A database failure is written to the log. The answer says only that something went wrong.
impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        tracing::error!(%error, "database operation failed");
        Self::internal()
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let mut response = (
            self.status,
            Json(json!({
                "error": {
                    "code": self.code,
                    "message": self.message,
                }
            })),
        )
            .into_response();
        if let Some(seconds) = self.retry_after {
            response.headers_mut().insert(
                RETRY_AFTER,
                HeaderValue::from_str(&seconds.to_string())
                    .expect("integer seconds are a valid header"),
            );
        }
        response
    }
}
