mod common;

use axum::http::{Method, StatusCode};
use chrono::{TimeZone, Utc};
use common::{
    ADULT_PASSWORD, CHILD_PASSWORD, ORIGIN, TestClock, adult_cookie, api, child_cookie,
    cookie_from, json_body, login, seed_accounts, test_app,
};
use serde_json::json;
use skill_trail::{app as build_app, auth::hash_session_token, db, domain::Role, state::AppState};
use sqlx::PgPool;

#[sqlx::test]
async fn private_access_has_separate_roles_and_persistent_account_language(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());

    for uri in ["/api/auth/me", "/api/books", "/api/progress"] {
        let response = api(&app, Method::GET, uri, None, None).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{uri}");
        assert_eq!(json_body(response).await["error"]["code"], "unauthorized");
    }

    let signup = api(
        &app,
        Method::POST,
        "/api/auth/signup",
        Some(json!({"role": "adult", "password": "not-a-real-signup"})),
        None,
    )
    .await;
    assert_eq!(signup.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(signup).await["error"]["code"], "not_found");

    let wrong = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"role": "child", "password": "wrong-password"})),
        None,
    )
    .await;
    assert_eq!(wrong.status(), StatusCode::UNAUTHORIZED);
    assert!(wrong.headers().get("set-cookie").is_none());

    let child = child_cookie(&app).await;
    let me = json_body(api(&app, Method::GET, "/api/auth/me", None, Some(&child)).await).await;
    assert_eq!(me["role"], "child");
    assert_eq!(me["displayName"], "Testleser");
    assert_eq!(me["language"], "nb");

    let forbidden_book = api(
        &app,
        Method::POST,
        "/api/books",
        Some(json!({"title": "Skal ikke lagres"})),
        Some(&child),
    )
    .await;
    assert_eq!(forbidden_book.status(), StatusCode::FORBIDDEN);
    assert_eq!(
        json_body(forbidden_book).await["error"]["code"],
        "forbidden"
    );

    let forbidden_reading = api(
        &app,
        Method::POST,
        "/api/readings",
        Some(json!({
            "bookId": 1,
            "activityDate": "2026-12-21",
            "pages": 1,
            "activeSeconds": 60
        })),
        Some(&child),
    )
    .await;
    assert_eq!(forbidden_reading.status(), StatusCode::FORBIDDEN);

    let switched = api(
        &app,
        Method::PATCH,
        "/api/me/language",
        Some(json!({"language": "en"})),
        Some(&child),
    )
    .await;
    assert_eq!(switched.status(), StatusCode::OK);
    assert_eq!(json_body(switched).await["language"], "en");

    let adult = adult_cookie(&app).await;
    let adult_me =
        json_body(api(&app, Method::GET, "/api/auth/me", None, Some(&adult)).await).await;
    assert_eq!(adult_me["role"], "adult");
    assert!(adult_me["language"].is_null());
    let adult_language = api(
        &app,
        Method::PATCH,
        "/api/me/language",
        Some(json!({"language": "nb"})),
        Some(&adult),
    )
    .await;
    assert_eq!(adult_language.status(), StatusCode::OK);
    let adult_language = json_body(adult_language).await;
    assert_eq!(adult_language["role"], "adult");
    assert_eq!(adult_language["language"], "nb");

    let adult_me =
        json_body(api(&app, Method::GET, "/api/auth/me", None, Some(&adult)).await).await;
    assert_eq!(adult_me["language"], "nb");
    let child_me =
        json_body(api(&app, Method::GET, "/api/auth/me", None, Some(&child)).await).await;
    assert_eq!(child_me["language"], "en");

    let logout = api(&app, Method::POST, "/api/auth/logout", None, Some(&child)).await;
    assert_eq!(logout.status(), StatusCode::NO_CONTENT);
    let old_session = api(&app, Method::GET, "/api/auth/me", None, Some(&child)).await;
    assert_eq!(old_session.status(), StatusCode::UNAUTHORIZED);

    let relogin = login(&app, "child", CHILD_PASSWORD).await.unwrap();
    let me_again =
        json_body(api(&app, Method::GET, "/api/auth/me", None, Some(&relogin)).await).await;
    assert_eq!(me_again["language"], "en");

    let adult_relogin = login(&app, "adult", ADULT_PASSWORD).await.unwrap();
    let adult_again = json_body(
        api(
            &app,
            Method::GET,
            "/api/auth/me",
            None,
            Some(&adult_relogin),
        )
        .await,
    )
    .await;
    assert_eq!(adult_again["language"], "nb");
}

#[sqlx::test]
async fn sessions_expire_and_password_reset_revokes_existing_sessions(pool: PgPool) {
    seed_accounts(&pool).await;
    let clock = TestClock::default_test();
    let app = test_app(pool.clone(), clock.clone());

    let cookie = adult_cookie(&app).await;
    let first = api(&app, Method::GET, "/api/auth/me", None, Some(&cookie)).await;
    assert_eq!(first.status(), StatusCode::OK);

    let after_expiry = Utc.with_ymd_and_hms(2027, 1, 25, 12, 0, 0).unwrap();
    clock.set(after_expiry);
    let expired = api(&app, Method::GET, "/api/auth/me", None, Some(&cookie)).await;
    assert_eq!(expired.status(), StatusCode::UNAUTHORIZED);

    let fresh = login(&app, "adult", ADULT_PASSWORD).await.unwrap();
    db::reset_password(&pool, Role::Adult, "new-adult-password-456")
        .await
        .unwrap();

    let revoked = api(&app, Method::GET, "/api/auth/me", None, Some(&fresh)).await;
    assert_eq!(revoked.status(), StatusCode::UNAUTHORIZED);
    let old_password = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"role": "adult", "password": ADULT_PASSWORD})),
        None,
    )
    .await;
    assert_eq!(old_password.status(), StatusCode::UNAUTHORIZED);
    let new_password = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"role": "adult", "password": "new-adult-password-456"})),
        None,
    )
    .await;
    assert_eq!(new_password.status(), StatusCode::OK);
}

#[sqlx::test]
async fn repeated_failed_logins_are_throttled(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());

    for _ in 0..5 {
        let response = api(
            &app,
            Method::POST,
            "/api/auth/login",
            Some(json!({"role": "adult", "password": "wrong-password"})),
            None,
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }

    let blocked = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"role": "adult", "password": ADULT_PASSWORD})),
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
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let mut tasks = tokio::task::JoinSet::new();

    for _ in 0..20 {
        let app = app.clone();
        tasks.spawn(async move {
            api(
                &app,
                Method::POST,
                "/api/auth/login",
                Some(json!({"role": "adult", "password": "wrong-password"})),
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
    seed_accounts(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());

    let response = api(
        &app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"role": "adult", "password": ADULT_PASSWORD})),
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
        sqlx::query_scalar("SELECT password_hash FROM accounts WHERE role = 'adult'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(stored_password_hash.starts_with("$argon2id$"));
    assert!(!stored_password_hash.contains(ADULT_PASSWORD));

    let secure_state = AppState::with_clock(pool, ORIGIN, true, TestClock::default_test());
    let secure_app = build_app(secure_state, None);
    let secure_response = api(
        &secure_app,
        Method::POST,
        "/api/auth/login",
        Some(json!({"role": "child", "password": CHILD_PASSWORD})),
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
