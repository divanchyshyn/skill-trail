mod common;

use axum::{
    Router,
    http::{Method, StatusCode},
    response::Response,
};
use common::{
    TestClock, api, app_cookie, create_book, create_reading, json_body, seed_access, test_app,
    waits_for_a_lock,
};
use serde_json::{Value, json};
use sqlx::PgPool;

struct Setup {
    app: Router,
    cookie: String,
    book: i64,
}

async fn setup(pool: &PgPool) -> Setup {
    seed_access(pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let cookie = app_cookie(&app).await;
    let book = create_book(&app, &cookie, "Månebok").await["id"]
        .as_i64()
        .unwrap();
    Setup { app, cookie, book }
}

impl Setup {
    async fn read(&self, pages: i32) -> i64 {
        let response = create_reading(
            &self.app,
            &self.cookie,
            self.book,
            "2026-12-21",
            pages,
            pages * 60,
        )
        .await;
        assert_eq!(response.status(), StatusCode::CREATED);
        json_body(response).await["id"].as_i64().unwrap()
    }

    async fn submarine(&self) -> Value {
        let response = api(
            &self.app,
            Method::GET,
            "/api/progress",
            None,
            Some(&self.cookie),
        )
        .await;
        assert_eq!(response.status(), StatusCode::OK);
        json_body(response).await["submarine"].clone()
    }

    async fn choose(&self, part: &str) -> Response {
        let body = Some(json!({"part": part}));
        let path = "/api/submarine/parts";
        api(&self.app, Method::POST, path, body, Some(&self.cookie)).await
    }

    async fn rename(&self, body: Value) -> Response {
        let path = "/api/submarine/name";
        api(&self.app, Method::PUT, path, Some(body), Some(&self.cookie)).await
    }
}

async fn assert_error(response: Response, status: StatusCode, code: &str) {
    assert_eq!(response.status(), status);
    assert_eq!(json_body(response).await["error"]["code"], code);
}

#[sqlx::test]
async fn ten_pages_open_a_choice_and_the_chosen_part_is_mounted(pool: PgPool) {
    let setup = setup(&pool).await;
    let untouched = json!({"name": null, "parts": [], "waiting": 0, "offer": []});
    assert_eq!(setup.submarine().await, untouched);

    setup.read(9).await;
    assert_eq!(setup.submarine().await, untouched);
    assert_error(
        setup.choose("light-bar").await,
        StatusCode::CONFLICT,
        "part_not_offered",
    )
    .await;

    setup.read(1).await;
    let first = setup.submarine().await;
    assert_eq!(first["waiting"], 1);
    assert_eq!(
        first["offer"],
        json!(["light-bar", "robot-arm", "yellow-paint"])
    );

    let chosen = setup.choose("robot-arm").await;
    assert_eq!(chosen.status(), StatusCode::OK);
    let chosen = json_body(chosen).await;
    assert_eq!(
        chosen,
        json!({"name": null, "parts": ["robot-arm"], "waiting": 0, "offer": []})
    );
    assert_eq!(setup.submarine().await, chosen);
}

#[sqlx::test]
async fn several_choices_come_one_after_another(pool: PgPool) {
    let setup = setup(&pool).await;
    setup.read(34).await;
    assert_eq!(setup.submarine().await["waiting"], 3);

    for (part, waiting, offer) in [
        (
            "yellow-paint",
            2,
            json!(["drone", "camera-mast", "tilt-thrusters"]),
        ),
        (
            "drone",
            1,
            json!(["laser-scanner", "bow-stripes", "main-propeller"]),
        ),
        ("bow-stripes", 0, json!([])),
    ] {
        let after = json_body(setup.choose(part).await).await;
        assert_eq!(after["waiting"], waiting);
        assert_eq!(after["offer"], offer);
    }
    assert_eq!(
        setup.submarine().await["parts"],
        json!(["yellow-paint", "drone", "bow-stripes"])
    );
}

#[sqlx::test]
async fn a_repeated_choice_uses_up_nothing(pool: PgPool) {
    let setup = setup(&pool).await;
    setup.read(20).await;
    let first = json_body(setup.choose("light-bar").await).await;
    let again = setup.choose("light-bar").await;
    assert_eq!(again.status(), StatusCode::OK);
    assert_eq!(json_body(again).await, first);
    assert_eq!(first["waiting"], 1);
}

#[sqlx::test]
async fn only_offered_parts_can_be_chosen(pool: PgPool) {
    let setup = setup(&pool).await;
    setup.read(20).await;

    for part in ["sonar", "drone"] {
        assert_error(
            setup.choose(part).await,
            StatusCode::CONFLICT,
            "part_not_offered",
        )
        .await;
    }
    for part in ["", "Light-Bar", "torpedo"] {
        assert_error(
            setup.choose(part).await,
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_error",
        )
        .await;
    }
    // Passed over, so it waits at the end of the queue.
    assert_eq!(setup.choose("light-bar").await.status(), StatusCode::OK);
    assert_error(
        setup.choose("robot-arm").await,
        StatusCode::CONFLICT,
        "part_not_offered",
    )
    .await;
    assert_eq!(setup.submarine().await["parts"], json!(["light-bar"]));
}

#[sqlx::test]
async fn a_part_stays_when_pages_are_corrected_or_deleted(pool: PgPool) {
    let setup = setup(&pool).await;
    let reading = setup.read(20).await;
    setup.choose("light-bar").await;
    setup.choose("drone").await;

    let corrected = api(
        &setup.app,
        Method::PATCH,
        &format!("/api/readings/{reading}"),
        Some(json!({
            "bookId": setup.book, "activityDate": "2026-12-21", "pages": 12, "activeSeconds": 600
        })),
        Some(&setup.cookie),
    )
    .await;
    assert_eq!(corrected.status(), StatusCode::OK);
    let both = json!({
        "name": null, "parts": ["light-bar", "drone"], "waiting": 0, "offer": []
    });
    assert_eq!(setup.submarine().await, both);

    let deleted = api(
        &setup.app,
        Method::DELETE,
        &format!("/api/readings/{reading}"),
        None,
        Some(&setup.cookie),
    )
    .await;
    assert_eq!(deleted.status(), StatusCode::NO_CONTENT);
    assert_eq!(setup.submarine().await, both);

    // The next choice comes at page 30, not ten pages after the correction.
    setup.read(29).await;
    assert_eq!(setup.submarine().await["waiting"], 0);
    setup.read(1).await;
    assert_eq!(setup.submarine().await["waiting"], 1);
}

#[sqlx::test]
async fn two_devices_cannot_use_the_same_choice(pool: PgPool) {
    let setup = setup(&pool).await;
    setup.read(10).await;

    // The other device's choice is on its way but not stored yet.
    let mut other_device = pool.begin().await.unwrap();
    sqlx::query("UPDATE submarine SET parts = ARRAY['light-bar']")
        .execute(&mut *other_device)
        .await
        .unwrap();
    let choosing = tokio::spawn(async move {
        let status = setup.choose("robot-arm").await.status();
        (setup, status)
    });
    assert!(
        waits_for_a_lock(&pool, &choosing).await,
        "a choice must not overlook the one before it"
    );
    other_device.commit().await.unwrap();

    let (setup, status) = choosing.await.unwrap();
    assert_eq!(status, StatusCode::CONFLICT);
    let after = setup.submarine().await;
    assert_eq!(after["parts"], json!(["light-bar"]));
    assert_eq!(after["waiting"], 0);
}

#[sqlx::test]
async fn the_submarine_gets_a_name_and_can_lose_it_again(pool: PgPool) {
    let setup = setup(&pool).await;
    let named = setup.rename(json!({"name": "  Havfruen "})).await;
    assert_eq!(named.status(), StatusCode::OK);
    assert_eq!(json_body(named).await["name"], "Havfruen");
    assert_eq!(setup.submarine().await["name"], "Havfruen");

    for body in [
        json!({"name": ""}),
        json!({"name": "   "}),
        json!({"name": "a".repeat(25)}),
        json!({"name": "To\nlinjer"}),
        json!({"name": 7}),
        json!({}),
        json!({"name": "Nautilus", "parts": []}),
    ] {
        assert_error(
            setup.rename(body).await,
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_error",
        )
        .await;
    }
    assert_eq!(setup.submarine().await["name"], "Havfruen");

    let unnamed = setup.rename(json!({"name": null})).await;
    assert_eq!(unnamed.status(), StatusCode::OK);
    assert!(setup.submarine().await["name"].is_null());
}

#[sqlx::test]
async fn the_submarine_needs_a_session(pool: PgPool) {
    seed_access(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    for (method, path, body) in [
        (
            Method::POST,
            "/api/submarine/parts",
            json!({"part": "drone"}),
        ),
        (
            Method::PUT,
            "/api/submarine/name",
            json!({"name": "Nautilus"}),
        ),
    ] {
        let response = api(&app, method, path, Some(body), None).await;
        assert_error(response, StatusCode::UNAUTHORIZED, "unauthorized").await;
    }
}

#[sqlx::test]
async fn the_database_repeats_the_important_rules(pool: PgPool) {
    for wrong in [
        "INSERT INTO submarine (id) VALUES (2)",
        "INSERT INTO submarine DEFAULT VALUES",
        "UPDATE submarine SET name = ''",
        "UPDATE submarine SET name = ' Havfruen'",
        "UPDATE submarine SET name = repeat('a', 25)",
        "UPDATE submarine SET parts = NULL",
        "UPDATE submarine SET parts = ARRAY['drone', NULL]",
    ] {
        assert!(sqlx::query(wrong).execute(&pool).await.is_err(), "{wrong}");
    }
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM submarine WHERE parts = '{}'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, 1);
}
