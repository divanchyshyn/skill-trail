use std::path::PathBuf;

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRequest, Path, Request, State},
    http::{
        HeaderMap, HeaderValue, Method, StatusCode,
        header::{
            CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_SECURITY_POLICY, CONTENT_TYPE, ORIGIN,
            SET_COOKIE,
        },
    },
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{any, get, patch, post},
};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::json;
use sqlx::FromRow;
use tower_http::services::{ServeDir, ServeFile};

use crate::{
    auth::{
        AdultAccount, CurrentAccount, SESSION_TTL_DAYS, clear_session_cookie, hash_session_token,
        new_session_token, session_cookie, session_token, verify_password,
    },
    domain::{
        Language, ProgressResponse, ReadingProgress, ReadingRow, Role, build_progress,
        normalize_display_name, oslo_today,
    },
    error::ApiError,
    export::{build_archive, load_export_snapshot},
    state::AppState,
};

#[derive(Clone)]
pub struct ApiJson<T>(pub T);

impl<S, T> FromRequest<S> for ApiJson<T>
where
    S: Send + Sync,
    T: DeserializeOwned,
{
    type Rejection = ApiError;

    async fn from_request(request: Request, state: &S) -> Result<Self, Self::Rejection> {
        match Json::<T>::from_request(request, state).await {
            Ok(Json(value)) => Ok(Self(value)),
            Err(_) => Err(ApiError::validation("The request body is not valid.")),
        }
    }
}

pub fn app(state: AppState, static_dir: Option<PathBuf>) -> Router {
    let router = Router::new()
        .route("/api/health", get(health))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/me", get(me))
        .route("/api/me/language", patch(update_language))
        .route(
            "/api/child-profile",
            get(get_child_profile).patch(update_child_profile),
        )
        .route("/api/books", get(list_books).post(create_book))
        .route("/api/books/{id}", patch(update_book))
        .route("/api/readings", post(create_reading))
        .route(
            "/api/readings/{id}",
            patch(update_reading).delete(delete_reading),
        )
        .route("/api/progress", get(get_progress))
        .route("/api/export", get(export_data))
        .route("/api", any(api_not_found))
        .route("/api/", any(api_not_found))
        .route("/api/{*rest}", any(api_not_found))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .with_state(state.clone());
    let router = match static_dir {
        Some(dir) => router
            .nest_service("/assets", ServeDir::new(dir.join("assets")))
            .fallback_service(ServeFile::new(dir.join("index.html"))),
        None => router,
    };
    router.layer(middleware::from_fn_with_state(state, request_guard))
}

async fn request_guard(State(state): State<AppState>, request: Request, next: Next) -> Response {
    if is_unsafe_method(request.method()) {
        let origin = request
            .headers()
            .get(ORIGIN)
            .and_then(|value| value.to_str().ok());
        if origin != Some(state.public_origin()) {
            return ApiError::forbidden_origin().into_response();
        }
    }

    let is_api = is_api_path(request.uri().path());
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(
        CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(
            "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'",
        ),
    );
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("x-frame-options", HeaderValue::from_static("DENY"));
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "permissions-policy",
        HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=()"),
    );
    if is_api {
        headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    }
    response
}

fn is_unsafe_method(method: &Method) -> bool {
    matches!(
        *method,
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    )
}

fn is_api_path(path: &str) -> bool {
    path == "/api" || path.starts_with("/api/")
}

fn database_error(error: sqlx::Error) -> ApiError {
    ApiError::database(error)
}

fn is_unique_violation(error: &sqlx::Error) -> bool {
    matches!(
        error,
        sqlx::Error::Database(database) if database.code().as_deref() == Some("23505")
    )
}

fn is_foreign_key_violation(error: &sqlx::Error) -> bool {
    matches!(
        error,
        sqlx::Error::Database(database) if database.code().as_deref() == Some("23503")
    )
}

async fn health(State(state): State<AppState>) -> Response {
    match sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.pool)
        .await
    {
        Ok(_) => (StatusCode::OK, Json(json!({"ok": true, "db": "up"}))).into_response(),
        Err(error) => {
            tracing::warn!(%error, "database health check failed");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({"ok": false, "db": "down"})),
            )
                .into_response()
        }
    }
}

