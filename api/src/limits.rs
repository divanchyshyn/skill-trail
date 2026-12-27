//! Slows down whoever asks too often.
//!
//! Everything is held in memory. That is enough, because there is never more than
//! one instance, and an instance that is asked all the time does not go to sleep.

use std::{
    collections::HashMap,
    convert::Infallible,
    hash::Hash,
    net::{IpAddr, Ipv6Addr},
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

use axum::{
    extract::FromRequestParts,
    http::{HeaderMap, request::Parts},
};

/// More than a stranger can fill before the first ones are forgotten again.
const MOST_KEYS: usize = 50_000;

/// So many at once, and after that one more each time `refill` has passed.
pub struct Allowance<K> {
    refill: Duration,
    burst: Duration,
    /// When each one will have everything back. Without an entry nothing is used up.
    full_again: Mutex<HashMap<K, Instant>>,
}

impl<K: Eq + Hash> Allowance<K> {
    pub fn new(burst: u32, refill: Duration) -> Self {
        Self {
            refill,
            burst: refill * burst,
            full_again: Mutex::new(HashMap::new()),
        }
    }

    /// Uses up one, or says how many seconds to wait for it.
    pub fn take(&self, key: K) -> Result<(), u64> {
        self.take_at(key, Instant::now())
    }

    fn take_at(&self, key: K, now: Instant) -> Result<(), u64> {
        let mut full_again = self.entries();
        if full_again.len() >= MOST_KEYS && !full_again.contains_key(&key) {
            full_again.retain(|_, at| *at > now);
            if full_again.len() >= MOST_KEYS {
                full_again.clear();
            }
        }
        let before = full_again.get(&key).map_or(now, |at| (*at).max(now));
        let after = before + self.refill;
        let used = after - now;
        if used > self.burst {
            return Err((used - self.burst).as_secs_f64().ceil().max(1.0) as u64);
        }
        full_again.insert(key, after);
        Ok(())
    }

    /// Takes back a use that turned out to be fine.
    pub fn give_back(&self, key: &K) {
        if let Some(at) = self.entries().get_mut(key) {
            *at = at.checked_sub(self.refill).unwrap_or(*at);
        }
    }

    fn entries(&self) -> MutexGuard<'_, HashMap<K, Instant>> {
        // The map is whole after every step, so a panic elsewhere does no harm to it.
        self.full_again
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }
}

/// Where a request comes from, as far as it can be told.
///
/// Google adds the address it sees at the end of `X-Forwarded-For`. Everything
/// before that is written by whoever sent the request and means nothing.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Client(Option<IpAddr>);

impl Client {
    pub fn from_headers(headers: &HeaderMap) -> Self {
        let address = headers
            .get_all("x-forwarded-for")
            .iter()
            .next_back()
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.rsplit(',').next())
            .and_then(|value| value.trim().parse::<IpAddr>().ok())
            .map(|address| match address.to_canonical() {
                // One household or phone has all addresses with the same first half.
                IpAddr::V6(address) => {
                    IpAddr::V6(Ipv6Addr::from_bits(address.to_bits() >> 64 << 64))
                }
                v4 => v4,
            });
        Self(address)
    }
}

impl<S: Send + Sync> FromRequestParts<S> for Client {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        Ok(Self::from_headers(&parts.headers))
    }
}

/// Wrong passwords. Whoever guesses is slowed down, and hardly anybody else is:
/// the limit for an account from everywhere together is wider and recovers ten
/// times as fast as one address can use it up. So it takes many addresses, all
/// the time, to keep the owner from signing in.
pub struct SignInLimits {
    client: Allowance<Client>,
    client_and_account: Allowance<(Client, String)>,
    account: Allowance<String>,
}

impl Default for SignInLimits {
    fn default() -> Self {
        Self {
            client: Allowance::new(30, Duration::from_secs(30)),
            client_and_account: Allowance::new(5, Duration::from_secs(60)),
            account: Allowance::new(100, Duration::from_secs(6)),
        }
    }
}

impl SignInLimits {
    /// Counts an attempt before the password is checked, so that many at the
    /// same time are counted too. `take_back` undoes that.
    pub fn attempt(&self, client: Client, account: &str) -> Result<(), u64> {
        self.attempt_at(client, account, Instant::now())
    }

    fn attempt_at(&self, client: Client, account: &str, now: Instant) -> Result<(), u64> {
        let pair = (client, account.to_owned());
        self.client.take_at(client, now)?;
        if let Err(wait) = self.client_and_account.take_at(pair.clone(), now) {
            self.client.give_back(&client);
            return Err(wait);
        }
        if let Err(wait) = self.account.take_at(account.to_owned(), now) {
            self.client.give_back(&client);
            self.client_and_account.give_back(&pair);
            return Err(wait);
        }
        Ok(())
    }

