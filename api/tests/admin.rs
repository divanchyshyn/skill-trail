//! Who gets into the admin area, and what can be done there.

mod common;

use axum::{
    http::{Method, StatusCode},
    response::Response,
};
use chrono::{TimeDelta, TimeZone, Utc};
use common::{
    ADMIN_EMAIL, ADMIN_PASSWORD, OTHER_EMAIL, OTHER_PASSWORD, Setup, admin_cookie, api,
    create_book, create_reading, expect_error, is_signed_in, json_body, login, other_cookie, setup,
    state_with_mail, try_login,
};
use serde_json::{Value, json};
use skill_trail::{
    db,
    events::{self, Event},
    state::Clock,
    totp,
};
use sqlx::PgPool;

const GUEST: &str = "guest@example.test";
const NEW_PASSWORD: &str = "nine orange crabs";

/// Everything that needs the door to be open.
const INSIDE: [(Method, &str); 9] = [
    (Method::GET, "/api/admin/overview"),
    (Method::POST, "/api/admin/invitations"),
    (Method::POST, "/api/admin/invitations/cancel"),
    (Method::POST, "/api/admin/accounts/2/block"),
    (Method::POST, "/api/admin/accounts/2/unblock"),
    (Method::POST, "/api/admin/accounts/2/sign-out"),
    (Method::POST, "/api/admin/accounts/2/password-link"),
    (Method::POST, "/api/admin/accounts/2/delete"),
    (Method::POST, "/api/admin/accounts/99/delete"),
];
const AT_THE_DOOR: [(Method, &str); 4] = [
    (Method::GET, "/api/admin"),
    (Method::POST, "/api/admin/authenticator"),
    (Method::POST, "/api/admin/open"),
    (Method::POST, "/api/admin/close"),
];

async fn get(setup: &Setup, uri: &str, cookie: &str) -> Value {
    let response = api(&setup.app, Method::GET, uri, None, Some(cookie)).await;
    assert_eq!(response.status(), StatusCode::OK, "{uri}");
    json_body(response).await
}

/// What the app on the phone shows now.
async fn code(setup: &Setup) -> String {
    let secret: Vec<u8> = sqlx::query_scalar("SELECT secret FROM admin_authenticator")
        .fetch_one(&setup.pool)
        .await
        .unwrap();
    totp::code_at(&secret, setup.clock.now())
}

/// Six digits that are wrong at any time near now.
async fn wrong_code(setup: &Setup) -> String {
    let secret: Vec<u8> = sqlx::query_scalar("SELECT secret FROM admin_authenticator")
        .fetch_one(&setup.pool)
        .await
        .unwrap();
    (0..)
        .map(|number| format!("{number:06}"))
        .find(|code| totp::step_of(code, &secret, setup.clock.now()).is_none())
        .unwrap()
}

async fn set_up(setup: &Setup, cookie: &str) -> Response {
    let body = json!({"password": ADMIN_PASSWORD});
    setup
        .post("/api/admin/authenticator", body, Some(cookie))
        .await
}

async fn open(setup: &Setup, cookie: &str, code: &str) -> Response {
    let body = json!({"password": ADMIN_PASSWORD, "code": code});
    setup.post("/api/admin/open", body, Some(cookie)).await
}

/// Signs the administrator in and opens the door.
async fn inside(setup: &Setup) -> String {
    let cookie = admin_cookie(&setup.app).await;
    assert_eq!(set_up(setup, &cookie).await.status(), StatusCode::OK);
    let opened = open(setup, &cookie, &code(setup).await).await;
    assert_eq!(opened.status(), StatusCode::OK);
    setup.postbox.empty();
    cookie
}

async fn act(setup: &Setup, cookie: &str, account: i64, action: &str) -> Response {
    let uri = format!("/api/admin/accounts/{account}/{action}");
    api(&setup.app, Method::POST, &uri, None, Some(cookie)).await
}

async fn kinds(setup: &Setup) -> Vec<(String, Option<i64>)> {
    sqlx::query_as("SELECT kind, account_id FROM security_events ORDER BY id")
        .fetch_all(&setup.pool)
        .await
        .unwrap()
}

