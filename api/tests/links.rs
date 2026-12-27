//! Invitations, forgotten passwords and what somebody can do with their own account.

mod common;

use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    Router,
    http::{HeaderMap, Method, StatusCode, header::SET_COOKIE},
    response::Response,
};
use chrono::{TimeDelta, TimeZone, Utc};
use common::{
    ADMIN_EMAIL, ADMIN_PASSWORD, ORIGIN, OTHER_EMAIL, OTHER_PASSWORD, Postbox, TestClock,
    admin_cookie, api, cookie_from, create_book, create_reading, json_body, login, other_cookie,
    seed_admin, seed_other, state_with_mail, try_login, waits_for_a_lock,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use skill_trail::{
    api::app,
    db,
    domain::Language,
    links::{AskedBy, send_invitation, send_password_link},
    mail::{MailError, Mailer},
    state::{AppState, Clock},
};
use sqlx::PgPool;

const GUEST: &str = "guest@example.test";
const NEW_PASSWORD: &str = "nine orange crabs";

struct Setup {
    pool: PgPool,
    clock: Arc<TestClock>,
    postbox: Postbox,
    state: AppState,
    app: Router,
}

/// An app with the administrator, another reader (number 2) and a place for emails.
async fn setup(pool: PgPool) -> Setup {
    seed_admin(&pool).await;
    assert_eq!(seed_other(&pool).await, 2);
    let clock = TestClock::default_test();
    let postbox = Postbox::default();
    let state = state_with_mail(pool.clone(), clock.clone(), postbox.open().await);
    let app = app(state.clone(), None);
    Setup {
        pool,
        clock,
        postbox,
        state,
        app,
    }
}

impl Setup {
    fn later(&self, time: TimeDelta) {
        self.clock.set(self.clock.now() + time);
    }

    async fn post(&self, uri: &str, body: Value, cookie: Option<&str>) -> Response {
        api(&self.app, Method::POST, uri, Some(body), cookie).await
    }

    async fn forgot(&self, email: &str) -> Response {
        self.post("/api/auth/forgot-password", json!({"email": email}), None)
            .await
    }

    /// Asks for a new password and returns the secret from the letter.
    async fn password_link(&self, email: &str) -> String {
        assert_eq!(self.forgot(email).await.status(), StatusCode::NO_CONTENT);
        self.postbox.only_link(email, "new-password")
    }

    async fn invite(&self, email: &str) -> String {
        send_invitation(&self.state, email, Language::Nb)
            .await
            .unwrap();
        self.postbox.only_link(email, "join")
    }

    async fn count(&self, table: &str) -> i64 {
        sqlx::query_scalar(&format!("SELECT count(*) FROM {table}"))
            .fetch_one(&self.pool)
            .await
            .unwrap()
    }
}

async fn is_signed_in(app: &Router, cookie: &str) -> bool {
    let response = api(app, Method::GET, "/api/auth/session", None, Some(cookie)).await;
    response.status() == StatusCode::OK
}

async fn expect_error(response: Response, status: StatusCode, code: &str) {
    assert_eq!(response.status(), status);
    assert_eq!(json_body(response).await["error"]["code"], code);
}

#[sqlx::test]
async fn an_invitation_becomes_an_empty_account_of_its_own_once(pool: PgPool) {
    let setup = setup(pool).await;
    let owner = admin_cookie(&setup.app).await;
    create_book(&setup.app, &owner, "Månebok").await;
    let token = setup.invite(GUEST).await;

    // Looking at it does not use it up.
    for _ in 0..2 {
        let seen = setup
            .post("/api/links/open", json!({"token": token}), None)
            .await;
        assert_eq!(seen.status(), StatusCode::OK);
        assert_eq!(
            json_body(seen).await,
            json!({"purpose": "invite", "email": GUEST, "language": "nb"})
        );
    }
    let join = |password: &str| json!({"token": token, "password": password, "language": "en"});
    for (password, code) in [
        ("too short", "password_length"),
        ("passwordpassword", "password_well_known"),
        ("guest@example.test", "password_well_known"),
    ] {
        let refused = setup.post("/api/links/join", join(password), None).await;
        expect_error(refused, StatusCode::UNPROCESSABLE_ENTITY, code).await;
    }

    let joined = setup
        .post("/api/links/join", join(NEW_PASSWORD), None)
        .await;
    assert_eq!(joined.status(), StatusCode::OK);
    let cookie = cookie_from(&joined).unwrap();
    assert_eq!(
        json_body(joined).await,
        json!({"accountId": 3, "email": GUEST, "admin": false, "language": "en"})
    );
    let books = api(&setup.app, Method::GET, "/api/books", None, Some(&cookie)).await;
    assert_eq!(json_body(books).await, json!([]));
    login(&setup.app, GUEST, NEW_PASSWORD).await;

    let again = setup
        .post("/api/links/join", join(NEW_PASSWORD), None)
        .await;
    expect_error(again, StatusCode::GONE, "link_not_valid").await;
    let seen = setup
        .post("/api/links/open", json!({"token": token}), None)
        .await;
    expect_error(seen, StatusCode::GONE, "link_not_valid").await;
    assert_eq!(setup.count("accounts").await, 3);
}

#[sqlx::test]
async fn of_two_who_use_a_link_at_the_same_time_only_one_gets_in(pool: PgPool) {
    let setup = setup(pool).await;
    let token = setup.invite(GUEST).await;
    let join = |password| {
        let body = json!({"token": token, "password": password, "language": "en"});
        setup.post("/api/links/join", body, None)
    };
    let (one, other) = tokio::join!(join(NEW_PASSWORD), join("eight purple squids"));
    let mut answers = [one.status(), other.status()];
    answers.sort();
    assert_eq!(answers, [StatusCode::OK, StatusCode::GONE]);
    assert_eq!(setup.count("accounts").await, 3);
}

#[sqlx::test]
async fn an_invitation_ends_after_a_week_or_when_there_is_a_newer_one(pool: PgPool) {
    let setup = setup(pool).await;
    let open = async |token: &str| {
        setup
            .post("/api/links/open", json!({"token": token}), None)
            .await
            .status()
    };
    let first = setup.invite(GUEST).await;
    let second = setup.invite(GUEST).await;
    assert_eq!(open(&first).await, StatusCode::GONE);
    assert_eq!(open(&second).await, StatusCode::OK);
    assert_eq!(open("made-up").await, StatusCode::GONE);

    setup.later(TimeDelta::days(7) - TimeDelta::seconds(1));
    assert_eq!(open(&second).await, StatusCode::OK);
    setup.later(TimeDelta::seconds(1));
    assert_eq!(open(&second).await, StatusCode::GONE);
    let body = json!({"token": second, "password": NEW_PASSWORD, "language": "en"});
    let late = setup.post("/api/links/join", body, None).await;
    expect_error(late, StatusCode::GONE, "link_not_valid").await;

    // What has ended is cleared away with the next one.
    setup.invite("next@example.test").await;
    assert_eq!(setup.count("email_links").await, 1);
}

#[sqlx::test]
async fn there_is_room_for_twenty_five_accounts_with_the_invitations(pool: PgPool) {
    let setup = setup(pool).await;
    let invite = async |email: &str| {
        let sent = send_invitation(&setup.state, email, Language::En).await;
        match sent {
            Ok(()) => "sent".to_owned(),
            Err(error) => {
                let response = axum::response::IntoResponse::into_response(error);
                let code = json_body(response).await["error"]["code"].clone();
                code.as_str().unwrap().to_owned()
            }
        }
    };
    assert_eq!(invite(OTHER_EMAIL).await, "account_exists");
    for number in 0..23 {
        assert_eq!(invite(&format!("guest{number}@example.test")).await, "sent");
    }
    assert_eq!(invite(GUEST).await, "accounts_full");
    assert_eq!(invite("guest0@example.test").await, "sent", "once more");
    setup.later(TimeDelta::days(8));
    assert_eq!(invite(GUEST).await, "sent", "the others have ended");
}

#[sqlx::test]
async fn a_forgotten_password_is_replaced_and_everybody_signed_out(pool: PgPool) {
    let setup = setup(pool).await;
    let owner = admin_cookie(&setup.app).await;
    let device = other_cookie(&setup.app).await;
    let first = setup.password_link(OTHER_EMAIL).await;
    let token = setup.password_link(OTHER_EMAIL).await;
    let set = async |token: &str, password: &str| {
        let body = json!({"token": token, "password": password});
        setup.post("/api/links/password", body, None).await
    };
    let replaced = set(&first, NEW_PASSWORD).await;
    expect_error(replaced, StatusCode::GONE, "link_not_valid").await;
    let refused = set(&token, "too short").await;
    expect_error(refused, StatusCode::UNPROCESSABLE_ENTITY, "password_length").await;
    // It is good for nothing else.
    let body = json!({"token": token, "password": NEW_PASSWORD, "language": "en"});
    let joined = setup.post("/api/links/join", body, None).await;
    expect_error(joined, StatusCode::GONE, "link_not_valid").await;
    assert!(is_signed_in(&setup.app, &device).await);

    let done = set(&token, NEW_PASSWORD).await;
    assert_eq!(done.status(), StatusCode::NO_CONTENT);
    assert!(done.headers().get(SET_COOKIE).is_none());
    assert!(!is_signed_in(&setup.app, &device).await);
    assert!(is_signed_in(&setup.app, &owner).await, "not theirs");
    let old = try_login(&setup.app, OTHER_EMAIL, OTHER_PASSWORD).await;
    assert_eq!(old.status(), StatusCode::UNAUTHORIZED);
    login(&setup.app, OTHER_EMAIL, NEW_PASSWORD).await;
    let again = set(&token, "eight purple squids").await;
    expect_error(again, StatusCode::GONE, "link_not_valid").await;

    let notice = setup.postbox.empty();
    assert_eq!(notice.len(), 1);
    assert_eq!(notice[0].to(), OTHER_EMAIL);
    assert_eq!(
        notice[0].subject(),
        "Passordet ditt for Skill Trail er endret"
    );
    assert!(notice[0].link().is_none());

    let late = setup.password_link(OTHER_EMAIL).await;
    setup.later(TimeDelta::hours(1));
    let late = set(&late, NEW_PASSWORD).await;
    expect_error(late, StatusCode::GONE, "link_not_valid").await;
}

/// Everything an answer says, and how long it took.
async fn answer(
    response: impl Future<Output = Response>,
) -> (StatusCode, HeaderMap, String, Duration) {
    let start = Instant::now();
    let response = response.await;
    let time = start.elapsed();
    let (parts, body) = response.into_parts();
    let body = body.collect().await.unwrap().to_bytes();
    (
        parts.status,
        parts.headers,
        String::from_utf8(body.to_vec()).unwrap(),
        time,
    )
}

#[sqlx::test]
async fn nobody_learns_who_has_an_account_by_asking_for_a_password(pool: PgPool) {
    let setup = setup(pool).await;
    sqlx::query("UPDATE accounts SET blocked_at = now() WHERE id = 2")
        .execute(&setup.pool)
        .await
        .unwrap();
    // Fast, slower than the answer, or broken: it is the same for everybody.
    for (delay, trouble) in [
        (0, None),
        (6, None),
        (0, Some(StatusCode::INTERNAL_SERVER_ERROR)),
    ] {
        setup.postbox.take_time(Duration::from_secs(delay));
        setup.postbox.answer_with(trouble);
        let (known, blocked, unknown) = tokio::join!(
            answer(setup.forgot(ADMIN_EMAIL)),
            answer(setup.forgot(OTHER_EMAIL)),
            answer(setup.forgot("nobody@example.test")),
        );
        for (status, headers, body, time) in [&known, &blocked, &unknown] {
            assert_eq!(*status, StatusCode::NO_CONTENT);
            assert_eq!((headers, body), (&known.1, &known.2));
            assert!((3.0..6.0).contains(&time.as_secs_f64()), "{time:?}");
        }
        tokio::time::sleep(Duration::from_secs(delay)).await;
        let posted = setup.postbox.empty();
        let to: Vec<_> = posted.iter().map(|letter| letter.to()).collect();
        let expected: &[&str] = if trouble.is_none() {
            &[ADMIN_EMAIL]
        } else {
            &[]
        };
        assert_eq!(to, expected);
    }
    let wrong = setup.forgot("not an address").await;
    expect_error(wrong, StatusCode::UNPROCESSABLE_ENTITY, "validation_error").await;
}

#[sqlx::test]
async fn emails_are_limited_for_each_account_and_in_all(pool: PgPool) {
    let setup = setup(pool).await;
    let send = |account, asked_by| send_password_link(&setup.state, account, asked_by);
    for _ in 0..3 {
        send(2, AskedBy::Anybody).await.unwrap();
    }
    assert!(send(2, AskedBy::Anybody).await.is_err());
    assert_eq!(setup.postbox.empty().len(), 3);
    // Whoever used them up cannot keep the administrator from helping.
    send(2, AskedBy::Administrator).await.unwrap();
    setup.postbox.only_link(OTHER_EMAIL, "new-password");
    send(1, AskedBy::Anybody).await.unwrap();
    setup.later(TimeDelta::days(1));
    send(2, AskedBy::Anybody).await.unwrap();

    // Strangers get 150 links a month, and everybody together 250 emails.
    let fill = async |kind: &str, amount: i64| {
        sqlx::query(
            "INSERT INTO sent_emails (sent_at, kind)
             SELECT $1, $2 FROM generate_series(1, $3)",
        )
        .bind(setup.clock.now())
        .bind(kind)
        .bind(amount)
        .execute(&setup.pool)
        .await
        .unwrap();
    };
    assert_eq!(setup.count("sent_emails").await, 6);
    // Other emails do not count as links of strangers.
    fill("notice", 20).await;
    fill("password", 143).await;
    send(1, AskedBy::Anybody).await.unwrap();
    assert!(send(1, AskedBy::Anybody).await.is_err());
    send(1, AskedBy::Administrator).await.unwrap();
    fill("notice", 78).await;
    let invite = || send_invitation(&setup.state, GUEST, Language::Nb);
    invite().await.unwrap();
    assert!(invite().await.is_err());
    assert_eq!(setup.count("sent_emails").await, 250);
    setup.later(TimeDelta::days(31));
    invite().await.unwrap();
    assert_eq!(
        setup.count("sent_emails").await,
        1,
        "old ones are forgotten"
    );
}

#[sqlx::test]
async fn emails_at_the_same_time_are_all_counted(pool: PgPool) {
    let setup = setup(pool.clone()).await;
    // While a new version starts, two servers can run at the same time.
    let mailer = setup.postbox.open().await;
    let second = state_with_mail(pool, setup.clock.clone(), mailer);
    sqlx::query(
        "INSERT INTO sent_emails (sent_at, kind) SELECT $1, 'notice' FROM generate_series(1, 249)",
    )
    .bind(setup.clock.now())
    .execute(&setup.pool)
    .await
    .unwrap();
    let results = tokio::join!(
        send_password_link(&setup.state, 1, AskedBy::Administrator),
        send_password_link(&second, 2, AskedBy::Administrator),
        send_invitation(&setup.state, GUEST, Language::Nb),
        send_invitation(&second, "another@example.test", Language::Nb),
    );
    let sent = [results.0, results.1, results.2, results.3];
    assert_eq!(sent.iter().filter(|result| result.is_ok()).count(), 1);
    assert_eq!(setup.postbox.empty().len(), 1);
}

#[sqlx::test]
async fn an_email_that_is_stuck_stops_the_others_only_for_a_while(pool: PgPool) {
    let setup = setup(pool).await;
    let mut busy = setup.pool.begin().await.unwrap();
    sqlx::query("SELECT 1 FROM accounts WHERE id = 2 FOR UPDATE")
        .execute(&mut *busy)
        .await
        .unwrap();
    let stuck = send_password_link(&setup.state, 2, AskedBy::Administrator);
    let stuck = tokio::time::timeout(Duration::from_secs(15), stuck).await;
    assert!(stuck.expect("it gives up").is_err());
    send_password_link(&setup.state, 1, AskedBy::Administrator)
        .await
        .unwrap();
    busy.rollback().await.unwrap();
}

#[sqlx::test]
async fn the_owner_hears_of_a_change_even_when_whoever_made_it_leaves(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = other_cookie(&setup.app).await;
    let mut busy = setup.pool.begin().await.unwrap();
    sqlx::query("SELECT 1 FROM accounts WHERE id = 2 FOR UPDATE")
        .execute(&mut *busy)
        .await
        .unwrap();
    let change = tokio::spawn({
        let app = setup.app.clone();
        async move {
            let body = json!({"password": OTHER_PASSWORD, "newPassword": NEW_PASSWORD});
            let uri = "/api/account/password";
            api(&app, Method::PUT, uri, Some(body), Some(&cookie)).await
        }
    });
    assert!(waits_for_a_lock(&setup.pool, &change).await);
    change.abort();
    assert!(change.await.unwrap_err().is_cancelled());
    busy.rollback().await.unwrap();

    let mut told = Vec::new();
    while told.is_empty() {
        tokio::time::sleep(Duration::from_millis(20)).await;
        told = setup.postbox.empty();
    }
    assert_eq!(told[0].to(), OTHER_EMAIL);
    login(&setup.app, OTHER_EMAIL, NEW_PASSWORD).await;
}

#[sqlx::test]
async fn many_requests_for_one_account_keep_nobody_else_waiting(pool: PgPool) {
    let setup = setup(pool).await;
    // The work for this account stands still, so all its requests are stuck.
    let mut busy = setup.pool.begin().await.unwrap();
    sqlx::query("SELECT 1 FROM accounts WHERE id = 2 FOR UPDATE")
        .execute(&mut *busy)
        .await
        .unwrap();
    let mut stuck = tokio::task::JoinSet::new();
    for _ in 0..8 {
        let app = setup.app.clone();
        stuck.spawn(async move {
            let uri = "/api/auth/forgot-password";
            let body = json!({"email": OTHER_EMAIL});
            api(&app, Method::POST, uri, Some(body), None)
                .await
                .status()
        });
    }
    tokio::time::sleep(Duration::from_millis(500)).await;
    let health = api(&setup.app, Method::GET, "/api/health", None, None);
    let (status, _, _, time) = answer(health).await;
    assert_eq!(status, StatusCode::OK);
    assert!(time < Duration::from_secs(1), "{time:?}");
    while let Some(status) = stuck.join_next().await {
        assert_eq!(status.unwrap(), StatusCode::NO_CONTENT);
    }
    busy.rollback().await.unwrap();
}

#[sqlx::test]
async fn using_a_link_while_a_newer_one_is_made_ends_well(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = other_cookie(&setup.app).await;
    let body = json!({"email": "new@example.test", "password": OTHER_PASSWORD});
    let asked = setup.post("/api/account/email", body, Some(&cookie)).await;
    assert_eq!(asked.status(), StatusCode::NO_CONTENT);
    let email = setup.postbox.only_link("new@example.test", "new-email");
    let password = setup.password_link(OTHER_EMAIL).await;
    for (uri, body) in [
        ("/api/links/email", json!({"token": email})),
        (
            "/api/links/password",
            json!({"token": password, "password": NEW_PASSWORD}),
        ),
    ] {
        // What `send_link` does: first the account, then the link before this one.
        let mut newer = setup.pool.begin().await.unwrap();
        sqlx::query("SELECT 1 FROM accounts WHERE id = 2 FOR UPDATE")
            .execute(&mut *newer)
            .await
            .unwrap();
        let using = tokio::spawn({
            let (app, cookie) = (setup.app.clone(), cookie.clone());
            async move { api(&app, Method::POST, uri, Some(body), Some(&cookie)).await }
        });
        assert!(waits_for_a_lock(&setup.pool, &using).await, "{uri}");
        sqlx::query("DELETE FROM email_links WHERE account_id = 2 AND purpose = $1")
            .bind(uri.rsplit('/').next())
            .execute(&mut *newer)
            .await
            .unwrap();
        newer.commit().await.unwrap();
        let late = using.await.unwrap();
        expect_error(late, StatusCode::GONE, "link_not_valid").await;
    }
}

#[sqlx::test]
async fn a_reset_by_the_operator_ends_the_links_of_the_administrator(pool: PgPool) {
    let setup = setup(pool).await;
    let token = setup.password_link(ADMIN_EMAIL).await;
    db::admin_reset(&setup.pool, ADMIN_EMAIL, NEW_PASSWORD)
        .await
        .unwrap();
    let body = json!({"token": token, "password": "eight purple squids"});
    let late = setup.post("/api/links/password", body, None).await;
    expect_error(late, StatusCode::GONE, "link_not_valid").await;
}

#[sqlx::test]
async fn one_visitor_cannot_ask_for_passwords_all_the_time(pool: PgPool) {
    let setup = setup(pool).await;
    let ask = || async { setup.forgot("nobody@example.test").await.status() };
    let mut answers = Vec::new();
    let (a, b, c, d, e, f, g, h, i, j, k) = tokio::join!(
        ask(),
        ask(),
        ask(),
        ask(),
        ask(),
        ask(),
        ask(),
        ask(),
        ask(),
        ask(),
        ask()
    );
    answers.extend([a, b, c, d, e, f, g, h, i, j, k]);
    let refused = answers
        .iter()
        .filter(|status| **status == StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(refused.count(), 1);
}

#[sqlx::test]
async fn a_blocked_account_gets_no_new_password(pool: PgPool) {
    let setup = setup(pool).await;
    let token = setup.password_link(OTHER_EMAIL).await;
    sqlx::query("UPDATE accounts SET blocked_at = now() WHERE id = 2")
        .execute(&setup.pool)
        .await
        .unwrap();
    let body = json!({"token": token, "password": NEW_PASSWORD});
    let response = setup.post("/api/links/password", body, None).await;
    expect_error(response, StatusCode::GONE, "link_not_valid").await;
    // Not even by the way of the administrator, who should unblock it first.
    assert!(
        send_password_link(&setup.state, 2, AskedBy::Administrator)
            .await
            .is_err()
    );
    assert!(setup.postbox.empty().is_empty());
}

#[sqlx::test]
async fn an_account_without_a_password_gets_one_by_email(pool: PgPool) {
    let setup = setup(pool).await;
    // As it is after a restore.
    sqlx::query("UPDATE accounts SET password_hash = NULL WHERE id = 2")
        .execute(&setup.pool)
        .await
        .unwrap();
    let token = setup.password_link(OTHER_EMAIL).await;
    let body = json!({"token": token, "password": NEW_PASSWORD});
    let response = setup.post("/api/links/password", body, None).await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    login(&setup.app, OTHER_EMAIL, NEW_PASSWORD).await;
}

#[sqlx::test]
async fn a_new_password_needs_the_old_one_and_ends_the_other_devices(pool: PgPool) {
    let setup = setup(pool).await;
    let here = other_cookie(&setup.app).await;
    let elsewhere = other_cookie(&setup.app).await;
    let link = setup.password_link(OTHER_EMAIL).await;
    let change = async |old: &str, new: &str| {
        let body = json!({"password": old, "newPassword": new});
        let uri = "/api/account/password";
        api(&setup.app, Method::PUT, uri, Some(body), Some(&here)).await
    };
    let wrong = change("not the password", NEW_PASSWORD).await;
    expect_error(wrong, StatusCode::FORBIDDEN, "wrong_password").await;
    let easy = change(OTHER_PASSWORD, "passwordpassword").await;
    let status = StatusCode::UNPROCESSABLE_ENTITY;
    expect_error(easy, status, "password_well_known").await;
    assert!(is_signed_in(&setup.app, &elsewhere).await);

    let done = change(OTHER_PASSWORD, NEW_PASSWORD).await;
    assert_eq!(done.status(), StatusCode::NO_CONTENT);
    assert!(is_signed_in(&setup.app, &here).await);
    assert!(!is_signed_in(&setup.app, &elsewhere).await);
    login(&setup.app, OTHER_EMAIL, NEW_PASSWORD).await;
    let body = json!({"token": link, "password": "eight purple squids"});
    let old_link = setup.post("/api/links/password", body, None).await;
    expect_error(old_link, StatusCode::GONE, "link_not_valid").await;
    assert_eq!(
        setup.postbox.empty()[0].subject(),
        "Passordet ditt for Skill Trail er endret"
    );

    // Somebody who found the device cannot guess forever. One guess is used up already.
    for _ in 0..4 {
        let wrong = change("not the password", NEW_PASSWORD).await;
        assert_eq!(wrong.status(), StatusCode::FORBIDDEN);
    }
    let guesses = change("not the password", NEW_PASSWORD).await;
    let status = StatusCode::TOO_MANY_REQUESTS;
    expect_error(guesses, status, "too_many_attempts").await;
}

#[sqlx::test]
async fn a_new_address_counts_once_its_owner_has_confirmed_it(pool: PgPool) {
    let setup = setup(pool).await;
    let owner = admin_cookie(&setup.app).await;
    let cookie = other_cookie(&setup.app).await;
    let new = "new@example.test";
    let invitation = setup.invite(new).await;
    let ask = async |email: &str, password: &str| {
        let body = json!({"email": email, "password": password});
        setup.post("/api/account/email", body, Some(&cookie)).await
    };
    let wrong = ask(new, "not the password").await;
    expect_error(wrong, StatusCode::FORBIDDEN, "wrong_password").await;
    let status = StatusCode::UNPROCESSABLE_ENTITY;
    expect_error(
        ask("nonsense", OTHER_PASSWORD).await,
        status,
        "validation_error",
    )
    .await;
    expect_error(
        ask(OTHER_EMAIL, OTHER_PASSWORD).await,
        status,
        "validation_error",
    )
    .await;
    assert!(setup.postbox.empty().is_empty());

    assert_eq!(
        ask(new, OTHER_PASSWORD).await.status(),
        StatusCode::NO_CONTENT
    );
    let token = setup.postbox.only_link(new, "new-email");
    login(&setup.app, OTHER_EMAIL, OTHER_PASSWORD).await;

    // It ends after an hour, and a new one takes its place.
    let body = json!({"token": token});
    setup.later(TimeDelta::hours(1));
    let late = setup.post("/api/links/email", body, Some(&cookie)).await;
    expect_error(late, StatusCode::GONE, "link_not_valid").await;
    assert_eq!(
        ask(new, OTHER_PASSWORD).await.status(),
        StatusCode::NO_CONTENT
    );
    let token = setup.postbox.only_link(new, "new-email");

    let to_old_address = setup.password_link(OTHER_EMAIL).await;

    // Whoever gets the letter by mistake cannot take the account over with it.
    let confirm = async |cookie| {
        let body = json!({"token": token});
        setup.post("/api/links/email", body, cookie).await
    };
    assert_eq!(confirm(None).await.status(), StatusCode::UNAUTHORIZED);
    let stranger = confirm(Some(&owner)).await;
    expect_error(stranger, StatusCode::GONE, "link_not_valid").await;

    let done = confirm(Some(&cookie)).await;
    assert_eq!(done.status(), StatusCode::OK);
    assert_eq!(json_body(done).await["email"], new);
    let notice = setup.postbox.empty();
    assert_eq!(notice.len(), 1);
    assert_eq!(notice[0].to(), OTHER_EMAIL);
    login(&setup.app, new, OTHER_PASSWORD).await;
    let old = try_login(&setup.app, OTHER_EMAIL, OTHER_PASSWORD).await;
    assert_eq!(old.status(), StatusCode::UNAUTHORIZED);
    let again = confirm(Some(&cookie)).await;
    expect_error(again, StatusCode::GONE, "link_not_valid").await;
    let body = json!({"token": invitation, "password": NEW_PASSWORD, "language": "en"});
    let invited = setup.post("/api/links/join", body, None).await;
    expect_error(invited, StatusCode::GONE, "link_not_valid").await;
    let body = json!({"token": to_old_address, "password": NEW_PASSWORD});
    let forgotten = setup.post("/api/links/password", body, None).await;
    expect_error(forgotten, StatusCode::GONE, "link_not_valid").await;
}

#[sqlx::test]
async fn an_address_that_somebody_has_gets_no_link_and_no_answer_says_so(pool: PgPool) {
    let setup = setup(pool).await;
    let cookie = other_cookie(&setup.app).await;
    let ask = |email: &str| {
        let body = json!({"email": email, "password": OTHER_PASSWORD});
        answer(setup.post("/api/account/email", body, Some(&cookie)))
    };
    // Both count for the day.
    let taken = ask(ADMIN_EMAIL).await;
    let free = ask("free@example.test").await;
    assert_eq!((taken.0, &taken.1, &taken.2), (free.0, &free.1, &free.2));
    assert_eq!(taken.0, StatusCode::NO_CONTENT);
    assert!(taken.3.as_secs_f64() >= 2.0 && free.3.as_secs_f64() >= 2.0);
    let token = setup.postbox.only_link("free@example.test", "new-email");
    assert_eq!(ask(ADMIN_EMAIL).await.0, StatusCode::NO_CONTENT);
    assert_eq!(ask(ADMIN_EMAIL).await.0, StatusCode::TOO_MANY_REQUESTS);

    // Somebody else was faster.
    sqlx::query("UPDATE accounts SET email = 'free@example.test' WHERE id = 1")
        .execute(&setup.pool)
        .await
        .unwrap();
    let body = json!({"token": token});
    let late = setup.post("/api/links/email", body, Some(&cookie)).await;
    expect_error(late, StatusCode::CONFLICT, "account_exists").await;
}

#[sqlx::test]
async fn other_devices_can_be_signed_out(pool: PgPool) {
    let setup = setup(pool).await;
    let owner = admin_cookie(&setup.app).await;
    let here = other_cookie(&setup.app).await;
    let elsewhere = other_cookie(&setup.app).await;
    let response = api(
        &setup.app,
        Method::POST,
        "/api/account/sign-out-others",
        None,
        Some(&here),
    )
    .await;
    assert_eq!(json_body(response).await, json!({"signedOut": 1}));
    assert!(is_signed_in(&setup.app, &here).await);
    assert!(!is_signed_in(&setup.app, &elsewhere).await);
    assert!(is_signed_in(&setup.app, &owner).await);
}

#[sqlx::test]
async fn a_deleted_account_leaves_nothing_behind(pool: PgPool) {
    let setup = setup(pool).await;
    let owner = admin_cookie(&setup.app).await;
    let cookie = other_cookie(&setup.app).await;
    for cookie in [&owner, &cookie] {
        let book = create_book(&setup.app, cookie, "Månebok").await["id"].as_i64();
        create_reading(&setup.app, cookie, book.unwrap(), "2026-12-20", 3, 600).await;
    }
    setup.password_link(OTHER_EMAIL).await;
    let delete = async |cookie: &str, password: &str| {
        let body = json!({"password": password});
        setup.post("/api/account/delete", body, Some(cookie)).await
    };
    let wrong = delete(&cookie, "not the password").await;
    expect_error(wrong, StatusCode::FORBIDDEN, "wrong_password").await;
    let admin = delete(&owner, ADMIN_PASSWORD).await;
    expect_error(admin, StatusCode::CONFLICT, "admin_stays").await;
    assert_eq!(setup.count("accounts").await, 2);

    let done = delete(&cookie, OTHER_PASSWORD).await;
    assert_eq!(done.status(), StatusCode::NO_CONTENT);
    assert!(
        done.headers()[SET_COOKIE]
            .to_str()
            .unwrap()
            .contains("Max-Age=0")
    );
    assert!(!is_signed_in(&setup.app, &cookie).await);
    for (table, left) in [
        ("accounts", 1),
        ("submarine", 1),
        ("sessions", 1),
        ("books", 1),
        ("reading_records", 1),
        ("email_links", 0),
    ] {
        assert_eq!(setup.count(table).await, left, "{table}");
    }
    let named: i64 = sqlx::query_scalar("SELECT count(account_id) FROM sent_emails")
        .fetch_one(&setup.pool)
        .await
        .unwrap();
    assert_eq!(named, 0, "only that emails were sent");
    let notice = setup.postbox.empty();
    assert_eq!(notice.len(), 1);
    assert_eq!(notice[0].to(), OTHER_EMAIL);
    assert_eq!(notice[0].subject(), "Kontoen din i Skill Trail er slettet");
}

#[sqlx::test]
async fn the_link_stands_in_the_letter_and_only_its_hash_here(pool: PgPool) {
    let setup = setup(pool).await;
    send_invitation(&setup.state, GUEST, Language::En)
        .await
        .unwrap();
    let posted = setup.postbox.empty();
    let letter = &posted[0].letter;
    let (_, token) = posted[0].link().unwrap();
    assert_eq!(token.len(), 43, "256 bits");
    assert_eq!(posted[0].token, "made-up");
    assert_eq!(letter["to"], json!([GUEST]));
    assert_eq!(
        letter["from"],
        "Skill Trail <no-reply@mail.divanchyshyn.com>"
    );
    let link = format!("{ORIGIN}/#/join/{token}");
    for body in ["text", "html"] {
        assert!(letter[body].as_str().unwrap().contains(&link), "{body}");
    }
    let stored: String = sqlx::query_scalar("SELECT row_to_json(l)::text FROM email_links l")
        .fetch_one(&setup.pool)
        .await
        .unwrap();
    assert!(!stored.contains(&token));
}

#[sqlx::test]
async fn without_an_email_service_the_answer_says_so_to_everybody(pool: PgPool) {
    seed_admin(&pool).await;
    seed_other(&pool).await;
    let clock = TestClock::new(Utc.with_ymd_and_hms(2026, 12, 21, 12, 0, 0).unwrap());
    let app = app(state_with_mail(pool, clock, Mailer::none()), None);
    for email in [ADMIN_EMAIL, "nobody@example.test"] {
        let uri = "/api/auth/forgot-password";
        let response = api(&app, Method::POST, uri, Some(json!({"email": email})), None).await;
        expect_error(response, StatusCode::BAD_GATEWAY, "email_not_sent").await;
    }
    let cookie = admin_cookie(&app).await;
    for email in [OTHER_EMAIL, "free@example.test"] {
        let body = json!({"email": email, "password": ADMIN_PASSWORD});
        let uri = "/api/account/email";
        let response = api(&app, Method::POST, uri, Some(body), Some(&cookie)).await;
        expect_error(response, StatusCode::BAD_GATEWAY, "email_not_sent").await;
    }
}

#[sqlx::test]
async fn a_service_that_does_not_take_the_letter_is_noticed(pool: PgPool) {
    let setup = setup(pool).await;
    for status in [
        StatusCode::UNAUTHORIZED,
        StatusCode::UNPROCESSABLE_ENTITY,
        StatusCode::MOVED_PERMANENTLY,
        StatusCode::INTERNAL_SERVER_ERROR,
    ] {
        setup.postbox.answer_with(Some(status));
        assert!(
            send_invitation(&setup.state, GUEST, Language::Nb)
                .await
                .is_err(),
            "{status}"
        );
    }
    // What goes into the log says nothing about the letter.
    for (error, text) in [
        (MailError::Status(401), "it answered with status 401"),
        (MailError::Timeout, "it took too long"),
    ] {
        assert_eq!(error.to_string(), text);
    }
}
