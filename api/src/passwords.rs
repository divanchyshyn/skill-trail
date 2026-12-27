//! What a password has to be like, and how it is kept.

use std::{
    collections::HashSet,
    sync::{Arc, LazyLock},
};

use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng},
};
use tokio::{sync::Semaphore, task::spawn_blocking};

use crate::error::ApiError;

/// Only a password protects an account, so it has to be long. A few words are enough.
pub const SHORTEST: usize = 15;
const LONGEST: usize = 256;

/// Checking one password takes 19 MB of memory for a moment. Twenty at the same
/// time, which is what one instance accepts, would not fit.
const CHECKS_AT_ONCE: usize = 2;

/// Words that everybody tries first, with some digits or signs around them.
const WORDS: &[&str] = &[
    "abcdef",
    "admin",
    "administrator",
    "changeme",
    "iloveyou",
    "jegelskerdeg",
    "letmein",
    "passord",
    "password",
    "qazwsxedc",
    "qazwsxedcrfvtgbyhnujmikolp",
    "qwerty",
    "qwertyuiop",
    "qwertyuiopå",
    "qwertyuiopasdfgh",
    "qwertyuiopasdfghjkl",
    "qwertyuiopasdfghjklzxcvbnm",
    "qwertyuiopåasdfghjkløæzxcvbnm",
    "skilltrail",
    "thisisapassword",
    "thisismypassword",
    "trustno",
    "velkommen",
    "welcome",
    "zxcvbnm",
    "zxcvbnmasdfghjklqwertyuiop",
];

/// Well-known ones that are mixed in another way.
const WELL_KNOWN: &[&str] = &[
    "1q2w3e4r5t6y7u8i9o0p",
    "1qaz2wsx3edc4rfv",
    "1qaz2wsx3edc4rfv5tgb",
    "1qazxsw23edcvfr4",
    "correct horse battery staple",
    "correct-horse-battery-staple",
    "correcthorsebatterystaple",
    "iloveyousomuch123",
    "q1w2e3r4t5y6u7i8o9p0",
];

/// Any few words have more different characters than this.
const FEWEST_DIFFERENT: usize = 5;

#[derive(Debug, PartialEq, Eq)]
pub enum BadPassword {
    Length,
    WellKnown,
}

impl std::fmt::Display for BadPassword {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Length => write!(
                formatter,
                "Passwords must contain {SHORTEST} to {LONGEST} characters. A few words are enough."
            ),
            Self::WellKnown => write!(formatter, "That password is too easy to guess."),
        }
    }
}

impl std::error::Error for BadPassword {}

/// For a new password. An old one is never checked again, only compared.
pub fn validate(password: &str, email: &str) -> Result<(), BadPassword> {
    if !(SHORTEST..=LONGEST).contains(&password.chars().count()) {
        return Err(BadPassword::Length);
    }
    let lower = password.to_lowercase();
    let characters: Vec<char> = lower.chars().collect();
    let different = characters.iter().collect::<HashSet<_>>().len();
    // What is left without the digits and signs before and after it.
    let core = lower.trim_matches(|character: char| !character.is_alphabetic());
    let core_characters: Vec<char> = core.chars().collect();
    if WELL_KNOWN.contains(&lower.trim())
        || WORDS.contains(&core)
        || (!email.is_empty() && lower.contains(email))
        || email.split('@').next() == Some(core)
        || different < FEWEST_DIFFERENT
        || repeats(&characters)
        || repeats(&core_characters)
        || counts(&characters)
    {
        return Err(BadPassword::WellKnown);
    }
    Ok(())
}

/// The same few characters over and over, such as `abcabcabcabcabc`.
fn repeats(password: &[char]) -> bool {
    (1..=password.len() / 2).any(|length| {
        password
            .iter()
            .zip(&password[length..])
            .all(|(one, next)| one == next)
    })
}

/// One after the other, up or down, such as `123456789012345`.
fn counts(password: &[char]) -> bool {
    [1, 9].iter().any(|step| {
        password.windows(2).all(|pair| {
            match (pair[0].to_digit(10), pair[1].to_digit(10)) {
                (Some(one), Some(next)) => (one + step) % 10 == next,
                // 9 back in digits is one down; the same for letters.
                _ if *step == 9 => u32::from(pair[1]) + 1 == u32::from(pair[0]),
                _ => u32::from(pair[0]) + 1 == u32::from(pair[1]),
            }
        })
    })
}

pub fn hash(password: &str) -> Result<String, argon2::password_hash::Error> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
}

fn matches(password_hash: &str, password: &str) -> bool {
    PasswordHash::new(password_hash).is_ok_and(|parsed| {
        Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok()
    })
}