#[sqlx::test]
async fn nobody_else_gets_near_and_the_administrator_only_to_the_door(pool: PgPool) {
    let setup = setup(pool).await;
    let owner = admin_cookie(&setup.app).await;
    let stranger = other_cookie(&setup.app).await;
    let ask = async |method: &Method, uri: &str, cookie: Option<&str>| {
        let body = match uri {
            _ if method == Method::GET => None,
            "/api/admin/invitations" => Some(json!({"email": GUEST, "language": "nb"})),
            _ => Some(json!({"email": GUEST})),
        };
        api(&setup.app, method.clone(), uri, body, cookie).await
    };
    for (method, uri) in INSIDE.iter().chain(&AT_THE_DOOR) {
        let nobody = ask(method, uri, None).await;
        expect_error(nobody, StatusCode::UNAUTHORIZED, "unauthorized").await;
        let stranger = ask(method, uri, Some(&stranger)).await;
        expect_error(stranger, StatusCode::FORBIDDEN, "admin_only").await;
    }
    for (method, uri) in &INSIDE {
        let closed = ask(method, uri, Some(&owner)).await;
        expect_error(closed, StatusCode::FORBIDDEN, "admin_closed").await;
    }
    assert!(setup.postbox.empty().is_empty());
    assert_eq!(setup.count("accounts").await, 2);
    assert_eq!(setup.count("email_links").await, 0);
}

#[sqlx::test]
async fn the_door_opens_with_password_and_code_for_a_quarter_of_an_hour(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = admin_cookie(&setup.app).await;
    let elsewhere = admin_cookie(&setup.app).await;
    let shut = json!({"hasAuthenticator": false, "secondsLeft": null});
    assert_eq!(get(&setup, "/api/admin", &cookie).await, shut);
    let early = open(&setup, &cookie, "000000").await;
    expect_error(early, StatusCode::FORBIDDEN, "wrong_code").await;

    let body = json!({"password": OTHER_PASSWORD});
    let refused = setup
        .post("/api/admin/authenticator", body, Some(&cookie))
        .await;
    expect_error(refused, StatusCode::FORBIDDEN, "wrong_password").await;
    assert_eq!(setup.count("admin_authenticator").await, 0);
    let first = json_body(set_up(&setup, &cookie).await).await;
    let second = json_body(set_up(&setup, &cookie).await).await;
    assert_ne!(first["secret"], second["secret"], "the last one counts");
    let stored: Vec<u8> = sqlx::query_scalar("SELECT secret FROM admin_authenticator")
        .fetch_one(&setup.pool)
        .await
        .unwrap();
    assert_eq!(second["secret"], totp::in_letters(&stored));
    assert_eq!(second["link"], totp::setup_link(&stored, ADMIN_EMAIL));
    assert_eq!(get(&setup, "/api/admin", &cookie).await, shut);

    let body = json!({"password": OTHER_PASSWORD, "code": code(&setup).await});
    let guess = setup.post("/api/admin/open", body, Some(&cookie)).await;
    expect_error(guess, StatusCode::FORBIDDEN, "wrong_password").await;
    let guess = open(&setup, &cookie, &wrong_code(&setup).await).await;
    expect_error(guess, StatusCode::FORBIDDEN, "wrong_code").await;
    assert_eq!(get(&setup, "/api/admin", &cookie).await, shut);
    assert!(setup.postbox.empty().is_empty());

    let used = code(&setup).await;
    let opened = open(&setup, &cookie, &used).await;
    assert_eq!(opened.status(), StatusCode::OK);
    let left = |seconds: i64| json!({"hasAuthenticator": true, "secondsLeft": seconds});
    assert_eq!(json_body(opened).await, left(900));
    setup.later(TimeDelta::milliseconds(899_500));
    assert_eq!(get(&setup, "/api/admin", &cookie).await, left(1));
    get(&setup, "/api/admin/overview", &cookie).await;
    let told = setup.postbox.empty();
    assert_eq!(told.len(), 1);
    assert_eq!(told[0].to(), ADMIN_EMAIL);
    assert!(told[0].subject().contains("authenticator app"));

    // Only here, only once, and nobody can put another app in its place.
    let closed = api(
        &setup.app,
        Method::GET,
        "/api/admin/overview",
        None,
        Some(&elsewhere),
    )
    .await;
    expect_error(closed, StatusCode::FORBIDDEN, "admin_closed").await;
    let again = open(&setup, &elsewhere, &used).await;
    expect_error(again, StatusCode::FORBIDDEN, "wrong_code").await;
    let another = set_up(&setup, &cookie).await;
    expect_error(another, StatusCode::CONFLICT, "authenticator_exists").await;

    setup.later(TimeDelta::milliseconds(500));
    let late = api(
        &setup.app,
        Method::GET,
        "/api/admin/overview",
        None,
        Some(&cookie),
    )
    .await;
    expect_error(late, StatusCode::FORBIDDEN, "admin_closed").await;
    let opened = open(&setup, &cookie, &code(&setup).await).await;
    assert_eq!(opened.status(), StatusCode::OK);
    assert!(setup.postbox.empty().is_empty(), "the app is not new");
    let left = setup
        .post("/api/admin/close", json!({}), Some(&cookie))
        .await;
    assert_eq!(left.status(), StatusCode::NO_CONTENT);
    let closed = get(&setup, "/api/admin", &cookie).await;
    assert_eq!(
        closed,
        json!({"hasAuthenticator": true, "secondsLeft": null})
    );
    assert_eq!(
        kinds(&setup).await,
        [
            "wrong_code",
            "authenticator_added",
            "admin_opened",
            "wrong_code",
            "admin_opened"
        ]
        .map(|kind| (kind.to_owned(), Some(1)))
    );
}

