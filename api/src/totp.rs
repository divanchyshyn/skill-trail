//! The six digits that an authenticator app shows (RFC 6238). The app and the
//! server share a secret, and make a number from it and the time.

use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use rand::RngCore;
use sha1::Sha1;

/// Every authenticator app uses these numbers unless it is told otherwise, and
/// some of them do not listen.
const SECONDS_A_STEP: i64 = 30;
const SECRET_LENGTH: usize = 20;

pub fn new_secret() -> [u8; SECRET_LENGTH] {
    let mut secret = [0; SECRET_LENGTH];
    rand::rngs::OsRng.fill_bytes(&mut secret);
    secret
}

/// The secret in letters that can be typed (RFC 4648, Base32).
pub fn in_letters(secret: &[u8]) -> String {
    const LETTERS: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    secret
        .chunks(5)
        .flat_map(|five| {
            let bits = five
                .iter()
                .fold(0_u64, |bits, byte| bits << 8 | u64::from(*byte))
                << (8 * (5 - five.len()));
            let letters = (five.len() * 8).div_ceil(5);
            (0..letters).map(move |place| {
                let letter = bits >> (35 - 5 * place) & 31;
                char::from(LETTERS[letter as usize])
            })
        })
        .collect()
}

/// Opens the authenticator app on a phone and fills everything in.
pub fn setup_link(secret: &[u8], email: &str) -> String {
    let account: String = email
        .bytes()
        .map(|byte| match byte {
            b'a'..=b'z' | b'0'..=b'9' | b'.' | b'-' | b'_' => char::from(byte).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect();
    format!(
        "otpauth://totp/Skill%20Trail:{account}?secret={}&issuer=Skill%20Trail",
        in_letters(secret)
    )
}

fn step_at(now: DateTime<Utc>) -> i64 {
    now.timestamp().div_euclid(SECONDS_A_STEP)
}

fn number(secret: &[u8], step: i64) -> u32 {
    let mut mac = <Hmac<Sha1> as Mac>::new_from_slice(secret).expect("a secret of any length");
    mac.update(&step.to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let start = usize::from(digest[19] & 15);
    let four = [0, 1, 2, 3].map(|place| digest[start + place]);
    (u32::from_be_bytes(four) & 0x7fff_ffff) % 1_000_000
}

/// What the app shows at that time.
pub fn code_at(secret: &[u8], now: DateTime<Utc>) -> String {
    format!("{:06}", number(secret, step_at(now)))
}

/// The half minute that a code belongs to. The one before and the one after are
/// fine too: typing takes a moment, and the clock of a phone can be a bit wrong.
pub fn step_of(code: &str, secret: &[u8], now: DateTime<Utc>) -> Option<i64> {
    let digits: String = code.split_whitespace().collect();
    if digits.len() != 6 || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let code: u32 = digits.parse().ok()?;
    let current = step_at(now);
    [current, current - 1, current + 1]
        .into_iter()
        .find(|step| number(secret, *step) == code)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The one from the examples in RFC 6238.
    const SECRET: &[u8; 20] = b"12345678901234567890";

    fn at(seconds: i64) -> DateTime<Utc> {
        DateTime::from_timestamp(seconds, 0).unwrap()
    }

    #[test]
    fn shows_the_numbers_from_the_standard() {
        for (seconds, code) in [
            (59, "287082"),
            (1_111_111_109, "081804"),
            (1_111_111_111, "050471"),
            (1_234_567_890, "005924"),
            (2_000_000_000, "279037"),
            (20_000_000_000, "353130"),
        ] {
            assert_eq!(code_at(SECRET, at(seconds)), code);
            assert_eq!(
                step_of(code, SECRET, at(seconds)),
                Some(seconds / SECONDS_A_STEP)
            );
        }
    }

    #[test]
    fn a_code_is_good_for_a_moment_before_and_after() {
        let now = at(1_234_567_890);
        let good =
            |seconds: i64| step_of(&code_at(SECRET, at(1_234_567_890 + seconds)), SECRET, now);
        assert_eq!(good(-30), Some(41_152_262));
        assert_eq!(good(0), Some(41_152_263));
        assert_eq!(good(30), Some(41_152_264));
        assert_eq!(good(-60), None);
        assert_eq!(good(60), None);
        assert_eq!(good(3600), None);
    }

    #[test]
    fn only_six_digits_are_a_code() {
        let now = at(1_234_567_890);
        assert!(step_of(" 005 924 ", SECRET, now).is_some());
        for bad in [
            "",
            "5924",
            "05924",
            "0005924",
            "+05924",
            "00592a",
            "００５９２４",
        ] {
            assert_eq!(step_of(bad, SECRET, now), None, "{bad}");
        }
        assert_eq!(step_of("005924", b"another secret", now), None);
    }

    #[test]
    fn writes_the_secret_in_letters() {
        for (bytes, letters) in [
            ("", ""),
            ("f", "MY"),
            ("fo", "MZXQ"),
            ("foo", "MZXW6"),
            ("foob", "MZXW6YQ"),
            ("fooba", "MZXW6YTB"),
            ("foobar", "MZXW6YTBOI"),
        ] {
            assert_eq!(in_letters(bytes.as_bytes()), letters);
        }
        assert_eq!(
            setup_link(SECRET, "a+b&c@example.test"),
            "otpauth://totp/Skill%20Trail:a%2Bb%26c%40example.test\
             ?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Skill%20Trail"
        );
        assert_ne!(new_secret(), new_secret());
    }
}