/// Compared with when there is no account, so that this takes just as long.
static NOBODY: LazyLock<String> =
    LazyLock::new(|| hash("nobody has this password").expect("hash a fixed password"));

/// The slow work with passwords, a few at a time and away from the other requests.
pub struct PasswordDesk {
    places: Arc<Semaphore>,
}

impl Default for PasswordDesk {
    fn default() -> Self {
        Self {
            places: Arc::new(Semaphore::new(CHECKS_AT_ONCE)),
        }
    }
}

impl PasswordDesk {
    /// Without a hash the answer is no, after the same time.
    pub async fn check(
        &self,
        password_hash: Option<String>,
        password: String,
    ) -> Result<bool, ApiError> {
        self.work(move || {
            let nobody = NOBODY.as_str();
            let known = password_hash.is_some();
            matches(password_hash.as_deref().unwrap_or(nobody), &password) && known
        })
        .await
    }

    pub async fn hash(&self, password: String) -> Result<String, ApiError> {
        self.work(move || hash(&password)).await?.map_err(|error| {
            tracing::error!(%error, "a password could not be hashed");
            ApiError::internal()
        })
    }

    async fn work<T: Send + 'static>(
        &self,
        work: impl FnOnce() -> T + Send + 'static,
    ) -> Result<T, ApiError> {
        let place = Arc::clone(&self.places)
            .acquire_owned()
            .await
            .map_err(|_| ApiError::internal())?;
        // The work goes on when the visitor leaves, so it keeps its place until it is done.
        let work = move || {
            let _place = place;
            work()
        };
        spawn_blocking(work).await.map_err(|error| {
            tracing::error!(%error, "the work with a password stopped");
            ApiError::internal()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EMAIL: &str = "a.long.address@example.test";

    #[test]
    fn a_few_words_are_enough() {
        for good in [
            "blue herring sings",
            "fjorten grå måker",
            "🌊🐟🦀🐙🦑🐡🐠🐳🐋🦈🐚🪸🦐🦞🪼",
            "112358132134558",
            "passwordless living",
            "password of the seven seas",
            "493827165049382",
        ] {
            assert_eq!(validate(good, EMAIL), Ok(()), "{good}");
        }
        assert_eq!(
            validate(&"ab c".repeat(64), EMAIL),
            Err(BadPassword::WellKnown)
        );
        assert_eq!(
            validate(&format!("x{}", "ab c".repeat(64)), EMAIL),
            Err(BadPassword::Length)
        );
    }

    #[test]
    fn short_ones_are_refused_however_many_bytes_they_have() {
        for short in ["", "Tr0ub4dor&3", "fourteen chars", "ååååøøøøææææ"] {
            assert_eq!(validate(short, EMAIL), Err(BadPassword::Length), "{short}");
        }
    }

    #[test]
    fn what_everybody_tries_first_is_refused() {
        for bad in [
            "aaaaaaaaaaaaaaa",
            "passwordpassword",
            "123123123123123",
            "Abcabcabcabcabcab",
            "123456789012345",
            "987654321098765",
            "abcdefghijklmnop",
            "ponmlkjihgfedcba",
            "Password123456789",
            "Correct Horse Battery Staple",
            " qwertyuiopasdfgh",
            "A.Long.Address@example.test",
            "a.long.address@example.test1",
            "a.long.address12",
            "password1234567",
            "passord12345678",
            "qwertyuiop12345",
            "velkommen123456",
            "!!Welcome!!2026!!",
            "changemechangeme1",
            "letmeinletmein123",
            "aaaaaaaaaaaaaab",
            "121212112211221",
        ] {
            assert_eq!(validate(bad, EMAIL), Err(BadPassword::WellKnown), "{bad}");
        }
    }

    #[test]
    fn the_well_known_ones_would_otherwise_be_long_enough() {
        for known in WELL_KNOWN {
            assert!(known.chars().count() >= SHORTEST, "{known} is not needed");
            assert_eq!(*known, known.to_lowercase());
        }
        for word in WORDS {
            assert_eq!(*word, word.to_lowercase());
            assert!(word.chars().all(char::is_alphabetic), "{word} is never met");
        }
    }

    #[tokio::test]
    async fn only_the_right_password_of_an_account_matches() {
        let desk = PasswordDesk::default();
        let stored = hash("blue herring sings").unwrap();
        assert!(stored.starts_with("$argon2id$"));
        let check = async |hash: Option<&str>, password: &str| {
            desk.check(hash.map(str::to_owned), password.to_owned())
                .await
                .unwrap()
        };
        assert!(check(Some(&stored), "blue herring sings").await);
        assert!(!check(Some(&stored), "Blue herring sings").await);
        assert!(!check(Some("damaged"), "blue herring sings").await);
        assert!(!check(None, "nobody has this password").await);
    }
}