#[sqlx::test]
async fn a_code_opens_one_door_and_guessing_soon_takes_too_long(pool: PgPool) {
    let setup = setup(pool).await;
    let (one, other) = (
        admin_cookie(&setup.app).await,
        admin_cookie(&setup.app).await,
    );
    set_up(&setup, &one).await;
    let right = code(&setup).await;
    let both = tokio::join!(open(&setup, &one, &right), open(&setup, &other, &right));
    let mut answers = [both.0.status(), both.1.status()];
    answers.sort();
    assert_eq!(answers, [StatusCode::OK, StatusCode::FORBIDDEN]);

    // One wrong code was counted already.
    let wrong = wrong_code(&setup).await;
    setup.postbox.empty();
    for _ in 0..4 {
        assert!(setup.postbox.empty().is_empty());
        let guess = open(&setup, &one, &wrong).await;
        expect_error(guess, StatusCode::FORBIDDEN, "wrong_code").await;
    }
    let told = setup.postbox.empty();
    assert_eq!(told.len(), 1, "somebody has the password");
    assert_eq!(told[0].to(), ADMIN_EMAIL);
    assert!(told[0].subject().contains("trying codes"));
    setup.later(TimeDelta::minutes(1));
    let right = open(&setup, &one, &code(&setup).await).await;
    assert!(right.headers().contains_key("retry-after"));
    expect_error(right, StatusCode::TOO_MANY_REQUESTS, "too_many_attempts").await;
}

#[sqlx::test]
async fn a_code_from_before_the_last_one_is_used_up_too(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = admin_cookie(&setup.app).await;
    set_up(&setup, &cookie).await;
    let now = code(&setup).await;
    setup.later(TimeDelta::seconds(30));
    let next = code(&setup).await;
    setup.later(TimeDelta::seconds(-30));
    assert_eq!(
        open(&setup, &cookie, &next).await.status(),
        StatusCode::OK,
        "the clock of a phone can be fast"
    );
    let older = open(&setup, &cookie, &now).await;
    expect_error(older, StatusCode::FORBIDDEN, "wrong_code").await;
}

