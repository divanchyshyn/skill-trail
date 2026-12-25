mod common;

use axum::{
    extract::FromRequestParts,
    http::{Method, Request, StatusCode, header::COOKIE},
};
use chrono::{DateTime, Duration, TimeZone, Utc};
use common::{
    APP_PASSWORD, ORIGIN, TestClock, api, app_cookie, cookie_from, json_body, login, seed_access,
    test_app,
};
use serde_json::json;
use skill_trail::{
    app as build_app,
    auth::{CurrentSession, hash_session_token},
    db,
    state::{AppState, Clock},
};
use sqlx::PgPool;

#[sqlx::test]
async fn one_password_grants_full_access_and_saves_one_app_language(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());

    for uri in [
        "/api/auth/session",
        "/api/books",
        "/api/progress",
        "/api/export",
    ] {
        let response = api(&app, Method::GET, uri, None, None).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{uri}");
        assert_eq!(json_body(response).await["error"]["code"], "unauthorized");
    }

    let signup = api(
        &app,
        Method::POST,
        "/api/auth/signup",
        Some(json!({"password": "not-a-real-signup"})),
        None,
    )
    .await;
    assert_eq!(signup.status(), StatusCode::NOT_FOUND);

    let role_attempt = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"role": "child", "password": APP_PASSWORD})),
        None,
    )
    .await;
    assert_eq!(role_attempt.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert!(role_attempt.headers().get("set-cookie").is_none());

    let wrong = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": "child-password-123"})),
        None,
    )
    .await;
    assert_eq!(wrong.status(), StatusCode::UNAUTHORIZED);
    assert!(wrong.headers().get("set-cookie").is_none());

    let cookie = app_cookie(&app).await;
    let session =
        json_body(api(&app, Method::GET, "/api/auth/session", None, Some(&cookie)).await).await;
    assert_eq!(session, json!({"language": "en"}));
    let me = api(&app, Method::GET, "/api/auth/me", None, Some(&cookie)).await;
    assert_eq!(me.status(), StatusCode::NOT_FOUND);
    let removed_language = api(
        &app,
        Method::PATCH,
        "/api/me/language",
        Some(json!({"language": "nb"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(removed_language.status(), StatusCode::NOT_FOUND);

    let created = api(
        &app,
        Method::POST,
        "/api/books",
        Some(json!({"title": "Månebok"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(created.status(), StatusCode::CREATED);

    let switched = api(
        &app,
        Method::PATCH,
        "/api/settings/language",
        Some(json!({"language": "nb"})),
        Some(&cookie),
    )
    .await;
    assert_eq!(switched.status(), StatusCode::OK);
    assert_eq!(json_body(switched).await, json!({"language": "nb"}));
    let session =
        json_body(api(&app, Method::GET, "/api/auth/session", None, Some(&cookie)).await).await;
    assert_eq!(session, json!({"language": "nb"}));

    let fresh = login(&app, APP_PASSWORD).await.unwrap();
    let fresh_session =
        json_body(api(&app, Method::GET, "/api/auth/session", None, Some(&fresh)).await).await;
    assert_eq!(fresh_session, json!({"language": "nb"}));

    for method in [Method::GET, Method::PATCH] {
        let response = api(
            &app,
            method,
            "/api/child-profile",
            Some(json!({"displayName": "Lise"})),
            Some(&cookie),
        )
        .await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }

    let logout = api(&app, Method::POST, "/api/auth/logout", None, Some(&cookie)).await;
    assert_eq!(logout.status(), StatusCode::NO_CONTENT);
    let after_logout = api(&app, Method::GET, "/api/auth/session", None, Some(&cookie)).await;
    assert_eq!(after_logout.status(), StatusCode::UNAUTHORIZED);

    let accounts_table: Option<String> = sqlx::query_scalar("SELECT to_regclass('accounts')::text")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(accounts_table.is_none(), "accounts must be removed");
    let access_columns: Vec<String> = sqlx::query_scalar(
        "SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'app_access'
         ORDER BY ordinal_position",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        access_columns,
        vec!["id", "password_hash", "language", "created_at"]
    );
}

#[sqlx::test]
async fn sessions_expire_and_password_reset_revokes_every_session(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::default_test();
    let app = test_app(pool.clone(), clock.clone());

    let first_cookie = app_cookie(&app).await;
    let second_cookie = app_cookie(&app).await;
    for cookie in [&first_cookie, &second_cookie] {
        let active = api(&app, Method::GET, "/api/auth/session", None, Some(cookie)).await;
        assert_eq!(active.status(), StatusCode::OK);
    }

    let after_expiry = Utc.with_ymd_and_hms(2027, 1, 25, 12, 0, 0).unwrap();
    clock.set(after_expiry);
    for cookie in [&first_cookie, &second_cookie] {
        let expired = api(&app, Method::GET, "/api/auth/session", None, Some(cookie)).await;
        assert_eq!(expired.status(), StatusCode::UNAUTHORIZED);
    }

    let fresh = app_cookie(&app).await;
    db::reset_password(&pool, "new-app-password-456")
        .await
        .unwrap();

    let revoked = api(&app, Method::GET, "/api/auth/session", None, Some(&fresh)).await;
    assert_eq!(revoked.status(), StatusCode::UNAUTHORIZED);
    let old_password = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": APP_PASSWORD})),
        None,
    )
    .await;
    assert_eq!(old_password.status(), StatusCode::UNAUTHORIZED);
    let new_password = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": "new-app-password-456"})),
        None,
    )
    .await;
    assert_eq!(new_password.status(), StatusCode::OK);
}

#[sqlx::test]
async fn access_setup_refuses_to_replace_an_existing_password(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    let before_init = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": APP_PASSWORD})),
        None,
    )
    .await;
    assert_eq!(before_init.status(), StatusCode::UNAUTHORIZED);

    db::initialize_access(&pool, APP_PASSWORD).await.unwrap();
    let overwrite = db::initialize_access(&pool, "a-different-password-789").await;
    assert!(overwrite.is_err());
    let session = login(&app, APP_PASSWORD).await.unwrap();
    let different = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": "a-different-password-789"})),
        None,
    )
    .await;
    assert_eq!(different.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(
        api(&app, Method::GET, "/api/auth/session", None, Some(&session))
            .await
            .status(),
        StatusCode::OK
    );
}

#[sqlx::test]
async fn repeated_failed_logins_are_throttled(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());

    for _ in 0..5 {
        let response = api(
            &app,
            Method::POST,
            "/api/auth/login",
            Some(json!({"password": "wrong-password"})),
            None,
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }

    let blocked = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": APP_PASSWORD})),
        None,
    )
    .await;
    assert_eq!(blocked.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(blocked.headers().get("retry-after").is_some());
    assert_eq!(
        json_body(blocked).await["error"]["code"],
        "too_many_attempts"
    );
}

#[sqlx::test]
async fn concurrent_failed_logins_cannot_bypass_the_throttle(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let mut tasks = tokio::task::JoinSet::new();

    for _ in 0..20 {
        let app = app.clone();
        tasks.spawn(async move {
            api(
                &app,
                Method::POST,
                "/api/auth/login",
                Some(json!({"password": "wrong-password"})),
                None,
            )
            .await
            .status()
        });
    }

    let mut unauthorized = 0;
    let mut too_many = 0;
    while let Some(result) = tasks.join_next().await {
        match result.unwrap() {
            StatusCode::UNAUTHORIZED => unauthorized += 1,
            StatusCode::TOO_MANY_REQUESTS => too_many += 1,
            other => panic!("unexpected status in a failed-login burst: {other}"),
        }
    }
    assert_eq!(unauthorized, 5);
    assert_eq!(too_many, 15);
}

#[sqlx::test]
async fn password_and_session_secrets_are_stored_hashed_and_cookies_carry_flags(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());

    let response = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": APP_PASSWORD})),
        None,
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let set_cookie = response
        .headers()
        .get("set-cookie")
        .unwrap()
        .to_str()
        .unwrap()
        .to_string();
    for flag in ["HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=2592000"] {
        assert!(set_cookie.contains(flag), "cookie is missing {flag}");
    }
    assert!(!set_cookie.contains("Secure"));

    let cookie = cookie_from(&response).unwrap();
    let token = cookie.strip_prefix("skill_trail_session=").unwrap();
    let stored_token_hash: Vec<u8> = sqlx::query_scalar("SELECT token_hash FROM sessions")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_ne!(stored_token_hash, token.as_bytes());
    assert_eq!(stored_token_hash, hash_session_token(token));

    let stored_password_hash: String =
        sqlx::query_scalar("SELECT password_hash FROM app_access WHERE id = 1")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(stored_password_hash.starts_with("$argon2id$"));
    assert!(!stored_password_hash.contains(APP_PASSWORD));

    let secure_state = AppState::with_clock(pool, ORIGIN, true, TestClock::default_test());
    let secure_app = build_app(secure_state, None);
    let secure_response = api(
        &secure_app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"password": APP_PASSWORD})),
        None,
    )
    .await;
    assert_eq!(secure_response.status(), StatusCode::OK);
    let secure_cookie = secure_response
        .headers()
        .get("set-cookie")
        .unwrap()
        .to_str()
        .unwrap();
    assert!(secure_cookie.contains("; Secure"));
}

