//! How this server asks others.

use std::{sync::Arc, time::Duration};

use ureq::{Agent, tls::TlsConfig};

pub fn agent(https_only: bool, timeout: Duration, name: &str) -> Agent {
    // The one the database driver brings along. It is out of favour for lacking
    // post-quantum key exchange, which nothing that is sent here needs: titles of
    // books, and emails that become public to a mail server anyway. The
    // alternative is a second, much larger library written in C.
    #[expect(deprecated)]
    let cryptography = rustls::crypto::ring::default_provider();
    let tls = TlsConfig::builder()
        .unversioned_rustls_crypto_provider(Arc::new(cryptography))
        .build();
    let config = Agent::config_builder()
        .tls_config(tls)
        .https_only(https_only)
        .proxy(None)
        // They answer directly. Anything else is not followed.
        .max_redirects(0)
        .max_redirects_will_error(false)
        .timeout_global(Some(timeout))
        .user_agent(name)
        .build();
    Agent::new_with_config(config)
}