#[sqlx::test]
async fn somebody_who_tries_codes_all_day_is_reported_once(pool: PgPool) {
    let first = setup(pool.clone()).await;
    let cookie = inside(&first).await;
    let wrong = wrong_code(&first).await;
    // A server that starts again allows five more.
    for (hours, letters) in [(0, 1), (23, 0), (1, 1)] {
        first.later(TimeDelta::hours(hours));
        let mailer = first.postbox.open().await;
        let state = state_with_mail(pool.clone(), first.clock.clone(), mailer);
        let app = skill_trail::api::app(state, None);
        for _ in 0..5 {
            let body = json!({"password": ADMIN_PASSWORD, "code": wrong});
            let guess = api(
                &app,
                Method::POST,
                "/api/admin/open",
                Some(body),
                Some(&cookie),
            );
            expect_error(guess.await, StatusCode::FORBIDDEN, "wrong_code").await;
        }
        assert_eq!(first.postbox.empty().len(), letters, "after {hours} hours");
    }
}

#[sqlx::test]
async fn twenty_wrong_codes_are_enough_for_a_day(pool: PgPool) {
    let setup = setup(pool.clone()).await;
    let cookie = inside(&setup).await;
    let guessed = async |amount: i64| {
        sqlx::query(
            "INSERT INTO security_events (happened_at, kind, account_id)
             SELECT $1, 'wrong_code', 1 FROM generate_series(1, $2)",
        )
        .bind(setup.clock.now())
        .bind(amount)
        .execute(&pool)
        .await
        .unwrap();
    };
    // As somebody does it who takes so long that the limit in memory never matters.
    guessed(19).await;
    setup.later(TimeDelta::hours(2));
    let last = open(&setup, &cookie, &wrong_code(&setup).await).await;
    expect_error(last, StatusCode::FORBIDDEN, "wrong_code").await;
    assert_eq!(setup.postbox.empty().len(), 1);
    let right = open(&setup, &cookie, &code(&setup).await).await;
    let wait = 22 * 60 * 60;
    assert_eq!(right.headers()["retry-after"], wait.to_string());
    expect_error(right, StatusCode::TOO_MANY_REQUESTS, "too_many_codes").await;
    setup.later(TimeDelta::seconds(wait));
    let cookie = admin_cookie(&setup.app).await;
    let right = open(&setup, &cookie, &code(&setup).await).await;
    assert_eq!(right.status(), StatusCode::OK);

    // Whoever has guessed does not know the password from a reset.
    guessed(20).await;
    db::admin_reset(&setup.pool, ADMIN_EMAIL, ADMIN_PASSWORD)
        .await
        .unwrap();
    let cookie = inside(&setup).await;
    guessed(4).await;
    let guess = open(&setup, &cookie, &wrong_code(&setup).await).await;
    expect_error(guess, StatusCode::FORBIDDEN, "wrong_code").await;
    assert_eq!(setup.postbox.empty().len(), 1, "now they know the new one");
}

#[sqlx::test]
async fn nobody_can_fill_the_log_to_hide_something(pool: PgPool) {
    let setup = setup(pool).await;
    let (cookie, admin) = (
        other_cookie(&setup.app).await,
        admin_cookie(&setup.app).await,
    );
    let sign_out = async |account: i64, cookie: &str| {
        // Another device, so that there is something to sign out.
        sqlx::query(
            "INSERT INTO sessions (account_id, token_hash, expires_at)
             VALUES ($1, sha256(random()::text::bytea), $2)",
        )
        .bind(account)
        .bind(setup.clock.now() + TimeDelta::days(1))
        .execute(&setup.pool)
        .await
        .unwrap();
        let uri = "/api/account/sign-out-others";
        let done = api(&setup.app, Method::POST, uri, None, Some(cookie)).await;
        assert_eq!(json_body(done).await, json!({"signedOut": 1}));
    };
    let of = async |account: i64| {
        let same = ("others_signed_out".to_owned(), Some(account));
        let kinds = kinds(&setup).await;
        kinds.iter().filter(|event| **event == same).count()
    };
    for _ in 0..7 {
        sign_out(2, &cookie).await;
    }
    sign_out(1, &admin).await;
    assert_eq!((of(1).await, of(2).await), (1, 5));
    setup.later(TimeDelta::days(1));
    sign_out(2, &cookie).await;
    assert_eq!(of(2).await, 6);

    // Other changes need an email or the administrator, so they are always noted.
    let mut connection = setup.pool.acquire().await.unwrap();
    for (event, noted) in [(Event::PasswordChanged, 5), (Event::AddressChanged, 7)] {
        let before = setup.count("security_events").await;
        for _ in 0..7 {
            events::record(&mut connection, event, Some(2), setup.clock.now())
                .await
                .unwrap();
        }
        assert_eq!(setup.count("security_events").await - before, noted);
    }
}

