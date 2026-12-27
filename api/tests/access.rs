mod common;

use axum::{
    body::Body,
    extract::FromRequestParts,
    http::{Method, Request, StatusCode, header::COOKIE},
};
use chrono::{DateTime, Duration, TimeZone, Utc};
use common::{
    ADMIN_EMAIL, ADMIN_PASSWORD, ORIGIN, OTHER_EMAIL, OTHER_PASSWORD, TestClock, admin_cookie, api,
    cookie_from, json_body, login, other_cookie, seed_admin, seed_other, test_app, try_login,
    waits_for_a_lock,
};
use serde_json::json;
use skill_trail::{
    api::app as build_app,
    auth::{CurrentSession, hash_session_token},
    db,
    state::{AppState, Clock},
};
use sqlx::PgPool;
use tower::ServiceExt;

#[sqlx::test]
async fn an_address_and_password_open_an_account_that_keeps_its_language(pool: PgPool) {
    seed_admin(&pool).await;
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

    for body in [
        json!({"password": ADMIN_PASSWORD}),
        json!({"email": ADMIN_EMAIL}),
        json!({"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD, "admin": true}),
    ] {
        let response = api(&app, Method::POST, "/api/auth/login", Some(body), None).await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert!(response.headers().get("set-cookie").is_none());
    }

    // The same answer in every case, so that nobody learns who has an account.
    for (email, password) in [
        (ADMIN_EMAIL, "another password entirely"),
        ("nobody@example.test", ADMIN_PASSWORD),
        ("not an address", ADMIN_PASSWORD),
        ("", ""),
    ] {
        let wrong = try_login(&app, email, password).await;
        assert_eq!(wrong.status(), StatusCode::UNAUTHORIZED);
        assert!(wrong.headers().get("set-cookie").is_none());
        assert_eq!(
            json_body(wrong).await["error"],
            json!({
                "code": "invalid_credentials",
                "message": "The email address and the password do not match."
            })
        );
    }

    let cookie = login(&app, " Admin@Example.TEST ", ADMIN_PASSWORD).await;
    let session =
        json_body(api(&app, Method::GET, "/api/auth/session", None, Some(&cookie)).await).await;
    let mut expected =
        json!({"accountId": 1, "email": ADMIN_EMAIL, "admin": true, "language": "en"});
    assert_eq!(session, expected);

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
    expected["language"] = json!("nb");
    assert_eq!(json_body(switched).await, expected);
    let session =
        json_body(api(&app, Method::GET, "/api/auth/session", None, Some(&cookie)).await).await;
    assert_eq!(session, expected);

    let fresh = admin_cookie(&app).await;
    let fresh_session =
        json_body(api(&app, Method::GET, "/api/auth/session", None, Some(&fresh)).await).await;
    assert_eq!(fresh_session, expected);

    let logout = api(&app, Method::POST, "/api/auth/logout", None, Some(&cookie)).await;
    assert_eq!(logout.status(), StatusCode::NO_CONTENT);
    let after_logout = api(&app, Method::GET, "/api/auth/session", None, Some(&cookie)).await;
    assert_eq!(after_logout.status(), StatusCode::UNAUTHORIZED);
}

#[sqlx::test]
async fn sessions_expire_and_a_reset_revokes_those_of_the_administrator(pool: PgPool) {
    seed_admin(&pool).await;
    let clock = TestClock::default_test();
    let app = test_app(pool.clone(), clock.clone());

    let first_cookie = admin_cookie(&app).await;
    let second_cookie = admin_cookie(&app).await;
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

    seed_other(&pool).await;
    let other = other_cookie(&app).await;
    let fresh = admin_cookie(&app).await;
    let taken = db::admin_reset(&pool, OTHER_EMAIL, "nine happy otters")
        .await
        .unwrap_err();
    assert!(!format!("{taken:?}").contains(OTHER_EMAIL), "{taken:?}");
    sqlx::query("UPDATE accounts SET blocked_at = now() WHERE is_admin")
        .execute(&pool)
        .await
        .unwrap();
    db::admin_reset(&pool, "new@example.test", "nine happy otters")
        .await
        .unwrap();

    let revoked = api(&app, Method::GET, "/api/auth/session", None, Some(&fresh)).await;
    assert_eq!(revoked.status(), StatusCode::UNAUTHORIZED);
    for (email, password, status) in [
        (ADMIN_EMAIL, ADMIN_PASSWORD, StatusCode::UNAUTHORIZED),
        ("new@example.test", ADMIN_PASSWORD, StatusCode::UNAUTHORIZED),
        ("new@example.test", "nine happy otters", StatusCode::OK),
    ] {
        assert_eq!(try_login(&app, email, password).await.status(), status);
    }
    let untouched = api(&app, Method::GET, "/api/auth/session", None, Some(&other)).await;
    assert_eq!(untouched.status(), StatusCode::OK);
}

#[sqlx::test]
async fn the_administrator_is_set_up_once_and_only_with_a_good_password(pool: PgPool) {
    let app = test_app(pool.clone(), TestClock::default_test());
    let before = try_login(&app, ADMIN_EMAIL, ADMIN_PASSWORD).await;
    assert_eq!(before.status(), StatusCode::UNAUTHORIZED);
    let reset = db::admin_reset(&pool, ADMIN_EMAIL, ADMIN_PASSWORD).await;
    assert!(reset.unwrap_err().to_string().contains("admin init"));

    for (email, password) in [
        ("admin", ADMIN_PASSWORD),
        ("admin@example.test, other@example.test", ADMIN_PASSWORD),
        (ADMIN_EMAIL, "too short"),
        (ADMIN_EMAIL, "passwordpassword"),
    ] {
        assert!(db::admin_init(&pool, email, password).await.is_err());
    }
    let nothing_there = db::admin_take_over(&pool, ADMIN_EMAIL, ADMIN_PASSWORD).await;
    assert!(nothing_there.is_err());
    db::admin_init(&pool, ADMIN_EMAIL, ADMIN_PASSWORD)
        .await
        .unwrap();
    for again in [
        db::admin_init(&pool, OTHER_EMAIL, OTHER_PASSWORD).await,
        db::admin_take_over(&pool, OTHER_EMAIL, OTHER_PASSWORD).await,
    ] {
        assert!(again.is_err());
    }

    let session = admin_cookie(&app).await;
    let other = try_login(&app, OTHER_EMAIL, OTHER_PASSWORD).await;
    assert_eq!(other.status(), StatusCode::UNAUTHORIZED);
    let progress = api(&app, Method::GET, "/api/progress", None, Some(&session)).await;
    assert_eq!(progress.status(), StatusCode::OK);
}

#[sqlx::test]
async fn a_blocked_account_is_out_at_once_and_learns_why_only_with_its_password(pool: PgPool) {
    seed_admin(&pool).await;
    let other = seed_other(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = other_cookie(&app).await;
    sqlx::query("UPDATE accounts SET blocked_at = now() WHERE id = $1")
        .bind(other)
        .execute(&pool)
        .await
        .unwrap();

    let signed_in = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    assert_eq!(signed_in.status(), StatusCode::UNAUTHORIZED);
    let wrong = try_login(&app, OTHER_EMAIL, ADMIN_PASSWORD).await;
    assert_eq!(wrong.status(), StatusCode::UNAUTHORIZED);
    let right = try_login(&app, OTHER_EMAIL, OTHER_PASSWORD).await;
    assert_eq!(right.status(), StatusCode::FORBIDDEN);
    assert!(right.headers().get("set-cookie").is_none());
    assert_eq!(json_body(right).await["error"]["code"], "account_blocked");
}

#[sqlx::test]
async fn an_account_without_a_password_cannot_be_opened(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    sqlx::query("UPDATE accounts SET password_hash = NULL")
        .execute(&pool)
        .await
        .unwrap();
    for password in ["", ADMIN_PASSWORD, "nobody has this password"] {
        let response = try_login(&app, ADMIN_EMAIL, password).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }
}

#[sqlx::test]
async fn repeated_failed_logins_are_slowed_down(pool: PgPool) {
    seed_admin(&pool).await;
    seed_other(&pool).await;
    let app = test_app(pool, TestClock::default_test());

    for _ in 0..5 {
        let response = try_login(&app, ADMIN_EMAIL, "a wrong password").await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }
    let blocked = try_login(&app, ADMIN_EMAIL, ADMIN_PASSWORD).await;
    assert_eq!(blocked.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(blocked.headers().get("retry-after").is_some());
    assert_eq!(
        json_body(blocked).await["error"]["code"],
        "too_many_attempts"
    );

    // Nobody else notices, and signing in often is not guessing.
    for _ in 0..10 {
        other_cookie(&app).await;
    }
}

#[sqlx::test]
async fn guesses_from_one_address_leave_the_owner_at_another_alone(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let sign_in = async |address: &str, password: &str| {
        let body = json!({"email": ADMIN_EMAIL, "password": password});
        let request = Request::builder()
            .method(Method::POST)
            .uri("/api/auth/login")
            .header("origin", ORIGIN)
            .header("content-type", "application/json")
            .header("x-forwarded-for", address)
            .body(Body::from(body.to_string()))
            .unwrap();
        app.clone().oneshot(request).await.unwrap().status()
    };
    for number in 0..5 {
        // What the sender writes in front does not make it another address.
        let address = format!("198.51.100.{number}, 192.0.2.1");
        let status = sign_in(&address, "a wrong password").await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
    let guesser = sign_in("192.0.2.1", ADMIN_PASSWORD).await;
    assert_eq!(guesser, StatusCode::TOO_MANY_REQUESTS);
    let owner = sign_in("203.0.113.7", ADMIN_PASSWORD).await;
    assert_eq!(owner, StatusCode::OK);
}

#[sqlx::test]
async fn trouble_with_the_database_does_not_count_as_guessing(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    sqlx::query("ALTER TABLE accounts RENAME TO away")
        .execute(&pool)
        .await
        .unwrap();
    for _ in 0..10 {
        let response = try_login(&app, ADMIN_EMAIL, ADMIN_PASSWORD).await;
        assert_eq!(response.status(), StatusCode::INTERNAL_SERVER_ERROR);
    }
    sqlx::query("ALTER TABLE away RENAME TO accounts")
        .execute(&pool)
        .await
        .unwrap();
    admin_cookie(&app).await;
}

#[sqlx::test]
async fn a_sign_in_on_its_way_does_not_survive_a_new_password_or_a_block(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    for change in [
        "UPDATE accounts SET blocked_at = now()",
        "UPDATE accounts SET blocked_at = NULL, password_hash = 'another one'",
    ] {
        let mut transaction = pool.begin().await.unwrap();
        sqlx::query(change)
            .execute(&mut *transaction)
            .await
            .unwrap();
        // The old password is still right when it is checked.
        let signing_in = tokio::spawn({
            let app = app.clone();
            async move { try_login(&app, ADMIN_EMAIL, ADMIN_PASSWORD).await }
        });
        assert!(waits_for_a_lock(&pool, &signing_in).await, "{change}");
        sqlx::query("DELETE FROM sessions")
            .execute(&mut *transaction)
            .await
            .unwrap();
        transaction.commit().await.unwrap();

        let response = signing_in.await.unwrap();
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{change}");
        assert!(response.headers().get("set-cookie").is_none());
        let sessions: i64 = sqlx::query_scalar("SELECT count(*) FROM sessions")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(sessions, 0, "{change}");
        // For the next round.
        sqlx::query("UPDATE accounts SET blocked_at = NULL")
            .execute(&pool)
            .await
            .unwrap();
    }
}

#[sqlx::test]
async fn failed_logins_at_the_same_time_are_all_counted(pool: PgPool) {
    seed_admin(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let mut tasks = tokio::task::JoinSet::new();

    for _ in 0..20 {
        let app = app.clone();
        tasks.spawn(async move {
            try_login(&app, ADMIN_EMAIL, "a wrong password")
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
    seed_admin(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());

    let response = try_login(&app, ADMIN_EMAIL, ADMIN_PASSWORD).await;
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

    let stored_password_hash: String = sqlx::query_scalar("SELECT password_hash FROM accounts")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(stored_password_hash.starts_with("$argon2id$"));
    assert!(!stored_password_hash.contains(ADMIN_PASSWORD));
}

#[sqlx::test]
async fn in_production_only_this_host_can_set_the_session_cookie(pool: PgPool) {
    seed_admin(&pool).await;
    let clock = TestClock::default_test();
    let app = build_app(
        AppState::with_clock(pool, ORIGIN, true, clock.clone()),
        None,
    );
    let response = try_login(&app, ADMIN_EMAIL, ADMIN_PASSWORD).await;
    let set_cookie = response.headers()["set-cookie"].to_str().unwrap();
    assert!(set_cookie.starts_with("__Host-skill_trail_session="));
    // Browsers refuse the name without these, or with a domain.
    assert!(set_cookie.contains("; Secure") && set_cookie.contains("; Path=/;"));
    assert!(!set_cookie.contains("Domain"));
    let secure = cookie_from(&response).unwrap();

    // One from before the new name still counts, until the renewal replaces it.
    let old = secure.replace("__Host-", "");
    clock.set(clock.now() + Duration::days(2));
    let renewed = api(&app, Method::GET, "/api/progress", None, Some(&old)).await;
    assert_eq!(renewed.status(), StatusCode::OK);
    assert_eq!(cookie_from(&renewed).as_deref(), Some(secure.as_str()));

    // Next to a secure one, it cannot put somebody else in its place.
    let both = format!("skill_trail_session=planted; {secure}");
    let session = api(&app, Method::GET, "/api/auth/session", None, Some(&both)).await;
    assert_eq!(session.status(), StatusCode::OK);

    let logout = api(&app, Method::POST, "/api/auth/logout", None, Some(&secure)).await;
    let cleared = logout
        .headers()
        .get_all("set-cookie")
        .iter()
        .map(|value| value.to_str().unwrap().split('=').next().unwrap())
        .collect::<Vec<_>>();
    assert_eq!(
        cleared,
        ["skill_trail_session", "__Host-skill_trail_session"]
    );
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
    seed_admin(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let app = test_app(pool.clone(), clock.clone());
    let cookie = admin_cookie(&app).await;
    let unused = admin_cookie(&app).await;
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

    let last_seen: chrono::NaiveDate = sqlx::query_scalar("SELECT last_seen_on FROM accounts")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(last_seen, (start + Duration::days(29)).date_naive());

    // Longer than the first 30 days, because it was used in between.
    clock.set(start + Duration::days(58));
    assert_eq!(progress().await.status(), StatusCode::OK);
}

#[sqlx::test]
async fn a_renewed_cookie_is_secure_in_production(pool: PgPool) {
    seed_admin(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let state = AppState::with_clock(pool, ORIGIN, true, clock.clone());
    let app = build_app(state, None);
    let cookie = admin_cookie(&app).await;

    clock.set(start + Duration::days(2));
    let renewed = api(&app, Method::GET, "/api/progress", None, Some(&cookie)).await;
    let set_cookie = renewed.headers()["set-cookie"].to_str().unwrap();
    assert!(set_cookie.ends_with("; Secure"));
}

#[sqlx::test]
async fn a_session_that_ended_is_never_renewed(pool: PgPool) {
    seed_admin(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let app = test_app(pool.clone(), clock.clone());
    let expired = admin_cookie(&app).await;
    let signed_out = admin_cookie(&app).await;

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
    seed_admin(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let state = AppState::with_clock(pool.clone(), ORIGIN, false, clock.clone());
    let app = build_app(state.clone(), None);
    let cookie = admin_cookie(&app).await;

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
    db::admin_reset(&pool, ADMIN_EMAIL, "nine happy otters")
        .await
        .unwrap();
    let after_reset = session.renew(&state, &parts.headers).await.unwrap();
    assert!(after_reset.is_none());
    assert_eq!(session_expiry(&pool, &cookie).await, None);
}

#[sqlx::test]
async fn the_records_are_shown_even_when_the_renewal_fails(pool: PgPool) {
    seed_admin(&pool).await;
    let clock = TestClock::default_test();
    let start = clock.now();
    let app = test_app(pool.clone(), clock.clone());
    let cookie = admin_cookie(&app).await;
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
