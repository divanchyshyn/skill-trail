mod common;

use std::{
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::Duration,
};

use axum::{
    Router,
    extract::{Request, State},
    http::{
        Method, StatusCode,
        header::{CACHE_CONTROL, CONTENT_TYPE, LOCATION, USER_AGENT},
    },
    response::{IntoResponse, Response},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use common::{
    TestClock, admin_cookie, api, create_book, jpeg, json_body, seed_admin, test_app,
    test_app_with_library,
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use skill_trail::library::Library;
use sqlx::PgPool;

/// The one picture the library has lost.
const GONE: u8 = 9;

/// Stands in for the National Library. It answers from this computer, with made-up books.
#[derive(Clone, Default)]
struct FakeLibrary {
    /// What a phrase finds, and what loose words find.
    phrase: Vec<Value>,
    words: Vec<Value>,
    /// What is wrong with every answer, if anything is.
    trouble: Option<Trouble>,
    asked: Arc<Mutex<Vec<Asked>>>,
}

#[derive(Clone, Copy, PartialEq)]
enum Trouble {
    Down,
    Refused,
    Page,
    Redirect,
    TooLarge,
    Cut,
    Slow,
}

#[derive(Clone, Debug)]
struct Asked {
    path: String,
    query: Vec<(String, String)>,
    headers: Vec<String>,
}

impl FakeLibrary {
    fn finding(phrase: Vec<Value>, words: Vec<Value>) -> Self {
        Self {
            phrase,
            words,
            ..Self::default()
        }
    }

    fn with(trouble: Trouble) -> Self {
        Self {
            trouble: Some(trouble),
            ..Self::finding(vec![item("Bok", 1, json!(53))], vec![])
        }
    }

    async fn open(&self) -> Library {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address: SocketAddr = listener.local_addr().unwrap();
        let service = Router::new().fallback(answer).with_state(self.clone());
        tokio::spawn(async move { axum::serve(listener, service).await.unwrap() });
        Library::at(&format!("http://{address}"))
    }

    fn asked(&self) -> Vec<Asked> {
        self.asked.lock().unwrap().clone()
    }
}

async fn answer(State(library): State<FakeLibrary>, request: Request) -> Response {
    let query: Vec<(String, String)> = read_query(request.uri().query().unwrap_or(""));
    let path = request.uri().path().to_owned();
    let headers = request
        .headers()
        .iter()
        .map(|(name, value)| format!("{name}: {}", value.to_str().unwrap()))
        .collect();
    library.asked.lock().unwrap().push(Asked {
        path: path.clone(),
        query: query.clone(),
        headers,
    });
    let trouble = library.trouble;
    if trouble == Some(Trouble::Down) {
        return (StatusCode::INTERNAL_SERVER_ERROR, "{}").into_response();
    }
    if path == "/catalog/v1/items" {
        let question = &query.iter().find(|(name, _)| name == "q").unwrap().1;
        let items = if question.starts_with("title:\"") {
            &library.phrase
        } else {
            &library.words
        };
        let body = if items.is_empty() {
            json!({"page": {"totalElements": 0}})
        } else {
            json!({"_embedded": {"items": items}})
        };
        return (
            [(CONTENT_TYPE, "application/hal+json;charset=UTF-8")],
            body.to_string(),
        )
            .into_response();
    }
    let picture = [(CONTENT_TYPE, "image/jpeg")];
    let mark = path
        .split_once("_C")
        .and_then(|(_, rest)| rest.split('/').next()?.parse().ok())
        .unwrap_or(0);
    match trouble {
        None if mark == GONE => StatusCode::NOT_FOUND.into_response(),
        Some(Trouble::Refused) => (StatusCode::FORBIDDEN, "no").into_response(),
        Some(Trouble::Page) => ([(CONTENT_TYPE, "text/html")], jpeg(mark)).into_response(),
        Some(Trouble::Redirect) if !path.starts_with("/elsewhere") => {
            (StatusCode::FOUND, [(LOCATION, "/elsewhere/_C7/")]).into_response()
        }
        Some(Trouble::TooLarge) => (picture, vec![0xff; 200 * 1024]).into_response(),
        Some(Trouble::Cut) => (picture, jpeg(mark)[..12].to_vec()).into_response(),
        Some(Trouble::Slow) => {
            tokio::time::sleep(Duration::from_secs(60)).await;
            StatusCode::OK.into_response()
        }
        _ => (picture, jpeg(mark)).into_response(),
    }
}

/// Splits and decodes a query string.
fn read_query(query: &str) -> Vec<(String, String)> {
    let uri = format!("http://test.local/?{query}").parse().unwrap();
    axum::extract::Query::try_from_uri(&uri).unwrap().0
}

fn picture_name(mark: u8) -> String {
    format!("URN:NBN:no-nb_digibok_2020010100001_C{mark}")
}

fn item(title: &str, mark: u8, pages: Value) -> Value {
    json!({
        "metadata": {
            "title": title,
            "creators": ["Bru, Bo"],
            "pageCount": pages,
            "originInfo": {"issued": "19770101"}
        },
        // The real address is somewhere else than the fake. Only the name in it is used.
        "_links": {"thumbnail_large": {"href": format!(
            "https://www.nb.no/services/image/resolver/{}/full/0,200/0/native.jpg",
            picture_name(mark)
        )}}
    })
}

async fn search(app: &Router, cookie: &str, title: &str) -> Response {
    let body = Some(json!({"title": title}));
    api(app, Method::POST, "/api/covers/search", body, Some(cookie)).await
}

async fn choose(app: &Router, cookie: &str, book: &Value, body: Value) -> Response {
    let path = format!("/api/books/{}/cover", book["id"]);
    api(app, Method::PUT, &path, Some(body), Some(cookie)).await
}

async fn get(app: &Router, cookie: &str, path: &str) -> Response {
    api(app, Method::GET, path, None, Some(cookie)).await
}

async fn bytes(response: Response) -> Vec<u8> {
    let body = response.into_body().collect().await.unwrap();
    body.to_bytes().to_vec()
}

#[sqlx::test]
async fn a_search_offers_editions_and_sends_only_the_words_of_the_title(pool: PgPool) {
    seed_admin(&pool).await;
    let mut without_picture = item("Broer over fjorden", 5, json!(40));
    without_picture["_links"] = json!({});
    let fake = FakeLibrary::finding(
        vec![
            item("Broer over fjorden og andre fortellinger", 1, json!(120)),
            without_picture,
            item("Broer over fjorden", GONE, json!(50)),
            item("Broer over fjorden", 2, json!(null)),
        ],
        vec![],
    );
    let app = test_app_with_library(pool, TestClock::default_test(), fake.open().await);
    let cookie = admin_cookie(&app).await;

    let response = search(&app, &cookie, "  Broer: over «fjorden»! ").await;
    assert_eq!(response.status(), StatusCode::OK);
    let preview = |mark| format!("data:image/jpeg;base64,{}", STANDARD.encode(jpeg(mark)));
    assert_eq!(
        json_body(response).await,
        json!({"editions": [
            {
                "picture": picture_name(2), "title": "Broer over fjorden", "author": "Bru, Bo",
                "year": "1977", "pages": null, "preview": preview(2)
            },
            {
                "picture": picture_name(1), "title": "Broer over fjorden og andre fortellinger",
                "author": "Bru, Bo", "year": "1977", "pages": 120, "preview": preview(1)
            }
        ]})
    );

    let asked = fake.asked();
    assert_eq!(asked.len(), 4);
    let pair = |name: &str, value: &str| (name.to_owned(), value.to_owned());
    assert_eq!(
        asked[0].query,
        [
            pair("q", "title:\"broer over fjorden\""),
            pair("filter", "mediatype:bøker"),
            pair("filter", "digital:Ja"),
            pair("size", "20"),
        ]
    );
    let small_picture = |mark| {
        format!(
            "/services/image/resolver/{}/full/0,200/0/native.jpg",
            picture_name(mark)
        )
    };
    let mut pictures: Vec<_> = asked[1..].iter().map(|request| &request.path).collect();
    pictures.sort();
    assert_eq!(
        pictures,
        [&small_picture(1), &small_picture(2), &small_picture(GONE)]
    );
    for request in &asked {
        for header in &request.headers {
            let name = header.split(':').next().unwrap();
            assert!(
                ["host", "accept", "accept-encoding", "user-agent"].contains(&name),
                "{header}"
            );
        }
        let agent = format!("{USER_AGENT}: book-cover-search");
        assert!(request.headers.contains(&agent), "{:?}", request.headers);
    }
}

#[sqlx::test]
async fn a_title_nobody_knows_gives_similar_ones_or_nothing(pool: PgPool) {
    seed_admin(&pool).await;
    let similar = vec![
        item("Hunden", 1, json!(30)),
        item("Gamle broer over fjorden", 2, json!(48)),
    ];
    let fake = FakeLibrary::finding(vec![], similar);
    let app = test_app_with_library(pool, TestClock::default_test(), fake.open().await);
    let cookie = admin_cookie(&app).await;

    let found = json_body(search(&app, &cookie, "Broer og fjorden").await).await;
    assert_eq!(found["editions"].as_array().unwrap().len(), 1);
    assert_eq!(found["editions"][0]["title"], "Gamle broer over fjorden");
    assert_eq!(fake.asked()[1].query[0].1, "title:(broer og fjorden)");

    let nothing = search(&app, &cookie, "Helt ukjent").await;
    assert_eq!(nothing.status(), StatusCode::OK);
    assert_eq!(json_body(nothing).await, json!({"editions": []}));

    // There is nothing in this title to search for, so nobody is asked.
    let before = fake.asked().len();
    let signs = search(&app, &cookie, "?!").await;
    assert_eq!(json_body(signs).await, json!({"editions": []}));
    assert_eq!(fake.asked().len(), before);
}

#[sqlx::test]
async fn a_library_that_does_not_answer_never_stops_the_books(pool: PgPool) {
    seed_admin(&pool).await;
    let clock = TestClock::default_test;
    let nobody = {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        Library::at(&format!("http://{}", listener.local_addr().unwrap()))
    };
    let down = FakeLibrary::with(Trouble::Down).open().await;
    let apps = [
        test_app(pool.clone(), clock()),
        test_app_with_library(pool.clone(), clock(), nobody),
        test_app_with_library(pool.clone(), clock(), down),
    ];
    for (number, app) in apps.iter().enumerate() {
        let cookie = admin_cookie(app).await;
        let book = create_book(app, &cookie, &format!("Bok {number}")).await;
        let body = json!({"picture": picture_name(1), "pages": null});
        for response in [
            search(app, &cookie, "Bok").await,
            choose(app, &cookie, &book, body).await,
        ] {
            assert_eq!(response.status(), StatusCode::BAD_GATEWAY);
            let error = json_body(response).await;
            assert_eq!(error["error"]["code"], "library_unavailable");
        }
    }
    let covers: i64 = sqlx::query_scalar("SELECT count(*) FROM book_covers")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(covers, 0);
}

#[sqlx::test]
async fn a_chosen_cover_is_kept_here_until_it_is_changed_or_removed(pool: PgPool) {
    seed_admin(&pool).await;
    let fake = FakeLibrary::default();
    let app = test_app_with_library(pool, TestClock::default_test(), fake.open().await);
    let cookie = admin_cookie(&app).await;
    let book = create_book(&app, &cookie, "Broer").await;
    let other = create_book(&app, &cookie, "Uten bilde").await;
    assert_eq!(
        (&book["cover"], &book["pages"]),
        (&json!(null), &json!(null))
    );

    let body = json!({"picture": picture_name(1), "pages": 53});
    let chosen = choose(&app, &cookie, &book, body.clone()).await;
    assert_eq!(chosen.status(), StatusCode::OK);
    let chosen = json_body(chosen).await;
    assert_eq!(chosen["title"], "Broer");
    assert_eq!(chosen["pages"], 53);
    let address = chosen["cover"].as_str().unwrap().to_owned();
    let (path, version) = address.split_once("?v=").unwrap();
    assert_eq!(path, format!("/api/books/{}/cover", book["id"]));
    assert_eq!(version.len(), 16);
    let listed = json_body(get(&app, &cookie, "/api/books").await).await;
    assert_eq!(listed, json!([chosen, other]));

    let shown = get(&app, &cookie, &address).await;
    assert_eq!(shown.status(), StatusCode::OK);
    assert_eq!(shown.headers()[CONTENT_TYPE], "image/jpeg");
    assert_eq!(
        shown.headers()[CACHE_CONTROL],
        "private, max-age=31536000, immutable"
    );
    assert_eq!(shown.headers()["x-content-type-options"], "nosniff");
    assert_eq!(bytes(shown).await, jpeg(1));
    // Only the address of this very picture may be kept for good.
    for unversioned in [path.to_owned(), format!("{path}?v=0123456789abcdef")] {
        let shown = get(&app, &cookie, &unversioned).await;
        assert_eq!(shown.headers()[CACHE_CONTROL], "no-store");
    }
    // Showing it asks nobody: the picture was fetched once.
    assert_eq!(fake.asked().len(), 1);

    // Other changes to the book leave the cover alone.
    let path = format!("/api/books/{}", book["id"]);
    let body = Some(json!({"title": "Broer og tunneler"}));
    let renamed = api(&app, Method::PATCH, &path, body, Some(&cookie)).await;
    assert_eq!(json_body(renamed).await["cover"], address);
    let body = Some(json!({"finishedOn": "2026-12-20"}));
    let finish = format!("{path}/finish");
    let finished = api(&app, Method::PUT, &finish, body, Some(&cookie)).await;
    assert_eq!(json_body(finished).await["cover"], address);
    let opened = api(&app, Method::DELETE, &finish, None, Some(&cookie)).await;
    assert_eq!(json_body(opened).await["pages"], 53);

    let body = json!({"picture": picture_name(2), "pages": null});
    let changed = json_body(choose(&app, &cookie, &book, body).await).await;
    assert_ne!(changed["cover"], address);
    assert!(changed["pages"].is_null());
    let shown = get(&app, &cookie, changed["cover"].as_str().unwrap()).await;
    assert_eq!(bytes(shown).await, jpeg(2));

    // Removing it twice is as good as once.
    for _ in 0..2 {
        let cover = format!("{path}/cover");
        let removed = api(&app, Method::DELETE, &cover, None, Some(&cookie)).await;
        assert_eq!(removed.status(), StatusCode::OK);
        assert!(json_body(removed).await["cover"].is_null());
        let gone = get(&app, &cookie, &cover).await;
        assert_eq!(gone.status(), StatusCode::NOT_FOUND);
        assert_eq!(gone.headers()[CACHE_CONTROL], "no-store");
    }
}

#[sqlx::test]
async fn a_picture_that_is_not_what_it_should_be_is_not_kept(pool: PgPool) {
    seed_admin(&pool).await;
    let mut tries = tokio::task::JoinSet::new();
    for (number, trouble) in [
        Trouble::Refused,
        Trouble::Page,
        Trouble::Redirect,
        Trouble::TooLarge,
        Trouble::Cut,
        Trouble::Slow,
    ]
    .into_iter()
    .enumerate()
    {
        let pool = pool.clone();
        tries.spawn(async move {
            let fake = FakeLibrary::with(trouble);
            let app = test_app_with_library(pool, TestClock::default_test(), fake.open().await);
            let cookie = admin_cookie(&app).await;
            let book = create_book(&app, &cookie, &format!("Bok {number}")).await;

            // The only hit is no good, which is not the same as finding nothing.
            let found = search(&app, &cookie, "Bok").await;
            assert_eq!(found.status(), StatusCode::BAD_GATEWAY);
            let body = json!({"picture": picture_name(1), "pages": 53});
            let refused = choose(&app, &cookie, &book, body).await;
            assert_eq!(refused.status(), StatusCode::BAD_GATEWAY);
            let elsewhere = |asked: &Asked| asked.path.starts_with("/elsewhere");
            assert!(!fake.asked().iter().any(elsewhere), "followed a redirect");
        });
    }
    while let Some(result) = tries.join_next().await {
        result.unwrap();
    }
    let covers: i64 = sqlx::query_scalar("SELECT count(*) FROM book_covers")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(covers, 0);
}

#[sqlx::test]
async fn wrong_requests_reach_neither_the_library_nor_the_books(pool: PgPool) {
    seed_admin(&pool).await;
    let fake = FakeLibrary::default();
    let app = test_app_with_library(pool, TestClock::default_test(), fake.open().await);
    let cookie = admin_cookie(&app).await;
    let book = create_book(&app, &cookie, "Broer").await;

    for body in [
        json!({"picture": "https://example.com/a.jpg", "pages": null}),
        json!({"picture": "URN:NBN:no-nb_a/../../b", "pages": null}),
        json!({"picture": picture_name(1), "pages": 0}),
        json!({"picture": picture_name(1), "pages": 1_000_000}),
        json!({"picture": picture_name(1)}),
        json!({"pages": 53}),
        json!({"picture": picture_name(1), "pages": null, "url": "https://example.com"}),
    ] {
        let refused = choose(&app, &cookie, &book, body.clone()).await;
        assert_eq!(refused.status(), StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    }
    let empty = search(&app, &cookie, " ").await;
    assert_eq!(empty.status(), StatusCode::UNPROCESSABLE_ENTITY);

    let body = json!({"picture": picture_name(1), "pages": null});
    let missing = choose(&app, &cookie, &json!({"id": 999}), body.clone()).await;
    assert_eq!(missing.status(), StatusCode::NOT_FOUND);
    assert_eq!(json_body(missing).await["error"]["code"], "book_not_found");
    let path = "/api/books/999/cover";
    let missing = api(&app, Method::DELETE, path, None, Some(&cookie)).await;
    assert_eq!(missing.status(), StatusCode::NOT_FOUND);

    // Everything here is behind the password.
    let path = format!("/api/books/{}/cover", book["id"]);
    let title = json!({"title": "Broer"});
    for (method, path, body) in [
        (Method::GET, path.as_str(), None),
        (Method::PUT, path.as_str(), Some(body)),
        (Method::DELETE, path.as_str(), None),
        (Method::POST, "/api/covers/search", Some(title)),
    ] {
        let response = api(&app, method, path, body, None).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "{path}");
    }
    assert!(fake.asked().is_empty());
}