#[sqlx::test]
async fn the_operator_can_replace_a_lost_phone(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = inside(&setup).await;
    db::admin_reset(&setup.pool, ADMIN_EMAIL, NEW_PASSWORD)
        .await
        .unwrap();
    assert!(!is_signed_in(&setup.app, &cookie).await);
    let cookie = login(&setup.app, ADMIN_EMAIL, NEW_PASSWORD).await;
    assert_eq!(
        get(&setup, "/api/admin", &cookie).await,
        json!({"hasAuthenticator": false, "secondsLeft": null})
    );
    let last = kinds(&setup).await.pop().unwrap();
    assert_eq!(last, ("admin_reset".to_owned(), Some(1)));
}

#[sqlx::test]
async fn the_overview_has_the_accounts_but_nothing_they_have_read(pool: PgPool) {
    let setup = setup(pool).await;
    let reader = other_cookie(&setup.app).await;
    let book = create_book(&setup.app, &reader, "Hemmelig bok").await["id"].clone();
    create_reading(
        &setup.app,
        &reader,
        book.as_i64().unwrap(),
        "2026-12-20",
        12,
        600,
    )
    .await;
    let joined = Utc.with_ymd_and_hms(2026, 12, 1, 8, 0, 0).unwrap();
    sqlx::query("UPDATE accounts SET created_at = $1")
        .bind(joined)
        .execute(&setup.pool)
        .await
        .unwrap();
    let cookie = inside(&setup).await;
    let uri = "/api/admin/invitations";
    let body = json!({"email": " Guest@Example.test ", "language": "en"});
    let invited = setup.post(uri, body, Some(&cookie)).await;
    assert_eq!(invited.status(), StatusCode::NO_CONTENT);
    let token = setup.postbox.only_link(GUEST, "join");

    let now = setup.clock.now();
    let mut seen = get(&setup, "/api/admin/overview", &cookie).await;
    let events = seen["events"].take();
    assert_eq!(
        seen,
        json!({
            "accounts": [
                {
                    "id": 1, "email": ADMIN_EMAIL, "admin": true, "joinedAt": joined,
                    "lastSeenOn": "2026-12-21", "blocked": false,
                },
                {
                    "id": 2, "email": OTHER_EMAIL, "admin": false, "joinedAt": joined,
                    "lastSeenOn": "2026-12-21", "blocked": false,
                },
            ],
            "invitations": [
                {"email": GUEST, "madeAt": now, "expiresAt": now + TimeDelta::days(7)},
            ],
            "events": null,
        })
    );
    assert_eq!(events[0]["kind"], "invited", "the newest comes first");
    assert_eq!(events[0]["accountId"], json!(null));
    assert_eq!(events[1]["kind"], "admin_opened");
    assert_eq!(events[1]["email"], ADMIN_EMAIL);
    assert!(!seen.to_string().contains(&token));

    let body = json!({"email": OTHER_EMAIL, "language": "nb"});
    let exists = setup.post(uri, body, Some(&cookie)).await;
    expect_error(exists, StatusCode::CONFLICT, "account_exists").await;

    let cancel = async || {
        let uri = "/api/admin/invitations/cancel";
        let done = setup
            .post(uri, json!({"email": GUEST}), Some(&cookie))
            .await;
        assert_eq!(done.status(), StatusCode::NO_CONTENT);
    };
    cancel().await;
    cancel().await;
    let body = json!({"token": token, "password": NEW_PASSWORD, "language": "nb"});
    let late = setup.post("/api/links/join", body, None).await;
    expect_error(late, StatusCode::GONE, "link_not_valid").await;
    let seen = get(&setup, "/api/admin/overview", &cookie).await;
    assert_eq!(seen["invitations"], json!([]));
    assert_eq!(seen["events"][0]["kind"], "invitation_cancelled");
    assert_eq!(seen["events"][1]["kind"], "invited", "only one was there");

    let body = json!({"email": GUEST, "language": "nb"});
    setup.post(uri, body, Some(&cookie)).await;
    setup.later(TimeDelta::days(7));
    open(&setup, &cookie, &code(&setup).await).await;
    let seen = get(&setup, "/api/admin/overview", &cookie).await;
    assert_eq!(seen["invitations"], json!([]), "too old");
}

