use std::{env, path::PathBuf};

/// Somebody whom readers can write to. It is set where the app runs and not
/// written here, because this code is public.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Contact {
    pub name: String,
    pub email: String,
}

impl Contact {
    /// Reads `Name <address>`. `runtime-config.mjs` checks the same before a release.
    pub fn parse(text: &str) -> Option<Self> {
        let (name, email) = text.trim().strip_suffix('>')?.split_once('<')?;
        let (name, email) = (name.trim(), email.trim());
        let is_complete = !name.is_empty() && email.contains('@') && !email.contains(['<', ' ']);
        is_complete.then(|| Self {
            name: name.to_owned(),
            email: email.to_owned(),
        })
    }
}

pub struct Config {
    pub bind_addr: String,
    pub database_url: String,
    pub static_dir: Option<PathBuf>,
    pub public_origin: String,
    pub cookie_secure: bool,
    /// Who runs the app, for the privacy page.
    pub contact: Option<Contact>,
    /// Where to look for covers instead of at the National Library, for tests.
    pub library_origin: Option<String>,
    /// The secret of our project at the email service. Without it no email is sent.
    pub mail_token: Option<String>,
    /// Where to send emails instead of to the email service, for tests.
    pub mail_origin: Option<String>,
}

fn optional(name: &str) -> Option<String> {
    env::var(name)
        .ok()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

pub fn database_url_from_env() -> Result<String, String> {
    env::var("DATABASE_URL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| "DATABASE_URL is required".to_string())
}

fn cookie_secure_from_env() -> Result<bool, String> {
    match env::var("COOKIE_SECURE") {
        Ok(value) if value.eq_ignore_ascii_case("true") => Ok(true),
        Ok(value) if value.eq_ignore_ascii_case("false") => Ok(false),
        Ok(_) => Err("COOKIE_SECURE must be true or false".to_string()),
        Err(_) => Ok(true),
    }
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let database_url = database_url_from_env()?;
        let bind_addr = env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".to_string());
        let static_dir = optional("STATIC_DIR").map(PathBuf::from);
        let public_origin = env::var("PUBLIC_ORIGIN")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .ok_or_else(|| "PUBLIC_ORIGIN is required".to_string())?
            .trim_end_matches('/')
            .to_string();
        let parsed: axum::http::Uri = public_origin
            .parse()
            .map_err(|_| "PUBLIC_ORIGIN must be an http(s) origin".to_string())?;
        if !matches!(parsed.scheme_str(), Some("http" | "https"))
            || parsed.authority().is_none()
            || parsed
                .path_and_query()
                .is_some_and(|path| path.as_str() != "/")
        {
            return Err("PUBLIC_ORIGIN must be an http(s) origin without a path".to_string());
        }

        let contact = match optional("CONTACT") {
            None => None,
            Some(text) => Some(
                Contact::parse(&text)
                    .ok_or_else(|| "CONTACT must look like `Name <address>`".to_string())?,
            ),
        };

        Ok(Self {
            bind_addr,
            database_url,
            static_dir,
            public_origin,
            cookie_secure: cookie_secure_from_env()?,
            contact,
            library_origin: optional("LIBRARY_ORIGIN"),
            mail_token: optional("MAIL_TOKEN"),
            mail_origin: optional("MAIL_ORIGIN"),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_contact_has_a_name_and_an_address() {
        let contact = Contact::parse(" Kari Nordmann <kari@example.test> ").unwrap();
        assert_eq!(contact.name, "Kari Nordmann");
        assert_eq!(contact.email, "kari@example.test");
        for wrong in [
            "kari@example.test",
            "<kari@example.test>",
            "Kari <kari>",
            "Kari",
        ] {
            assert_eq!(Contact::parse(wrong), None, "{wrong}");
        }
    }
}
