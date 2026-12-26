//! Covers from the open catalogue of the National Library of Norway.
//!
//! Only the words of a title are sent, never anything about the family. The
//! answers are strangers' data: pictures are fetched only from the library's
//! own address, and nothing it says decides where a request goes.

use std::{io, sync::Arc, time::Duration};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::task::JoinSet;
use ureq::{Agent, http::header::CONTENT_TYPE, tls::TlsConfig};

use crate::covers::{LARGEST_COVER, validate_cover, validate_page_count};

const CATALOGUE: &str = "https://api.nb.no";
const PICTURES: &str = "https://www.nb.no";
/// The whole request, with the answer. A search makes three in a row at most.
const TIMEOUT: Duration = Duration::from_secs(5);
const LARGEST_ANSWER: u64 = 1024 * 1024;
/// How many hits to look through, and how many of them to offer.
const HITS: &str = "20";
const MOST_EDITIONS: usize = 6;

/// Why there is no answer. It is logged, so it never quotes a title or an address.
#[derive(Debug, PartialEq, Eq)]
pub enum LibraryError {
    /// This server has no catalogue to ask.
    NotConnected,
    Status(u16),
    Timeout,
    Unreachable,
    Unusable(&'static str),
}

impl std::fmt::Display for LibraryError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotConnected => write!(formatter, "no catalogue is configured"),
            Self::Status(status) => write!(formatter, "it answered with status {status}"),
            Self::Timeout => write!(formatter, "it took too long"),
            Self::Unreachable => write!(formatter, "it cannot be reached"),
            Self::Unusable(what) => write!(formatter, "its answer cannot be used: {what}"),
        }
    }
}

impl From<ureq::Error> for LibraryError {
    fn from(error: ureq::Error) -> Self {
        match error {
            ureq::Error::StatusCode(status) => Self::Status(status),
            ureq::Error::Timeout(_) => Self::Timeout,
            ureq::Error::Io(error) if error.kind() == io::ErrorKind::TimedOut => Self::Timeout,
            ureq::Error::BodyExceedsLimit(_) => Self::Unusable("too large"),
            _ => Self::Unreachable,
        }
    }
}

/// The library's name for one picture. Everything else in its address is fixed.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(try_from = "String", into = "String")]
pub struct PictureId(String);

const PICTURE_PREFIX: &str = "URN:NBN:no-nb_";

impl TryFrom<String> for PictureId {
    type Error = &'static str;

    fn try_from(name: String) -> Result<Self, Self::Error> {
        let valid = name.strip_prefix(PICTURE_PREFIX).is_some_and(|rest| {
            (1..=80).contains(&rest.len())
                && rest
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
        });
        if valid {
            Ok(Self(name))
        } else {
            Err("That is not a picture from the library.")
        }
    }
}

impl From<PictureId> for String {
    fn from(id: PictureId) -> Self {
        id.0
    }
}

impl PictureId {
    /// Finds the name in a link such as `…/resolver/<name>/full/0,200/0/native.jpg`.
    fn from_link(link: &str) -> Option<Self> {
        let (_, rest) = link.split_once("/resolver/")?;
        Self::try_from(rest.split('/').next()?.to_owned()).ok()
    }
}

/// One printing of a book, with a picture to recognise it by.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Edition {
    pub picture: PictureId,
    pub title: String,
    pub author: Option<String>,
    pub year: Option<String>,
    pub pages: Option<i32>,
    /// The picture itself, in a `data:` address: the page may load nothing from other sites.
    pub preview: String,
}

/// An edition before its picture has been fetched.
#[derive(Clone, Debug)]
struct Hit {
    picture: PictureId,
    title: String,
    author: Option<String>,
    year: Option<String>,
    pages: Option<i32>,
}

#[derive(Clone)]
pub struct Library {
    /// Nobody to ask when there is none.
    connection: Option<Arc<Connection>>,
}

struct Connection {
    agent: Agent,
    catalogue: String,
    pictures: String,
}

impl Library {
    /// The real one.
    pub fn national() -> Self {
        Self::connect(CATALOGUE, PICTURES, true)
    }

    /// A stand-in on another address, for tests.
    pub fn at(origin: &str) -> Self {
        Self::connect(origin, origin, false)
    }

    /// Every search fails. This is what the server has unless it is given a library.
    pub fn none() -> Self {
        Self { connection: None }
    }