#[sqlx::test]
async fn an_account_can_be_blocked_opened_again_and_signed_out(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = inside(&setup).await;
    let reader = other_cookie(&setup.app).await;
    let link = setup.password_link(OTHER_EMAIL).await;

    for _ in 0..2 {
        let blocked = act(&setup, &cookie, 2, "block").await;
        assert_eq!(blocked.status(), StatusCode::NO_CONTENT);
    }
    assert!(!is_signed_in(&setup.app, &reader).await);
    let refused = try_login(&setup.app, OTHER_EMAIL, OTHER_PASSWORD).await;
    expect_error(refused, StatusCode::FORBIDDEN, "account_blocked").await;
    let seen = get(&setup, "/api/admin/overview", &cookie).await;
    assert_eq!(seen["accounts"][1]["blocked"], true);
    let no_link = act(&setup, &cookie, 2, "password-link").await;
    expect_error(no_link, StatusCode::NOT_FOUND, "account_not_found").await;

    for _ in 0..2 {
        let unblocked = act(&setup, &cookie, 2, "unblock").await;
        assert_eq!(unblocked.status(), StatusCode::NO_CONTENT);
    }
    assert!(
        !is_signed_in(&setup.app, &reader).await,
        "old devices stay out"
    );
    let body = json!({"token": link, "password": NEW_PASSWORD});
    let old_link = setup.post("/api/links/password", body, None).await;
    expect_error(old_link, StatusCode::GONE, "link_not_valid").await;

    let reader = other_cookie(&setup.app).await;
    let done = act(&setup, &cookie, 2, "sign-out").await;
    assert_eq!(done.status(), StatusCode::NO_CONTENT);
    assert!(!is_signed_in(&setup.app, &reader).await);
    assert!(
        is_signed_in(&setup.app, &cookie).await,
        "nobody else is signed out"
    );

    let sent = act(&setup, &cookie, 2, "password-link").await;
    assert_eq!(sent.status(), StatusCode::NO_CONTENT);
    setup.postbox.only_link(OTHER_EMAIL, "new-password");
    let happened: Vec<String> = kinds(&setup)
        .await
        .into_iter()
        .filter(|(_, account)| *account == Some(2))
        .map(|(kind, _)| kind)
        .collect();
    assert_eq!(
        happened,
        [
            "password_link_asked",
            "blocked",
            "unblocked",
            "signed_out",
            "password_link_sent"
        ]
    );
}

