use std::{path::PathBuf, sync::Arc};

use axum::{
    Json, Router,
    body::{Body, HttpBody},
    extract::{DefaultBodyLimit, FromRequest, Path, Query, Request, State},
    http::{
        HeaderMap, HeaderValue, Method, StatusCode,
        header::{
            CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_SECURITY_POLICY,
            CONTENT_TYPE, ORIGIN, SET_COOKIE, STRICT_TRANSPORT_SECURITY,
        },
    },
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{any, get, patch, post, put},
};
use chrono::NaiveDate;
use http_body_util::BodyExt;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::json;
use sqlx::{FromRow, PgConnection};
use tower_http::{
    compression::CompressionLayer,
    services::{ServeDir, ServeFile},
};

use crate::{
    accounts, admin,
    auth::{CurrentSession, session_token},
    covers::validate_page_count,
    domain::{
        ReadingProgress, ReadingRow, build_progress, normalize_title, oslo_today,
        validate_finish_date, validate_reading,
    },
    error::ApiError,
    export::{build_archive, load_export_snapshot},
    library::{Edition, LibraryError, PictureId},
    limits::{Client, MOST_BOOKS, MOST_READINGS, MOST_READINGS_A_DAY},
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
        .route("/api/contact", get(contact))
        .merge(accounts::routes())
        .merge(admin::routes())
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
        .route(
            "/api/progress",
            // It has every page ever read, and shrinks to a small part of its size.
            get(get_progress).layer(CompressionLayer::new()),
        )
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
    let client = Client::from_headers(request.headers());
    if let Err(wait) = state.visitor_limits.admit(client) {
        return ApiError::too_many_requests(wait).into_response();
    }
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
    let has_body = request.method() != Method::HEAD;
    let token = session_token(request.headers());
    let mut response = next.run(request).await;

    let today = oslo_today(state.clock.now());
    state.traffic.save(&state.pool, today).await;
    let is_file = has_body && !is_api_path(&path) && !is_page(&response) && length(&response) > 0;
    if is_file && state.traffic.is_used_up(today) && !is_signed_in(&state, token).await {
        response = ApiError::closed_for_today().into_response();
    }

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
    // Browsers obey this only over HTTPS, so it does nothing during development.
    headers.insert(
        STRICT_TRANSPORT_SECURITY,
        HeaderValue::from_static("max-age=31536000"),
    );
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "permissions-policy",
        HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=()"),
    );
    // Only a cover says itself how long it can be kept.
    headers
        .entry(CACHE_CONTROL)
        .or_insert(HeaderValue::from_static(cache_control));
    counted(response, state, client, today)
}

async fn is_signed_in(state: &AppState, token: Option<String>) -> bool {
    match token {
        Some(token) => CurrentSession::find(state, &token).await.is_ok(),
        None => false,
    }
}

/// Counts what is sent, piece by piece as it leaves. A download that is broken
/// off counts as far as it had left, which is nearly all of a small file.
fn counted(mut response: Response, state: AppState, client: Client, today: NaiveDate) -> Response {
    let length = length(&response);
    if length > 0 {
        // The counting hides the size, which the browser should still be told.
        response
            .headers_mut()
            .entry(CONTENT_LENGTH)
            .or_insert(length.into());
    }
    response.map(|body| {
        Body::new(body.map_frame(move |piece| {
            if let Some(data) = piece.data_ref() {
                let bytes = data.len() as u64;
                state.visitor_limits.sent(client, bytes);
                state.traffic.count(today, bytes);
            }
            piece
        }))
    })
}

/// How long the browser may keep an answer. The names of built files change with
/// their contents, so those can stay for good. The page that points to them must
/// always be the one from the version that is running, also after a rollback.
fn cache_control(path: &str, response: &Response) -> &'static str {
    let status = response.status();
    let found = status.is_success() || status == StatusCode::NOT_MODIFIED;
    if is_api_path(path) || !found || is_page(response) {
        "no-store"
    } else if path.starts_with("/assets/") {
        "public, max-age=31536000, immutable"
    } else {
        // The icons and the manifest keep their names, so ask whether they changed.
        "no-cache"
    }
}

fn is_page(response: &Response) -> bool {
    response
        .headers()
        .get(CONTENT_TYPE)
        .is_some_and(|value| value.as_bytes().starts_with(b"text/html"))
}