    fn connect(catalogue: &str, pictures: &str, https_only: bool) -> Self {
        // The one the database driver brings along. It is out of favour for lacking
        // post-quantum key exchange, which a search for a book title can do without;
        // the alternative is a second, much larger library written in C.
        #[expect(deprecated)]
        let cryptography = rustls::crypto::ring::default_provider();
        let tls = TlsConfig::builder()
            .unversioned_rustls_crypto_provider(Arc::new(cryptography))
            .build();
        let config = Agent::config_builder()
            .tls_config(tls)
            .https_only(https_only)
            .proxy(None)
            // The library answers directly. Anything else is not followed.
            .max_redirects(0)
            .max_redirects_will_error(false)
            .timeout_global(Some(TIMEOUT))
            .user_agent("book-cover-search")
            .build();
        Self {
            connection: Some(Arc::new(Connection {
                agent: Agent::new_with_config(config),
                catalogue: catalogue.trim_end_matches('/').to_owned(),
                pictures: pictures.trim_end_matches('/').to_owned(),
            })),
        }
    }

    /// Editions with this title that have a cover, the best first. There may be none.
    pub async fn editions(&self, title: &str) -> Result<Vec<Edition>, LibraryError> {
        let words = words(title);
        if words.is_empty() {
            return Ok(Vec::new());
        }
        let phrase = words.join(" ");
        let mut hits = self.search(format!("title:\"{phrase}\"")).await?;
        if hits.is_empty() {
            // Perhaps a word is spelled or ordered differently. This finds
            // anything with a word in common, so most of it has to go again.
            hits = self.search(format!("title:({phrase})")).await?;
            hits.retain(|hit| is_similar(&words, &hit.title));
        }
        // Books with exactly this title go before those that only contain it.
        hits.sort_by_key(|hit| self::words(&hit.title) != words);
        hits.truncate(MOST_EDITIONS);

        let mut pictures = JoinSet::new();
        for (place, hit) in hits.iter().enumerate() {
            let (library, id) = (self.clone(), hit.picture.clone());
            pictures.spawn(async move { (place, library.picture(&id).await) });
        }
        let mut found = Vec::new();
        let mut problem = None;
        while let Some(Ok((place, picture))) = pictures.join_next().await {
            match picture {
                Ok(picture) => found.push((place, picture)),
                // One without a usable picture is not worth showing.
                Err(error) => problem = Some(error),
            }
        }
        // When all of them fail, something is wrong at the library, not with the title.
        if let (true, Some(problem)) = (found.is_empty(), problem) {
            return Err(problem);
        }
        found.sort_by_key(|(place, _)| *place);
        Ok(found
            .into_iter()
            .map(|(place, picture)| {
                let hit = hits[place].clone();
                Edition {
                    picture: hit.picture,
                    title: hit.title,
                    author: hit.author,
                    year: hit.year,
                    pages: hit.pages,
                    preview: format!("data:image/jpeg;base64,{}", STANDARD.encode(picture)),
                }
            })
            .collect())
    }

    /// The library's small picture of a cover. Larger ones are not open for newer books.
    pub async fn picture(&self, id: &PictureId) -> Result<Vec<u8>, LibraryError> {
        let id = id.0.clone();
        self.ask(move |connection| {
            let mut response = connection
                .agent
                .get(format!(
                    "{}/services/image/resolver/{id}/full/0,200/0/native.jpg",
                    connection.pictures
                ))
                .call()?;
            expect_kind(&response, "image/jpeg")?;
            let image = response
                .body_mut()
                .with_config()
                .limit(LARGEST_COVER as u64)
                .read_to_vec()?;
            validate_cover(&image).map_err(LibraryError::Unusable)?;
            Ok(image)
        })
        .await
    }

    async fn search(&self, query: String) -> Result<Vec<Hit>, LibraryError> {
        self.ask(move |connection| {
            let mut response = connection
                .agent
                .get(format!("{}/catalog/v1/items", connection.catalogue))
                .query("q", &query)
                .query("filter", "mediatype:bøker")
                // Only these have been photographed.
                .query("filter", "digital:Ja")
                .query("size", HITS)
                .call()?;
            expect_kind(&response, "application/")?;
            let answer = response
                .body_mut()
                .with_config()
                .limit(LARGEST_ANSWER)
                .read_to_vec()?;
            let answer: Value =
                serde_json::from_slice(&answer).map_err(|_| LibraryError::Unusable("not JSON"))?;
            Ok(answer["_embedded"]["items"]
                .as_array()
                .map(|items| items.iter().filter_map(read_hit).collect())
                .unwrap_or_default())
        })
        .await
    }

    /// Runs one exchange on a thread that may wait.
    async fn ask<T: Send + 'static>(
        &self,
        exchange: impl FnOnce(&Connection) -> Result<T, LibraryError> + Send + 'static,
    ) -> Result<T, LibraryError> {
        let connection = self.connection.clone().ok_or(LibraryError::NotConnected)?;
        tokio::task::spawn_blocking(move || exchange(&connection))
            .await
            .unwrap_or(Err(LibraryError::Unreachable))
    }
}

/// A redirect is not an error to the HTTP client, but it is no answer either.
fn expect_kind(
    response: &ureq::http::Response<ureq::Body>,
    kind: &str,
) -> Result<(), LibraryError> {
    if response.status() != 200 {
        return Err(LibraryError::Status(response.status().as_u16()));
    }
    let as_expected = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with(kind));
    if as_expected {
        Ok(())
    } else {
        Err(LibraryError::Unusable("another kind of file"))
    }
}

