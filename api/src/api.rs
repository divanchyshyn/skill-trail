use std::path::PathBuf;

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRequest, Path, Query, Request, State},
    http::{
        HeaderMap, HeaderValue, Method, StatusCode,
        header::{
            CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_SECURITY_POLICY, CONTENT_TYPE, ORIGIN,
            SET_COOKIE,
        },
    },
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{any, get, patch, post, put},
};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::json;
use sqlx::{FromRow, PgConnection};
use tower_http::services::{ServeDir, ServeFile};

use crate::{
    auth::{
        CurrentSession, SESSION_TTL_DAYS, clear_session_cookie, hash_session_token,
        new_session_token, session_cookie, session_token, verify_password,
    },
    covers::validate_page_count,
    domain::{
        Language, ReadingProgress, ReadingRow, build_progress, normalize_title, oslo_today,
        validate_finish_date, validate_reading,
    },
    error::ApiError,
    export::{build_archive, load_export_snapshot},
    library::{Edition, LibraryError, PictureId},
    state::AppState,
    workshop::{Submarine, SubmarineRow, is_part, normalize_name},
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
        .route("/api/auth/session", get(session))
        .route("/api/settings/language", patch(update_language))
        .route("/api/books", get(list_books).post(create_book))
        .route("/api/books/{id}", patch(update_book))
        .route(
            "/api/books/{id}/finish",
            put(finish_book).delete(clear_book_finish),
        )
        .route(
            "/api/books/{id}/cover",
            get(get_cover).put(choose_cover).delete(remove_cover),
        )
        .route("/api/covers/search", post(search_covers))
        .route("/api/readings", post(create_reading))
        .route(
            "/api/readings/{id}",
            patch(update_reading).delete(delete_reading),
        )
        .route("/api/progress", get(get_progress))
        .route("/api/submarine/parts", post(choose_part))
        .route("/api/submarine/name", put(name_submarine))
        .route("/api/export", get(export_data))
        .route("/api", any(api_not_found))
        .route("/api/", any(api_not_found))
        .route("/api/{*rest}", any(api_not_found))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .with_state(state.clone());
    let router = match static_dir {
        Some(dir) => router
            // The build puts a compressed copy beside each of these files.
            .nest_service(
                "/assets",
                ServeDir::new(dir.join("assets")).precompressed_gzip(),
            )
            .fallback_service(ServeDir::new(&dir).fallback(ServeFile::new(dir.join("index.html")))),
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

    let path = request.uri().path().to_owned();
    let mut response = next.run(request).await;
    let cache_control = cache_control(&path, &response);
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
    // Only a cover says itself how long it can be kept.
    headers
        .entry(CACHE_CONTROL)
        .or_insert(HeaderValue::from_static(cache_control));
    response
}

/// How long the browser may keep an answer. The names of built files change with
/// their contents, so those can stay for good. The page that points to them must
/// always be the one from the version that is running, also after a rollback.
fn cache_control(path: &str, response: &Response) -> &'static str {
    let status = response.status();
    let found = status.is_success() || status == StatusCode::NOT_MODIFIED;
    let is_page = response
        .headers()
        .get(CONTENT_TYPE)
        .is_some_and(|value| value.as_bytes().starts_with(b"text/html"));
    if is_api_path(path) || !found || is_page {
        "no-store"
    } else if path.starts_with("/assets/") {
        "public, max-age=31536000, immutable"
    } else {
        // The icons and the manifest keep their names, so ask whether they changed.
        "no-cache"
    }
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
    password: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionResponse {
    language: Language,
}

impl SessionResponse {
    fn from_session(session: &CurrentSession) -> Self {
        Self {
            language: session.language,
        }
    }
}

#[derive(FromRow)]
struct LoginAccess {
    password_hash: String,
    language: String,
}

async fn login(
    State(state): State<AppState>,
    ApiJson(body): ApiJson<LoginRequest>,
) -> Result<Response, ApiError> {
    let mut throttle = state.login_throttle.attempt().await;
    if let Some(retry_after) = throttle.retry_after() {
        return Err(ApiError::throttled(retry_after));
    }

    let access = sqlx::query_as::<_, LoginAccess>(
        "SELECT password_hash, language FROM app_access WHERE id = 1",
    )
    .fetch_optional(&state.pool)
    .await
    .map_err(database_error)?;

    let Some(access) = access else {
        throttle.record_failure();
        return Err(ApiError::invalid_credentials());
    };

    let password_hash = access.password_hash.clone();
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
    sqlx::query("INSERT INTO sessions (token_hash, expires_at) VALUES ($1, $2)")
        .bind(&token_hash)
        .bind(expires_at)
        .execute(&mut *transaction)
        .await
        .map_err(database_error)?;
    transaction.commit().await.map_err(database_error)?;

    let language = Language::from_db(&access.language).ok_or_else(ApiError::internal)?;
    let mut response = Json(SessionResponse { language }).into_response();
    response
        .headers_mut()
        .insert(SET_COOKIE, session_cookie(&token, state.cookie_secure));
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

async fn session(current_session: CurrentSession) -> Json<SessionResponse> {
    Json(SessionResponse::from_session(&current_session))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LanguageRequest {
    language: Language,
}

async fn update_language(
    _current_session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<LanguageRequest>,
) -> Result<Json<SessionResponse>, ApiError> {
    let updated = sqlx::query("UPDATE app_access SET language = $1 WHERE id = 1")
        .bind(body.language.as_str())
        .execute(&state.pool)
        .await
        .map_err(database_error)?;
    if updated.rows_affected() == 0 {
        return Err(ApiError::internal());
    }
    Ok(Json(SessionResponse {
        language: body.language,
    }))
}

#[derive(FromRow)]
struct BookRow {
    id: i64,
    title: String,
    finished_on: Option<NaiveDate>,
    pages: Option<i32>,
    cover_version: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Book {
    id: i64,
    title: String,
    finished_on: Option<NaiveDate>,
    /// The address of the cover, which changes when the picture does.
    cover: Option<String>,
    /// How many pages the edition with this cover has, if the library knows.
    pages: Option<i32>,
}

impl From<BookRow> for Book {
    fn from(row: BookRow) -> Self {
        Self {
            cover: row
                .cover_version
                .map(|version| format!("/api/books/{}/cover?v={version}", row.id)),
            id: row.id,
            title: row.title,
            finished_on: row.finished_on,
            pages: row.pages,
        }
    }
}

async fn load_book(state: &AppState, id: i64) -> Result<Json<Book>, ApiError> {
    let book = sqlx::query_as::<_, BookRow>(
        "SELECT b.id, b.title, b.finished_on, c.pages, c.version AS cover_version
         FROM books b
         LEFT JOIN book_covers c ON c.book_id = b.id
         WHERE b.id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await
    .map_err(database_error)?
    .ok_or_else(ApiError::book_not_found)?;
    Ok(Json(book.into()))
}

async fn list_books(
    _session: CurrentSession,
    State(state): State<AppState>,
) -> Result<Json<Vec<Book>>, ApiError> {
    let books = sqlx::query_as::<_, BookRow>(
        "SELECT b.id, b.title, b.finished_on, c.pages, c.version AS cover_version
         FROM books b
         LEFT JOIN book_covers c ON c.book_id = b.id
         ORDER BY b.id",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(database_error)?;
    Ok(Json(books.into_iter().map(Book::from).collect()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CreateBookRequest {
    title: String,
}

async fn create_book(
    _session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<(StatusCode, Json<Book>), ApiError> {
    let title = normalize_title(&body.title).map_err(ApiError::validation)?;
    let result = sqlx::query_as::<_, BookRow>(
        "INSERT INTO books (title) VALUES ($1)
         RETURNING id, title, finished_on, NULL::integer AS pages, NULL::text AS cover_version",
    )
    .bind(title)
    .fetch_one(&state.pool)
    .await;
    match result {
        Ok(book) => Ok((StatusCode::CREATED, Json(book.into()))),
        Err(error) if is_unique_violation(&error) => Err(ApiError::book_exists()),
        Err(error) => Err(database_error(error)),
    }
}

async fn update_book(
    _session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<Json<Book>, ApiError> {
    let title = normalize_title(&body.title).map_err(ApiError::validation)?;
    let result = sqlx::query("UPDATE books SET title = $2 WHERE id = $1")
        .bind(id)
        .bind(title)
        .execute(&state.pool)
        .await;
    match result {
        Ok(_) => load_book(&state, id).await,
        Err(error) if is_unique_violation(&error) => Err(ApiError::book_exists()),
        Err(error) => Err(database_error(error)),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FinishBookRequest {
    finished_on: NaiveDate,
}

async fn finish_book(
    _session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<FinishBookRequest>,
) -> Result<Json<Book>, ApiError> {
    validate_finish_date(body.finished_on, oslo_today(state.clock.now()))
        .map_err(ApiError::validation)?;
    sqlx::query("UPDATE books SET finished_on = $2 WHERE id = $1")
        .bind(id)
        .bind(body.finished_on)
        .execute(&state.pool)
        .await
        .map_err(database_error)?;
    load_book(&state, id).await
}

async fn clear_book_finish(
    _session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<Json<Book>, ApiError> {
    sqlx::query("UPDATE books SET finished_on = NULL WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await
        .map_err(database_error)?;
    load_book(&state, id).await
}

/// The library can be down for a while. That is worth a line in the log, without the title.
fn library_error(error: LibraryError) -> ApiError {
    tracing::warn!(%error, "the library did not help");
    ApiError::library_unavailable()
}

#[derive(Serialize)]
struct FoundCovers {
    editions: Vec<Edition>,
}

/// Editions to choose a cover from. The title comes in the body, because
/// addresses end up in logs.
async fn search_covers(
    _session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<Json<FoundCovers>, ApiError> {
    let title = normalize_title(&body.title).map_err(ApiError::validation)?;
    let editions = state
        .library
        .editions(&title)
        .await
        .map_err(library_error)?;
    Ok(Json(FoundCovers { editions }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ChooseCoverRequest {
    picture: PictureId,
    #[serde(deserialize_with = "Option::deserialize")]
    pages: Option<i32>,
}

/// Fetches the picture once and keeps it. From then on it comes from here.
async fn choose_cover(
    _session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<ChooseCoverRequest>,
) -> Result<Json<Book>, ApiError> {
    validate_page_count(body.pages).map_err(ApiError::validation)?;
    // No need to ask the library for a book that does not exist.
    let _ = load_book(&state, id).await?;
    let image = state
        .library
        .picture(&body.picture)
        .await
        .map_err(library_error)?;
    let stored = sqlx::query(
        "INSERT INTO book_covers (book_id, image, pages) VALUES ($1, $2, $3)
         ON CONFLICT (book_id) DO UPDATE SET image = EXCLUDED.image, pages = EXCLUDED.pages",
    )
    .bind(id)
    .bind(image)
    .bind(body.pages)
    .execute(&state.pool)
    .await;
    match stored {
        Ok(_) => load_book(&state, id).await,
        Err(error) if is_foreign_key_violation(&error) => Err(ApiError::book_not_found()),
        Err(error) => Err(database_error(error)),
    }
}

async fn remove_cover(
    _session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<Json<Book>, ApiError> {
    sqlx::query("DELETE FROM book_covers WHERE book_id = $1")
        .bind(id)
        .execute(&state.pool)
        .await
        .map_err(database_error)?;
    load_book(&state, id).await
}

#[derive(Deserialize)]
struct CoverQuery {
    v: Option<String>,
}

async fn get_cover(
    _session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    Query(query): Query<CoverQuery>,
) -> Result<Response, ApiError> {
    let (image, version) = sqlx::query_as::<_, (Vec<u8>, String)>(
        "SELECT image, version FROM book_covers WHERE book_id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await
    .map_err(database_error)?
    .ok_or_else(ApiError::cover_not_found)?;
    // An address with the version of this very picture never means another one.
    let cache = if query.v == Some(version) {
        "private, max-age=31536000, immutable"
    } else {
        "no-store"
    };
    Ok((
        [(CONTENT_TYPE, "image/jpeg"), (CACHE_CONTROL, cache)],
        image,
    )
        .into_response())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ReadingRequest {
    book_id: i64,
    activity_date: NaiveDate,
    pages: i32,
    active_seconds: i32,
}

impl ReadingRequest {
    fn validate(&self, today: NaiveDate) -> Result<(), ApiError> {
        validate_reading(self.activity_date, self.pages, self.active_seconds, today)
            .map_err(ApiError::validation)
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct NewReadingRequest {
    book_id: i64,
    activity_date: NaiveDate,
    pages: i32,
    active_seconds: i32,
    /// Chosen by the client and repeated when it sends the same reading again.
    request_id: Option<String>,
}

fn validate_request_id(request_id: &str) -> Result<(), ApiError> {
    let valid = (1..=64).contains(&request_id.len())
        && request_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-');
    if valid {
        Ok(())
    } else {
        Err(ApiError::validation("The request id is not valid."))
    }
}

async fn create_reading(
    _session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<NewReadingRequest>,
) -> Result<(StatusCode, Json<ReadingProgress>), ApiError> {
    let today = oslo_today(state.clock.now());
    validate_reading(body.activity_date, body.pages, body.active_seconds, today)
        .map_err(ApiError::validation)?;
    if let Some(request_id) = &body.request_id {
        validate_request_id(request_id)?;
    }

    let result = sqlx::query_as::<_, ReadingRow>(
        "WITH inserted AS (
             INSERT INTO reading_records
                 (book_id, activity_date, pages, active_seconds, request_id)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (request_id) DO NOTHING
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
    .bind(&body.request_id)
    .fetch_optional(&state.pool)
    .await;
    match result {
        Ok(Some(row)) => Ok((StatusCode::CREATED, Json(ReadingProgress::from_row(row)))),
        Ok(None) => {
            let row = reading_from_earlier_attempt(&state, &body.request_id).await?;
            Ok((StatusCode::OK, Json(ReadingProgress::from_row(row))))
        }
        Err(error) if is_foreign_key_violation(&error) => Err(ApiError::book_not_found()),
        Err(error) => Err(database_error(error)),
    }
}

/// The reading an earlier attempt with the same id stored, as it is now. It is
/// answered even when it was deleted since, so a late retry does not bring it back.
async fn reading_from_earlier_attempt(
    state: &AppState,
    request_id: &Option<String>,
) -> Result<ReadingRow, ApiError> {
    sqlx::query_as::<_, ReadingRow>(
        "SELECT r.id, r.book_id, b.title AS book_title, r.activity_date, r.pages, r.active_seconds
         FROM reading_records r
         JOIN books b ON b.id = r.book_id
         WHERE r.request_id = $1",
    )
    .bind(request_id)
    .fetch_one(&state.pool)
    .await
    .map_err(database_error)
}

async fn update_reading(
    _session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<ReadingRequest>,
) -> Result<Json<ReadingProgress>, ApiError> {
    body.validate(oslo_today(state.clock.now()))?;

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
    _session: CurrentSession,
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

/// The app asks for this when it opens, when it comes back into view and after
/// every saved page, so it is also where a session in use is renewed.
async fn get_progress(
    session: CurrentSession,
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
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
    let finished_books: i64 =
        sqlx::query_scalar("SELECT count(*) FROM books WHERE finished_on IS NOT NULL")
            .fetch_one(&state.pool)
            .await
            .map_err(database_error)?;
    let submarine =
        sqlx::query_as::<_, SubmarineRow>("SELECT name, parts FROM submarine WHERE id = 1")
            .fetch_one(&state.pool)
            .await
            .map_err(database_error)?;
    let today = oslo_today(state.clock.now());
    let progress = build_progress(today, rows, finished_books, submarine);
    let mut response = Json(progress).into_response();
    // A failed renewal is logged and tried again next time. It must not hide the records.
    if let Ok(Some(cookie)) = session.renew(&state, &headers).await {
        response.headers_mut().insert(SET_COOKIE, cookie);
    }
    Ok(response)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ChoosePartRequest {
    part: String,
}

/// Mounts one of the offered parts for good. Sending the same choice again
/// changes nothing, so a client that lost the answer can simply repeat it.
async fn choose_part(
    _session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<ChoosePartRequest>,
) -> Result<Json<Submarine>, ApiError> {
    if !is_part(&body.part) {
        return Err(ApiError::validation("There is no such part."));
    }
    let mut transaction = state.pool.begin().await.map_err(database_error)?;
    // The lock makes a second device wait and then see this choice, so one
    // choice cannot be used twice.
    let mut row = sqlx::query_as::<_, SubmarineRow>(
        "SELECT name, parts FROM submarine WHERE id = 1 FOR UPDATE",
    )
    .fetch_one(&mut *transaction)
    .await
    .map_err(database_error)?;
    let total_pages = total_pages(&mut transaction).await?;

    if !row.parts.contains(&body.part) {
        let now = Submarine::new(row.clone(), total_pages);
        if !now.offer.contains(&body.part.as_str()) {
            return Err(ApiError::part_not_offered());
        }
        sqlx::query("UPDATE submarine SET parts = array_append(parts, $1) WHERE id = 1")
            .bind(&body.part)
            .execute(&mut *transaction)
            .await
            .map_err(database_error)?;
        row.parts.push(body.part);
    }
    transaction.commit().await.map_err(database_error)?;
    Ok(Json(Submarine::new(row, total_pages)))
}

async fn total_pages(connection: &mut PgConnection) -> Result<i64, ApiError> {
    sqlx::query_scalar(
        "SELECT COALESCE(sum(pages), 0) FROM reading_records WHERE deleted_at IS NULL",
    )
    .fetch_one(connection)
    .await
    .map_err(database_error)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NameSubmarineRequest {
    // Without this a forgotten field would take the name away.
    #[serde(deserialize_with = "Option::deserialize")]
    name: Option<String>,
}

/// Gives the submarine a name, or takes it away with null.
async fn name_submarine(
    _session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<NameSubmarineRequest>,
) -> Result<Json<Submarine>, ApiError> {
    let name = body
        .name
        .as_deref()
        .map(normalize_name)
        .transpose()
        .map_err(ApiError::validation)?;
    let mut transaction = state.pool.begin().await.map_err(database_error)?;
    let row = sqlx::query_as::<_, SubmarineRow>(
        "UPDATE submarine SET name = $1 WHERE id = 1 RETURNING name, parts",
    )
    .bind(name)
    .fetch_one(&mut *transaction)
    .await
    .map_err(database_error)?;
    let total_pages = total_pages(&mut transaction).await?;
    transaction.commit().await.map_err(database_error)?;
    Ok(Json(Submarine::new(row, total_pages)))
}

async fn export_data(
    _session: CurrentSession,
    State(state): State<AppState>,
) -> Result<Response, ApiError> {
    let snapshot = load_export_snapshot(&state.pool).await.map_err(|error| {
        tracing::error!(%error, "load export snapshot");
        ApiError::internal()
    })?;
    let archive = build_archive(state.clock.now(), &snapshot).map_err(|error| {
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