    /// The attempt was no wrong guess: the password was right, or could not be checked.
    pub fn take_back(&self, client: Client, account: &str) {
        self.client.give_back(&client);
        self.client_and_account
            .give_back(&(client, account.to_owned()));
        self.account.give_back(&account.to_owned());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const REFILL: Duration = Duration::from_secs(10);

    #[test]
    fn allows_a_burst_and_then_one_at_a_time() {
        let allowance = Allowance::new(3, REFILL);
        let start = Instant::now();
        for _ in 0..3 {
            assert_eq!(allowance.take_at("a", start), Ok(()));
        }
        assert_eq!(allowance.take_at("a", start), Err(10));
        assert_eq!(allowance.take_at("b", start), Ok(()), "others are free");

        assert_eq!(allowance.take_at("a", start + REFILL / 2), Err(5));
        assert_eq!(allowance.take_at("a", start + REFILL), Ok(()));
        assert_eq!(allowance.take_at("a", start + REFILL), Err(10));

        let much_later = start + REFILL * 100;
        for _ in 0..3 {
            assert_eq!(allowance.take_at("a", much_later), Ok(()));
        }
        assert!(allowance.take_at("a", much_later).is_err(), "never more");
    }

    #[test]
    fn what_is_given_back_can_be_used_again_but_never_saved_up() {
        let allowance = Allowance::new(1, REFILL);
        for _ in 0..5 {
            let now = Instant::now();
            assert_eq!(allowance.take_at("a", now), Ok(()));
            assert!(allowance.take_at("a", now).is_err());
            allowance.give_back(&"a");
        }
        allowance.give_back(&"a");
        allowance.give_back(&"never seen");
        let now = Instant::now();
        assert_eq!(allowance.take_at("a", now), Ok(()));
        assert!(allowance.take_at("a", now).is_err());
    }

    #[test]
    fn strangers_cannot_fill_the_memory() {
        let allowance = Allowance::new(1, REFILL);
        let now = Instant::now();
        for key in 0..=MOST_KEYS {
            let _ = allowance.take_at(key, now);
        }
        assert!(allowance.entries().len() <= MOST_KEYS);
    }

    fn client(values: &[&str]) -> Client {
        let mut headers = HeaderMap::new();
        for value in values {
            headers.append("x-forwarded-for", value.parse().unwrap());
        }
        Client::from_headers(&headers)
    }

    #[test]
    fn only_the_last_address_counts() {
        let real = client(&["203.0.113.7"]);
        assert_ne!(real, client(&[]));
        for forged in [
            &["192.0.2.1, 203.0.113.7"][..],
            &["192.0.2.1", "198.51.100.2,203.0.113.7"],
            &["nonsense, 203.0.113.7"],
            &["::ffff:203.0.113.7"],
        ] {
            assert_eq!(client(forged), real, "{forged:?}");
        }
        assert_eq!(client(&["203.0.113.7, nonsense"]), client(&[]));
        assert_eq!(
            client(&["2001:db8:1:2:3:4:5:6"]),
            client(&["2001:db8:1:2:ffff::1"])
        );
        assert_ne!(client(&["2001:db8:1:2::1"]), client(&["2001:db8:1:3::1"]));
    }

    #[test]
    fn guessing_does_not_lock_out_the_owner_somewhere_else() {
        let limits = SignInLimits::default();
        let (guesser, owner) = (client(&["192.0.2.1"]), client(&["203.0.113.7"]));
        for _ in 0..5 {
            assert_eq!(limits.attempt(guesser, "a@example.test"), Ok(()));
        }
        for _ in 0..100 {
            assert!(limits.attempt(guesser, "a@example.test").is_err());
        }
        assert_eq!(limits.attempt(owner, "a@example.test"), Ok(()));

        // Another account from the same place is limited by the place alone.
        for account in 0..25 {
            let account = format!("{account}@example.test");
            assert_eq!(limits.attempt(guesser, &account), Ok(()));
        }
        assert!(limits.attempt(guesser, "last@example.test").is_err());
    }

    #[test]
    fn a_patient_guesser_does_not_lock_out_the_owner_either() {
        for pause in [2, 30, 60] {
            let limits = SignInLimits::default();
            let (guesser, owner) = (client(&["192.0.2.1"]), client(&["203.0.113.7"]));
            let start = Instant::now();
            for second in (0..24 * 60 * 60).step_by(pause) {
                let now = start + Duration::from_secs(second);
                let _ = limits.attempt_at(guesser, "a@example.test", now);
                if second % 600 == 0 {
                    let owner = limits.attempt_at(owner, "a@example.test", now);
                    assert_eq!(owner, Ok(()), "after {second} seconds");
                }
            }
        }
    }

    #[test]
    fn guessing_from_many_places_is_limited_too() {
        let limits = SignInLimits::default();
        let allowed = (0..=255)
            .filter(|number| {
                let place = client(&[format!("192.0.2.{number}").as_str()]);
                limits.attempt(place, "a@example.test").is_ok()
            })
            .count();
        assert_eq!(allowed, 100);
    }
}