async fn session_expiry(pool: &PgPool, cookie: &str) -> Option<DateTime<Utc>> {
    let token = cookie.strip_prefix("skill_trail_session=").unwrap();
    sqlx::query_scalar("SELECT expires_at FROM sessions WHERE token_hash = $1")
        .bind(hash_session_token(token))
        .fetch_optional(pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn using_the_app_renews_the_session_at_most_once_a_day(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let app = test_app(pool.clone(), clock.clone());
    let cookie = app_cookie(&app).await;
    let unused = app_cookie(&app).await;
    let progress = async || api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;

    clock.set(start + Duration::hours(23));
    let same_day = progress().await;
    assert_eq!(same_day.status(), StatusCode::OK);
    assert!(same_day.headers().get("set-cookie").is_none());
    assert_eq!(
        session_expiry(&pool, &cookie).await,
        Some(start + Duration::days(30))
    );

    clock.set(start + Duration::days(29));
    let renewed = progress().await;
    assert_eq!(renewed.status(), StatusCode::OK);
    assert_eq!(cookie_from(&renewed).as_deref(), Some(cookie.as_str()));
    let set_cookie = renewed.headers()["set-cookie"].to_str().unwrap();
    for flag in ["HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=2592000"] {
        assert!(
            set_cookie.contains(flag),
            "renewed cookie is missing {flag}"
        );
    }
    assert_eq!(
        session_expiry(&pool, &cookie).await,
        Some(start + Duration::days(59))
    );
    assert!(progress().await.headers().get("set-cookie").is_none());
    assert_eq!(
        session_expiry(&pool, &unused).await,
        Some(start + Duration::days(30)),
        "a session that is not used keeps its own end"
    );

    // Longer than the first 30 days, because it was used in between.
    clock.set(start + Duration::days(58));
    assert_eq!(progress().await.status(), StatusCode::OK);
}

#[sqlx::test]
async fn a_renewed_cookie_is_secure_in_production(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let state = AppState::with_clock(pool, ORIGIN, true, clock.clone());
    let app = build_app(state, None);
    let cookie = app_cookie(&app).await;

    clock.set(start + Duration::days(2));
    let renewed = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    let set_cookie = renewed.headers()["set-cookie"].to_str().unwrap();
    assert!(set_cookie.ends_with("; Secure"));
}

#[sqlx::test]
async fn a_session_that_ended_is_never_renewed(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let app = test_app(pool.clone(), clock.clone());
    let expired = app_cookie(&app).await;
    let signed_out = app_cookie(&app).await;

    clock.set(start + Duration::days(10));
    let logout = api(
        &app,
        Method::POST,
        "/api/auth/logout",
        None,
        Some(&signed_out),
    )
    .await;
    assert_eq!(logout.status(), StatusCode::NO_CONTENT);
    let after_logout = api(&app, Method::GET, "/api/progress", None, Some(&signed_out)).await;
    assert_eq!(after_logout.status(), StatusCode::UNAUTHORIZED);
    assert!(after_logout.headers().get("set-cookie").is_none());
    assert_eq!(session_expiry(&pool, &signed_out).await, None);

    clock.set(start + Duration::days(30));
    let after_expiry = api(&app, Method::GET, "/api/progress", None, Some(&expired)).await;
    assert_eq!(after_expiry.status(), StatusCode::UNAUTHORIZED);
    assert!(after_expiry.headers().get("set-cookie").is_none());
    assert_eq!(
        session_expiry(&pool, &expired).await,
        Some(start + Duration::days(30))
    );
}

#[sqlx::test]
async fn a_session_that_ends_during_a_request_is_not_renewed(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let state = AppState::with_clock(pool.clone(), ORIGIN, false, clock.clone());
    let app = build_app(state.clone(), None);
    let cookie = app_cookie(&app).await;

    clock.set(start + Duration::days(2));
    let (mut parts, ()) = Request::builder()
        .header(COOKIE, &cookie)
        .body(())
        .unwrap()
        .into_parts();
    let session = CurrentSession::from_request_parts(&mut parts, &state)
        .await
        .expect("the session is valid when the request arrives");

    clock.set(start + Duration::days(30));
    let after_expiry = session.renew(&state, &parts.headers).await.unwrap();
    assert!(after_expiry.is_none());
    assert_eq!(
        session_expiry(&pool, &cookie).await,
        Some(start + Duration::days(30))
    );

    clock.set(start + Duration::days(2));
    db::reset_password(&pool, "new-app-password-456")
        .await
        .unwrap();
    let after_reset = session.renew(&state, &parts.headers).await.unwrap();
    assert!(after_reset.is_none());
    assert_eq!(session_expiry(&pool, &cookie).await, None);
}

#[sqlx::test]
async fn the_records_are_shown_even_when_the_renewal_fails(pool: PgPool) {
    seed_access(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let app = test_app(pool.clone(), clock.clone());
    let cookie = app_cookie(&app).await;
    sqlx::raw_sql(
        "CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql
             AS 'BEGIN RAISE EXCEPTION ''no writes''; END';
         CREATE TRIGGER refuse BEFORE UPDATE ON sessions
             FOR EACH ROW EXECUTE FUNCTION refuse();",
    )
    .execute(&pool)
    .await
    .unwrap();

    clock.set(start + Duration::days(2));
    let response = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(response.headers().get("set-cookie").is_none());
}
