mod common;

use axum::http::{Method, StatusCode};
use common::{
    TestClock, adult_cookie, api, api_with_origin, child_cookie, json_body, login, seed_accounts,
    test_app,
};
use serde_json::json;
use sqlx::PgPool;

#[sqlx::test]
async fn adult_can_change_the_child_display_name_and_the_child_stays_read_only(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let child = child_cookie(&app).await;

    for (method, body) in [
        (Method::GET, None),
        (Method::PATCH, Some(json!({"displayName": "Ikke tillatt"}))),
    ] {
        let signed_out = api(
            &app,
            method.clone(),
            "/api/child-profile",
            body.clone(),
            None,
        )
        .await;
        assert_eq!(signed_out.status(), StatusCode::UNAUTHORIZED, "{method}");
        let forbidden = api(
            &app,
            method.clone(),
            "/api/child-profile",
            body,
            Some(&child),
        )
        .await;
        assert_eq!(forbidden.status(), StatusCode::FORBIDDEN, "{method}");
        assert_eq!(json_body(forbidden).await["error"]["code"], "forbidden");
    }
    for body in [json!({"displayName": 42}), json!({})] {
        let signed_out = api(
            &app,
            Method::PATCH,
            "/api/child-profile",
            Some(body.clone()),
            None,
        )
        .await;
        assert_eq!(signed_out.status(), StatusCode::UNAUTHORIZED);
        let forbidden = api(
            &app,
            Method::PATCH,
            "/api/child-profile",
            Some(body),
            Some(&child),
        )
        .await;
        assert_eq!(forbidden.status(), StatusCode::FORBIDDEN);
    }

    let initial = api(&app, Method::GET, "/api/child-profile", None, Some(&adult)).await;
    assert_eq!(initial.status(), StatusCode::OK);
    assert_eq!(
        json_body(initial).await,
        json!({"displayName": "Testleser"})
    );
    let untrusted_origin = api_with_origin(
        &app,
        Method::PATCH,
        "/api/child-profile",
        Some(json!({"displayName": "Ikke tillatt"})),
        Some(&adult),
        None,
    )
    .await;
    assert_eq!(untrusted_origin.status(), StatusCode::FORBIDDEN);
    assert_eq!(
        json_body(untrusted_origin).await["error"]["code"],
        "forbidden_origin"
    );

    let child_before: (String, Option<String>) =
        sqlx::query_as("SELECT password_hash, language FROM accounts WHERE role = 'child'")
            .fetch_one(&pool)
            .await
            .unwrap();

    let changed = api(
        &app,
        Method::PATCH,
        "/api/child-profile",
        Some(json!({"displayName": "  Lise  "})),
        Some(&adult),
    )
    .await;
    assert_eq!(changed.status(), StatusCode::OK);
    assert_eq!(json_body(changed).await, json!({"displayName": "Lise"}));
    assert_eq!(
        json_body(api(&app, Method::GET, "/api/child-profile", None, Some(&adult)).await).await,
        json!({"displayName": "Lise"})
    );

    let child_me = api(&app, Method::GET, "/api/auth/me", None, Some(&child)).await;
    assert_eq!(child_me.status(), StatusCode::OK);
    let child_me = json_body(child_me).await;
    assert_eq!(child_me["role"], "child");
    assert_eq!(child_me["displayName"], "Lise");
    assert_eq!(child_me["language"], "nb");

    let child_after: (String, Option<String>) =
        sqlx::query_as("SELECT password_hash, language FROM accounts WHERE role = 'child'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(
        child_after, child_before,
        "name change must touch nothing else"
    );
    let old_name_rows: i64 =
        sqlx::query_scalar("SELECT count(*) FROM accounts WHERE display_name = 'Testleser'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(old_name_rows, 0, "the previous display name is overwritten");
    let adult_me =
        json_body(api(&app, Method::GET, "/api/auth/me", None, Some(&adult)).await).await;
    assert_eq!(adult_me["displayName"], "Grown-up");

    let relogin = login(&app, "child", common::CHILD_PASSWORD).await.unwrap();
    let relogin_name =
        json_body(api(&app, Method::GET, "/api/auth/me", None, Some(&relogin)).await).await;
    assert_eq!(relogin_name["displayName"], "Lise");
}

#[sqlx::test]
async fn child_name_validation_preserves_the_current_name(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool, TestClock::default_test());
    let adult = adult_cookie(&app).await;
    let invalid = vec![
        String::new(),
        "   ".to_string(),
        "x".repeat(61),
        "🙂".repeat(61),
        "Line\nBreak".to_string(),
        "Tab\tName".to_string(),
    ];

    for name in invalid {
        let response = api(
            &app,
            Method::PATCH,
            "/api/child-profile",
            Some(json!({"displayName": name})),
            Some(&adult),
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(
            json_body(response).await["error"]["code"],
            "validation_error"
        );
    }
    for body in [
        json!({"displayName": "Lise", "role": "adult"}),
        json!({"displayName": 42}),
    ] {
        let response = api(
            &app,
            Method::PATCH,
            "/api/child-profile",
            Some(body),
            Some(&adult),
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    }

    let unchanged =
        json_body(api(&app, Method::GET, "/api/child-profile", None, Some(&adult)).await).await;
    assert_eq!(unchanged, json!({"displayName": "Testleser"}));

    let sixty_characters = "🙂".repeat(60);
    let accepted = api(
        &app,
        Method::PATCH,
        "/api/child-profile",
        Some(json!({"displayName": sixty_characters.clone()})),
        Some(&adult),
    )
    .await;
    assert_eq!(accepted.status(), StatusCode::OK);
    assert_eq!(
        json_body(accepted).await["displayName"].as_str(),
        Some(sixty_characters.as_str())
    );
}

#[sqlx::test]
async fn a_missing_child_profile_is_not_found(pool: PgPool) {
    seed_accounts(&pool).await;
    let app = test_app(pool.clone(), TestClock::default_test());
    let adult = adult_cookie(&app).await;
    sqlx::query("DELETE FROM accounts WHERE role = 'child'")
        .execute(&pool)
        .await
        .unwrap();

    let get = api(&app, Method::GET, "/api/child-profile", None, Some(&adult)).await;
    assert_eq!(get.status(), StatusCode::NOT_FOUND);
    let patch = api(
        &app,
        Method::PATCH,
        "/api/child-profile",
        Some(json!({"displayName": "Lise"})),
        Some(&adult),
    )
    .await;
    assert_eq!(patch.status(), StatusCode::NOT_FOUND);
}