#[sqlx::test]
async fn deleting_leaves_nothing_but_the_number_in_the_log(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = inside(&setup).await;
    let reader = other_cookie(&setup.app).await;
    let book = create_book(&setup.app, &reader, "Månebok").await["id"].clone();
    create_reading(
        &setup.app,
        &reader,
        book.as_i64().unwrap(),
        "2026-12-20",
        12,
        600,
    )
    .await;
    let kept = create_book(&setup.app, &cookie, "Månebok").await;

    let deleted = act(&setup, &cookie, 2, "delete").await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);
    assert!(!is_signed_in(&setup.app, &reader).await);
    for (table, left) in [
        ("accounts", 1),
        ("books", 1),
        ("reading_records", 0),
        ("submarine", 1),
        ("sessions", 1),
    ] {
        assert_eq!(setup.count(table).await, left, "{table}");
    }
    assert_eq!(get(&setup, "/api/books", &cookie).await[0], kept);
    let told = setup.postbox.empty();
    assert_eq!(told.len(), 1);
    assert_eq!(told[0].to(), OTHER_EMAIL);
    let seen = get(&setup, "/api/admin/overview", &cookie).await;
    assert_eq!(seen["events"][0]["kind"], "deleted");
    assert_eq!(seen["events"][0]["accountId"], 2);
    assert_eq!(seen["events"][0]["email"], json!(null));
}

#[sqlx::test]
async fn the_administrator_cannot_be_shut_out_from_here(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = inside(&setup).await;
    for action in ["block", "unblock", "sign-out", "password-link", "delete"] {
        let own = act(&setup, &cookie, 1, action).await;
        expect_error(own, StatusCode::CONFLICT, "admin_stays").await;
        let nobody = act(&setup, &cookie, 99, action).await;
        expect_error(nobody, StatusCode::NOT_FOUND, "account_not_found").await;
    }
    get(&setup, "/api/admin/overview", &cookie).await;
    assert!(setup.postbox.empty().is_empty());
}

#[sqlx::test]
async fn what_owners_do_is_in_the_log_for_ninety_days(pool: PgPool) {
    let setup = setup(pool).await;
    let token = setup.invite(GUEST).await;
    let body = json!({"token": token, "password": NEW_PASSWORD, "language": "nb"});
    setup.post("/api/links/join", body, None).await;
    let guest = login(&setup.app, GUEST, NEW_PASSWORD).await;
    for _ in 0..2 {
        let uri = "/api/account/sign-out-others";
        setup.post(uri, json!({}), Some(&guest)).await;
    }
    let body = json!({"password": NEW_PASSWORD, "newPassword": "eight purple squids"});
    let uri = "/api/account/password";
    api(&setup.app, Method::PUT, uri, Some(body), Some(&guest)).await;
    setup.postbox.empty();
    let body = json!({"email": "new@example.test", "password": "eight purple squids"});
    setup.post("/api/account/email", body, Some(&guest)).await;
    let token = setup.postbox.only_link("new@example.test", "new-email");
    let uri = "/api/links/email";
    setup.post(uri, json!({"token": token}), Some(&guest)).await;
    setup.postbox.empty();
    let token = setup.password_link("new@example.test").await;
    let body = json!({"token": token, "password": NEW_PASSWORD});
    setup.post("/api/links/password", body, None).await;
    let guest = login(&setup.app, "new@example.test", NEW_PASSWORD).await;
    let body = json!({"password": NEW_PASSWORD});
    let uri = "/api/account/delete";
    let gone = setup.post(uri, body, Some(&guest)).await;
    assert_eq!(gone.status(), StatusCode::NO_CONTENT);
    let everything = [
        "joined",
        "others_signed_out",
        "password_changed",
        "address_changed",
        "password_link_asked",
        "password_reset",
        "deleted_by_owner",
    ];
    assert_eq!(
        kinds(&setup).await,
        everything.map(|kind| (kind.to_owned(), Some(3)))
    );

    setup.later(TimeDelta::days(90) - TimeDelta::seconds(1));
    admin_cookie(&setup.app).await;
    assert_eq!(setup.count("security_events").await, 7);
    setup.later(TimeDelta::seconds(1));
    admin_cookie(&setup.app).await;
    assert_eq!(setup.count("security_events").await, 0);

    // However many somebody makes, they do not fill the database.
    sqlx::query(
        "INSERT INTO security_events (happened_at, kind)
         SELECT $1, 'joined' FROM generate_series(1, 10010)",
    )
    .bind(setup.clock.now())
    .execute(&setup.pool)
    .await
    .unwrap();
    admin_cookie(&setup.app).await;
    assert_eq!(setup.count("security_events").await, 10_000);
}