/// Reads what is needed from one hit, or nothing when there is no title or picture.
fn read_hit(item: &Value) -> Option<Hit> {
    let metadata = &item["metadata"];
    let text = |value: &Value| {
        let text: String = value
            .as_str()?
            .chars()
            .filter(|character| !character.is_control())
            .take(200)
            .collect();
        (!text.trim().is_empty()).then(|| text.trim().to_owned())
    };
    let year = text(&metadata["originInfo"]["issued"]).and_then(|issued| {
        let year = issued.get(..4)?;
        year.bytes()
            .all(|byte| byte.is_ascii_digit())
            .then(|| year.to_owned())
    });
    let pages = metadata["pageCount"]
        .as_i64()
        .and_then(|pages| i32::try_from(pages).ok())
        // The catalogue writes 0 when it does not know.
        .filter(|pages| validate_page_count(Some(*pages)).is_ok());
    Some(Hit {
        picture: PictureId::from_link(item["_links"]["thumbnail_large"]["href"].as_str()?)?,
        title: text(&metadata["title"])?,
        author: text(&metadata["creators"][0]),
        year,
        pages,
    })
}

/// The words of a title in lower case. Leaves nothing that means something in a search.
fn words(title: &str) -> Vec<String> {
    title
        .split(|character: char| !character.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_lowercase)
        .collect()
}

/// At least half of the longer words are there.
fn is_similar(wanted: &[String], title: &str) -> bool {
    let found = words(title);
    let telling: Vec<_> = wanted
        .iter()
        .filter(|word| word.chars().count() > 3)
        .collect();
    let common = telling.iter().filter(|word| found.contains(word)).count();
    common > 0 && common * 2 >= telling.len()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_title_becomes_plain_words() {
        assert_eq!(
            words(" Fisk & skip: «Året 1905» (2. utg.)\" OR *"),
            ["fisk", "skip", "året", "1905", "2", "utg", "or"]
        );
        assert!(words("!? …").is_empty());
    }

    #[test]
    fn a_similar_title_shares_half_of_its_longer_words() {
        let wanted = words("Den store boka om broer og tunneler");
        assert!(is_similar(&wanted, "Store norske broer"));
        assert!(!is_similar(&wanted, "Den om og"));
        assert!(!is_similar(&wanted, "Broer"));
        // Only short words say too little to compare.
        assert!(!is_similar(&words("Ut på tur"), "På tur"));
    }

    #[test]
    fn a_picture_is_known_by_its_name_only() {
        let link = "https://www.nb.no/services/image/resolver/URN:NBN:no-nb_digibok_1_C1/full/0,200/0/native.jpg";
        assert_eq!(
            PictureId::from_link(link),
            Some(PictureId("URN:NBN:no-nb_digibok_1_C1".to_owned()))
        );
        for name in [
            "",
            "URN:NBN:no-nb_",
            "URN:NBN:no-nb_../../secret",
            "URN:NBN:no-nb_a?b",
            "URN:NBN:no-nb_a%2fb",
            "URN:NBN:no-nb_a b",
            "https://example.com/x.jpg",
        ] {
            assert!(PictureId::try_from(name.to_owned()).is_err(), "{name}");
        }
        assert_eq!(PictureId::from_link("https://example.com/x.jpg"), None);
    }

    #[test]
    fn a_hit_needs_a_title_and_a_picture_and_the_rest_may_be_missing() {
        let link =
            "https://www.nb.no/services/image/resolver/URN:NBN:no-nb_b_C1/full/0,200/0/native.jpg";
        let hit = read_hit(&json!({
            "metadata": {
                "title": " Boka om\u{7} broer ",
                "creators": ["Bru, Bo", "Elv, Eli"],
                "originInfo": {"issued": "19770101"},
                "pageCount": 53
            },
            "_links": {"thumbnail_large": {"href": link}}
        }))
        .unwrap();
        assert_eq!(hit.title, "Boka om broer");
        assert_eq!(hit.author.as_deref(), Some("Bru, Bo"));
        assert_eq!(hit.year.as_deref(), Some("1977"));
        assert_eq!(hit.pages, Some(53));

        let bare = read_hit(&json!({
            "metadata": {"title": "Bro", "pageCount": 0, "originInfo": {"issued": "[u.å.]"}},
            "_links": {"thumbnail_large": {"href": link}}
        }))
        .unwrap();
        assert_eq!((bare.author, bare.year, bare.pages), (None, None, None));

        assert!(read_hit(&json!({"metadata": {"title": "Bro"}, "_links": {}})).is_none());
        assert!(read_hit(&json!({"_links": {"thumbnail_large": {"href": link}}})).is_none());
        assert!(read_hit(&json!("tull")).is_none());
    }
}