async fn api_not_found() -> impl IntoResponse {
    ApiError::not_found()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LoginRequest {
    role: Role,
    password: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AccountResponse {
    role: Role,
    display_name: String,
    language: Option<Language>,
}

impl AccountResponse {
    fn from_account(account: &CurrentAccount) -> Self {
        Self {
            role: account.role,
            display_name: account.display_name.clone(),
            language: account.language,
        }
    }
}

#[derive(FromRow)]
struct LoginAccount {
    display_name: String,
    password_hash: String,
    language: Option<String>,
}

async fn login(
    State(state): State<AppState>,
    ApiJson(body): ApiJson<LoginRequest>,
) -> Result<Response, ApiError> {
    let mut throttle = state.login_throttle.attempt(body.role).await;
    if let Some(retry_after) = throttle.retry_after() {
        return Err(ApiError::throttled(retry_after));
    }

    let account = sqlx::query_as::<_, LoginAccount>(
        "SELECT display_name, password_hash, language FROM accounts WHERE role = $1",
    )
    .bind(body.role.as_str())
    .fetch_optional(&state.pool)
    .await
    .map_err(database_error)?;

    let Some(account) = account else {
        throttle.record_failure();
        return Err(ApiError::invalid_credentials());
    };

    let password_hash = account.password_hash.clone();
    let password = body.password.clone();
    let verified = tokio::task::spawn_blocking(move || verify_password(&password_hash, &password))
        .await
        .unwrap_or(false);

    if !verified {
        throttle.record_failure();
        return Err(ApiError::invalid_credentials());
    }
    throttle.record_success();
    drop(throttle);

    let now = state.clock.now();
    let expires_at = now + chrono::Duration::days(SESSION_TTL_DAYS);
    let (token, token_hash) = new_session_token();
    let mut transaction = state.pool.begin().await.map_err(database_error)?;
    sqlx::query("DELETE FROM sessions WHERE expires_at <= $1")
        .bind(now)
        .execute(&mut *transaction)
        .await
        .map_err(database_error)?;
    sqlx::query("INSERT INTO sessions (token_hash, account_role, expires_at) VALUES ($1, $2, $3)")
        .bind(&token_hash)
        .bind(body.role.as_str())
        .bind(expires_at)
        .execute(&mut *transaction)
        .await
        .map_err(database_error)?;
    transaction.commit().await.map_err(database_error)?;

    let language = match account.language.as_deref() {
        Some(value) => Some(Language::from_db(value).ok_or_else(ApiError::internal)?),
        None => None,
    };
    let mut response = Json(AccountResponse {
        role: body.role,
        display_name: account.display_name,
        language,
    })
    .into_response();
    response.headers_mut().insert(
        SET_COOKIE,
        session_cookie(&token, state.cookie_secure, SESSION_TTL_DAYS * 24 * 60 * 60),
    );
    Ok(response)
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Result<Response, ApiError> {
    if let Some(token) = session_token(&headers) {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(hash_session_token(&token))
            .execute(&state.pool)
            .await
            .map_err(database_error)?;
    }
    let mut response = StatusCode::NO_CONTENT.into_response();
    response
        .headers_mut()
        .insert(SET_COOKIE, clear_session_cookie(state.cookie_secure));
    Ok(response)
}

async fn me(account: CurrentAccount) -> Json<AccountResponse> {
    Json(AccountResponse::from_account(&account))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LanguageRequest {
    language: Language,
}

async fn update_language(
    account: CurrentAccount,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<LanguageRequest>,
) -> Result<Json<AccountResponse>, ApiError> {
    if account.role != Role::Child {
        return Err(ApiError::forbidden_role());
    }
    sqlx::query("UPDATE accounts SET language = $1 WHERE role = 'child'")
        .bind(body.language.as_str())
        .execute(&state.pool)
        .await
        .map_err(database_error)?;
    Ok(Json(AccountResponse {
        role: Role::Child,
        display_name: account.display_name,
        language: Some(body.language),
    }))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ChildProfileResponse {
    display_name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct UpdateChildProfileRequest {
    display_name: String,
}

async fn get_child_profile(
    _account: AdultAccount,
    State(state): State<AppState>,
) -> Result<Json<ChildProfileResponse>, ApiError> {
    let display_name =
        sqlx::query_scalar::<_, String>("SELECT display_name FROM accounts WHERE role = 'child'")
            .fetch_optional(&state.pool)
            .await
            .map_err(database_error)?
            .ok_or_else(ApiError::not_found)?;
    Ok(Json(ChildProfileResponse { display_name }))
}

async fn update_child_profile(
    _account: AdultAccount,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<UpdateChildProfileRequest>,
) -> Result<Json<ChildProfileResponse>, ApiError> {
    let display_name = normalize_display_name(&body.display_name).ok_or_else(|| {
        ApiError::validation("The child's display name must contain 1 to 60 characters.")
    })?;
    let display_name = sqlx::query_scalar::<_, String>(
        "UPDATE accounts
         SET display_name = $1
         WHERE role = 'child'
         RETURNING display_name",
    )
    .bind(display_name)
    .fetch_optional(&state.pool)
    .await
    .map_err(database_error)?
    .ok_or_else(ApiError::not_found)?;
    Ok(Json(ChildProfileResponse { display_name }))
}

#[derive(FromRow, Serialize)]
struct Book {
    id: i64,
    title: String,
}

async fn list_books(
    _account: CurrentAccount,
    State(state): State<AppState>,
) -> Result<Json<Vec<Book>>, ApiError> {
    let books = sqlx::query_as::<_, Book>("SELECT id, title FROM books ORDER BY id")
        .fetch_all(&state.pool)
        .await
        .map_err(database_error)?;
    Ok(Json(books))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CreateBookRequest {
    title: String,
}

fn normalize_title(input: &str) -> Result<String, ApiError> {
    let title = input.trim();
    let length = title.chars().count();
    if length == 0 || length > 200 || title.chars().any(char::is_control) {
        return Err(ApiError::validation(
            "Book titles must contain 1 to 200 characters and no control characters.",
        ));
    }
    Ok(title.to_string())
}

async fn create_book(
    _account: AdultAccount,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<(StatusCode, Json<Book>), ApiError> {
    let title = normalize_title(&body.title)?;
    let result =
        sqlx::query_as::<_, Book>("INSERT INTO books (title) VALUES ($1) RETURNING id, title")
            .bind(title)
            .fetch_one(&state.pool)
            .await;
    match result {
        Ok(book) => Ok((StatusCode::CREATED, Json(book))),
        Err(error) if is_unique_violation(&error) => Err(ApiError::book_exists()),
        Err(error) => Err(database_error(error)),
    }
}

async fn update_book(
    _account: AdultAccount,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<Json<Book>, ApiError> {
    let title = normalize_title(&body.title)?;
    let result =
        sqlx::query_as::<_, Book>("UPDATE books SET title = $2 WHERE id = $1 RETURNING id, title")
            .bind(id)
            .bind(title)
            .fetch_optional(&state.pool)
            .await;
    match result {
        Ok(Some(book)) => Ok(Json(book)),
        Ok(None) => Err(ApiError::book_not_found()),
        Err(error) if is_unique_violation(&error) => Err(ApiError::book_exists()),
        Err(error) => Err(database_error(error)),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReadingRequest {
    book_id: i64,
    activity_date: NaiveDate,
    pages: i32,
    active_seconds: i32,
}

fn validate_reading(body: &ReadingRequest, today: NaiveDate) -> Result<(), ApiError> {
    if body.pages <= 0 {
        return Err(ApiError::validation(
            "Pages must be a positive whole number.",
        ));
    }
    if body.active_seconds <= 0 {
        return Err(ApiError::validation(
            "Active reading time must be at least one second.",
        ));
    }
    if body.activity_date > today {
        return Err(ApiError::validation(
            "The reading date cannot be in the future.",
        ));
    }
    Ok(())
}

async fn create_reading(
    _account: AdultAccount,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<ReadingRequest>,
) -> Result<(StatusCode, Json<ReadingProgress>), ApiError> {
    validate_reading(&body, oslo_today(state.clock.now()))?;

    let result = sqlx::query_as::<_, ReadingRow>(
        "WITH inserted AS (
             INSERT INTO reading_records (book_id, activity_date, pages, active_seconds)
             VALUES ($1, $2, $3, $4)
             RETURNING id, book_id, activity_date, pages, active_seconds
         )
         SELECT i.id, i.book_id, b.title AS book_title, i.activity_date, i.pages, i.active_seconds
         FROM inserted i
         JOIN books b ON b.id = i.book_id",
    )
    .bind(body.book_id)
    .bind(body.activity_date)
    .bind(body.pages)
    .bind(body.active_seconds)
    .fetch_one(&state.pool)
    .await;
    match result {
        Ok(row) => Ok((StatusCode::CREATED, Json(ReadingProgress::from_row(row)))),
        Err(error) if is_foreign_key_violation(&error) => Err(ApiError::book_not_found()),
        Err(error) => Err(database_error(error)),
    }
}

async fn update_reading(
    _account: AdultAccount,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<ReadingRequest>,
) -> Result<Json<ReadingProgress>, ApiError> {
    validate_reading(&body, oslo_today(state.clock.now()))?;

    let result = sqlx::query_as::<_, ReadingRow>(
        "WITH changed AS (
             UPDATE reading_records
             SET book_id = $2,
                 activity_date = $3,
                 pages = $4,
                 active_seconds = $5,
                 updated_at = $6
             WHERE id = $1 AND deleted_at IS NULL
             RETURNING id, book_id, activity_date, pages, active_seconds
         )
         SELECT c.id, c.book_id, b.title AS book_title, c.activity_date, c.pages, c.active_seconds
         FROM changed c
         JOIN books b ON b.id = c.book_id",
    )
    .bind(id)
    .bind(body.book_id)
    .bind(body.activity_date)
    .bind(body.pages)
    .bind(body.active_seconds)
    .bind(state.clock.now())
    .fetch_optional(&state.pool)
    .await;
    match result {
        Ok(Some(row)) => Ok(Json(ReadingProgress::from_row(row))),
        Ok(None) => Err(ApiError::reading_not_found()),
        Err(error) if is_foreign_key_violation(&error) => Err(ApiError::book_not_found()),
        Err(error) => Err(database_error(error)),
    }
}

async fn delete_reading(
    _account: AdultAccount,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiError> {
    let deleted = sqlx::query(
        "UPDATE reading_records
         SET deleted_at = $2, updated_at = $2
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(state.clock.now())
    .execute(&state.pool)
    .await
    .map_err(database_error)?;
    if deleted.rows_affected() == 0 {
        return Err(ApiError::reading_not_found());
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn get_progress(
    _account: CurrentAccount,
    State(state): State<AppState>,
) -> Result<Json<ProgressResponse>, ApiError> {
    let rows = sqlx::query_as::<_, ReadingRow>(
        "SELECT r.id, r.book_id, b.title AS book_title, r.activity_date, r.pages, r.active_seconds
         FROM reading_records r
         JOIN books b ON b.id = r.book_id
         WHERE r.deleted_at IS NULL
         ORDER BY r.activity_date, r.id",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(database_error)?;
    let today = oslo_today(state.clock.now());
    Ok(Json(build_progress(today, rows)))
}

async fn export_data(
    _account: AdultAccount,
    State(state): State<AppState>,
) -> Result<Response, ApiError> {
    let snapshot = load_export_snapshot(&state.pool).await.map_err(|error| {
        tracing::error!(%error, "load export snapshot");
        ApiError::internal()
    })?;
    let archive = build_archive(
        state.clock.now(),
        &snapshot.profile,
        &snapshot.books,
        &snapshot.readings,
    )
    .map_err(|error| {
        tracing::error!(%error, "build export archive");
        ApiError::internal()
    })?;
    let mut response = archive.into_response();
    response
        .headers_mut()
        .insert(CONTENT_TYPE, HeaderValue::from_static("application/zip"));
    response.headers_mut().insert(
        CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=\"skill-trail-export.zip\""),
    );
    Ok(response)
}