/// How many bytes the answer has. Files say it in a header, the others know their size.
fn length(response: &Response) -> u64 {
    response
        .headers()
        .get(CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse().ok())
        .or_else(|| response.body().size_hint().exact())
        .unwrap_or(0)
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

pub(crate) fn is_unique_violation(error: &sqlx::Error) -> bool {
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

/// Who runs the app. Everybody may ask, because the privacy page is for everybody.
async fn contact(State(state): State<AppState>) -> Json<serde_json::Value> {
    let contact = state.contact.as_ref();
    Json(json!({
        "name": contact.map(|contact| &contact.name),
        "email": contact.map(|contact| &contact.email),
    }))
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

async fn load_book(state: &AppState, account_id: i64, id: i64) -> Result<Json<Book>, ApiError> {
    let book = sqlx::query_as::<_, BookRow>(
        "SELECT b.id, b.title, b.finished_on, c.pages, c.version AS cover_version
         FROM books b
         LEFT JOIN book_covers c ON c.book_id = b.id
         WHERE b.account_id = $1 AND b.id = $2",
    )
    .bind(account_id)
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(ApiError::book_not_found)?;
    Ok(Json(book.into()))
}

async fn list_books(
    session: CurrentSession,
    State(state): State<AppState>,
) -> Result<Json<Vec<Book>>, ApiError> {
    let books = sqlx::query_as::<_, BookRow>(
        "SELECT b.id, b.title, b.finished_on, c.pages, c.version AS cover_version
         FROM books b
         LEFT JOIN book_covers c ON c.book_id = b.id
         WHERE b.account_id = $1
         ORDER BY b.id",
    )
    .bind(session.account_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(books.into_iter().map(Book::from).collect()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CreateBookRequest {
    title: String,
}

async fn create_book(
    session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<(StatusCode, Json<Book>), ApiError> {
    let title = normalize_title(&body.title).map_err(ApiError::validation)?;
    let result = sqlx::query_as::<_, BookRow>(
        "INSERT INTO books (account_id, title)
         SELECT $1, $2
         WHERE (SELECT count(*) FROM books WHERE account_id = $1) < $3
         RETURNING id, title, finished_on, NULL::integer AS pages, NULL::text AS cover_version",
    )
    .bind(session.account_id)
    .bind(title)
    .bind(MOST_BOOKS)
    .fetch_optional(&state.pool)
    .await;
    match result {
        Ok(Some(book)) => Ok((StatusCode::CREATED, Json(book.into()))),
        Ok(None) => Err(ApiError::account_full()),
        Err(error) if is_unique_violation(&error) => Err(ApiError::book_exists()),
        Err(error) => Err(error.into()),
    }
}

async fn update_book(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<Json<Book>, ApiError> {
    let title = normalize_title(&body.title).map_err(ApiError::validation)?;
    let result = sqlx::query("UPDATE books SET title = $3 WHERE account_id = $1 AND id = $2")
        .bind(session.account_id)
        .bind(id)
        .bind(title)
        .execute(&state.pool)
        .await;
    match result {
        Ok(_) => load_book(&state, session.account_id, id).await,
        Err(error) if is_unique_violation(&error) => Err(ApiError::book_exists()),
        Err(error) => Err(error.into()),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FinishBookRequest {
    finished_on: NaiveDate,
}

async fn finish_book(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<FinishBookRequest>,
) -> Result<Json<Book>, ApiError> {
    validate_finish_date(body.finished_on, oslo_today(state.clock.now()))
        .map_err(ApiError::validation)?;
    sqlx::query("UPDATE books SET finished_on = $3 WHERE account_id = $1 AND id = $2")
        .bind(session.account_id)
        .bind(id)
        .bind(body.finished_on)
        .execute(&state.pool)
        .await?;
    load_book(&state, session.account_id, id).await
}

async fn clear_book_finish(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<Json<Book>, ApiError> {
    sqlx::query("UPDATE books SET finished_on = NULL WHERE account_id = $1 AND id = $2")
        .bind(session.account_id)
        .bind(id)
        .execute(&state.pool)
        .await?;
    load_book(&state, session.account_id, id).await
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
    session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<CreateBookRequest>,
) -> Result<Json<FoundCovers>, ApiError> {
    let title = normalize_title(&body.title).map_err(ApiError::validation)?;
    ask_library(&state, &session)?;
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

fn ask_library(state: &AppState, session: &CurrentSession) -> Result<(), ApiError> {
    let library = &state.account_limits.library;
    library
        .take(session.account_id)
        .map_err(ApiError::too_many_requests)
}

/// Fetches the picture once and keeps it. From then on it comes from here.
async fn choose_cover(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<ChooseCoverRequest>,
) -> Result<Json<Book>, ApiError> {
    validate_page_count(body.pages).map_err(ApiError::validation)?;
    // No need to ask the library for a book that does not exist.
    let _ = load_book(&state, session.account_id, id).await?;
    ask_library(&state, &session)?;
    let image = state
        .library
        .picture(&body.picture)
        .await
        .map_err(library_error)?;
    let stored = sqlx::query(
        "INSERT INTO book_covers (book_id, image, pages)
         SELECT id, $3, $4 FROM books WHERE account_id = $1 AND id = $2
         ON CONFLICT (book_id) DO UPDATE SET image = EXCLUDED.image, pages = EXCLUDED.pages",
    )
    .bind(session.account_id)
    .bind(id)
    .bind(image)
    .bind(body.pages)
    .execute(&state.pool)
    .await;
    match stored {
        Ok(_) => load_book(&state, session.account_id, id).await,
        Err(error) if is_foreign_key_violation(&error) => Err(ApiError::book_not_found()),
        Err(error) => Err(error.into()),
    }
}

async fn remove_cover(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<Json<Book>, ApiError> {
    sqlx::query(
        "DELETE FROM book_covers c USING books b
         WHERE b.id = c.book_id AND b.account_id = $1 AND b.id = $2",
    )
    .bind(session.account_id)
    .bind(id)
    .execute(&state.pool)
    .await?;
    load_book(&state, session.account_id, id).await
}

#[derive(Deserialize)]
struct CoverQuery {
    v: Option<String>,
}

async fn get_cover(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    Query(query): Query<CoverQuery>,
) -> Result<Response, ApiError> {
    let (image, version) = sqlx::query_as::<_, (Vec<u8>, String)>(
        "SELECT c.image, c.version
         FROM book_covers c
         JOIN books b ON b.id = c.book_id
         WHERE b.account_id = $1 AND b.id = $2",
    )
    .bind(session.account_id)
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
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
    session: CurrentSession,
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
        "INSERT INTO reading_records
             (account_id, book_id, activity_date, pages, active_seconds, request_id)
         SELECT $1, $2, $3, $4, $5, $6
         FROM (
             SELECT count(*) AS all_of_them,
                    count(*) FILTER (WHERE created_at > now() - interval '1 day') AS new_ones
             FROM reading_records WHERE account_id = $1
         ) AS stored
         WHERE stored.all_of_them < $7 AND stored.new_ones < $8
         ON CONFLICT DO NOTHING
         RETURNING id, book_id, activity_date, pages, active_seconds",
    )
    .bind(session.account_id)
    .bind(body.book_id)
    .bind(body.activity_date)
    .bind(body.pages)
    .bind(body.active_seconds)
    .bind(&body.request_id)
    .bind(MOST_READINGS)
    .bind(MOST_READINGS_A_DAY)
    .fetch_optional(&state.pool)
    .await;
    match result {
        Ok(Some(row)) => Ok((StatusCode::CREATED, Json(ReadingProgress::from_row(row)))),
        Ok(None) => {
            let row =
                reading_from_earlier_attempt(&state, session.account_id, &body.request_id).await?;
            Ok((StatusCode::OK, Json(ReadingProgress::from_row(row))))
        }
        Err(error) if is_foreign_key_violation(&error) => Err(ApiError::book_not_found()),
        Err(error) => Err(error.into()),
    }
}

/// The reading an earlier attempt with the same id stored, as it is now. It is
/// answered even when it was deleted since, so a late retry does not bring it back.
async fn reading_from_earlier_attempt(
    state: &AppState,
    account_id: i64,
    request_id: &Option<String>,
) -> Result<ReadingRow, ApiError> {
    sqlx::query_as::<_, ReadingRow>(
        "SELECT id, book_id, activity_date, pages, active_seconds
         FROM reading_records
         WHERE account_id = $1 AND request_id = $2",
    )
    .bind(account_id)
    .bind(request_id)
    .fetch_optional(&state.pool)
    .await?
    // It was not stored before, so there was no room for it.
    .ok_or_else(ApiError::account_full)
}

async fn update_reading(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
    ApiJson(body): ApiJson<ReadingRequest>,
) -> Result<Json<ReadingProgress>, ApiError> {
    body.validate(oslo_today(state.clock.now()))?;

    let result = sqlx::query_as::<_, ReadingRow>(
        "UPDATE reading_records
         SET book_id = $3,
             activity_date = $4,
             pages = $5,
             active_seconds = $6,
             updated_at = $7
         WHERE account_id = $1 AND id = $2 AND deleted_at IS NULL
         RETURNING id, book_id, activity_date, pages, active_seconds",
    )
    .bind(session.account_id)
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
        Err(error) => Err(error.into()),
    }
}

async fn delete_reading(
    session: CurrentSession,
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> Result<StatusCode, ApiError> {
    let deleted = sqlx::query(
        "UPDATE reading_records
         SET deleted_at = $3, updated_at = $3
         WHERE account_id = $1 AND id = $2 AND deleted_at IS NULL",
    )
    .bind(session.account_id)
    .bind(id)
    .bind(state.clock.now())
    .execute(&state.pool)
    .await?;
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
        // Without the titles. Repeated in every reading, they would make the answer many times larger.
        "SELECT id, book_id, activity_date, pages, active_seconds
         FROM reading_records
         WHERE account_id = $1 AND deleted_at IS NULL
         ORDER BY activity_date, id",
    )
    .bind(session.account_id)
    .fetch_all(&state.pool)
    .await?;
    let finished_books: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM books WHERE account_id = $1 AND finished_on IS NOT NULL",
    )
    .bind(session.account_id)
    .fetch_one(&state.pool)
    .await?;
    let submarine =
        sqlx::query_as::<_, SubmarineRow>("SELECT name, parts FROM submarine WHERE id = $1")
            .bind(session.account_id)
            .fetch_one(&state.pool)
            .await?;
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
    session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<ChoosePartRequest>,
) -> Result<Json<Submarine>, ApiError> {
    if !is_part(&body.part) {
        return Err(ApiError::validation("There is no such part."));
    }
    let mut transaction = state.pool.begin().await?;
    // The lock makes a second device wait and then see this choice, so one
    // choice cannot be used twice.
    let mut row = sqlx::query_as::<_, SubmarineRow>(
        "SELECT name, parts FROM submarine WHERE id = $1 FOR UPDATE",
    )
    .bind(session.account_id)
    .fetch_one(&mut *transaction)
    .await?;
    let total_pages = total_pages(&mut transaction, session.account_id).await?;

    if !row.parts.contains(&body.part) {
        let now = Submarine::new(row.clone(), total_pages);
        if !now.offer.contains(&body.part.as_str()) {
            return Err(ApiError::part_not_offered());
        }
        sqlx::query("UPDATE submarine SET parts = array_append(parts, $2) WHERE id = $1")
            .bind(session.account_id)
            .bind(&body.part)
            .execute(&mut *transaction)
            .await?;
        row.parts.push(body.part);
    }
    transaction.commit().await?;
    Ok(Json(Submarine::new(row, total_pages)))
}

async fn total_pages(connection: &mut PgConnection, account_id: i64) -> Result<i64, ApiError> {
    let pages = sqlx::query_scalar(
        "SELECT COALESCE(sum(pages), 0) FROM reading_records
         WHERE account_id = $1 AND deleted_at IS NULL",
    )
    .bind(account_id)
    .fetch_one(connection)
    .await?;
    Ok(pages)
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
    session: CurrentSession,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<NameSubmarineRequest>,
) -> Result<Json<Submarine>, ApiError> {
    let name = body
        .name
        .as_deref()
        .map(normalize_name)
        .transpose()
        .map_err(ApiError::validation)?;
    let mut transaction = state.pool.begin().await?;
    let row = sqlx::query_as::<_, SubmarineRow>(
        "UPDATE submarine SET name = $2 WHERE id = $1 RETURNING name, parts",
    )
    .bind(session.account_id)
    .bind(name)
    .fetch_one(&mut *transaction)
    .await?;
    let total_pages = total_pages(&mut transaction, session.account_id).await?;
    transaction.commit().await?;
    Ok(Json(Submarine::new(row, total_pages)))
}

async fn export_data(
    session: CurrentSession,
    State(state): State<AppState>,
) -> Result<Response, ApiError> {
    let limits = &state.account_limits;
    limits
        .exports
        .take(session.account_id)
        .map_err(ApiError::too_many_requests)?;
    let place = Arc::clone(&limits.export_place)
        .acquire_owned()
        .await
        .map_err(|_| ApiError::internal())?;
    let snapshot = load_export_snapshot(&state.pool, session.account_id)
        .await
        .map_err(|error| {
            tracing::error!(%error, "load export snapshot");
            ApiError::internal()
        })?;
    let archive = build_archive(state.clock.now(), &snapshot).map_err(|error| {
        tracing::error!(%error, "build export archive");
        ApiError::internal()
    })?;
    let size = archive.len();
    // The file is in memory until it has left, and the place is taken as long.
    let body = Body::from(archive).map_frame(move |piece| {
        let _still_taken = &place;
        piece
    });
    let mut response = Body::new(body).into_response();
    response
        .headers_mut()
        .insert(CONTENT_LENGTH, HeaderValue::from(size));
    response
        .headers_mut()
        .insert(CONTENT_TYPE, HeaderValue::from_static("application/zip"));
    response.headers_mut().insert(
        CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=\"skill-trail-export.zip\""),
    );
    Ok(response)
}
