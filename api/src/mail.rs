//! Sends email through Lettermint, a service in the Netherlands.
//!
//! It learns the address and the text of the letter, and nothing else.

use std::{sync::Arc, time::Duration};

use serde_json::json;
use ureq::{Agent, http::header::CONTENT_TYPE};

use crate::outbound;

const SERVICE: &str = "https://api.lettermint.co";
const FROM: &str = "Skill Trail <no-reply@mail.divanchyshyn.com>";
const TIMEOUT: Duration = Duration::from_secs(8);

pub struct Email {
    pub to: String,
    pub subject: String,
    pub text: String,
    pub html: String,
}

/// Why an email was not sent. It is logged, so it never has an address or a link in it.
#[derive(Debug, PartialEq, Eq)]
pub enum MailError {
    /// This server has no email service.
    NotConnected,
    Status(u16),
    Timeout,
    Unreachable,
}

impl std::fmt::Display for MailError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotConnected => write!(formatter, "no email service is configured"),
            Self::Status(status) => write!(formatter, "it answered with status {status}"),
            Self::Timeout => write!(formatter, "it took too long"),
            Self::Unreachable => write!(formatter, "it cannot be reached"),
        }
    }
}

impl From<ureq::Error> for MailError {
    fn from(error: ureq::Error) -> Self {
        match error {
            ureq::Error::StatusCode(status) => Self::Status(status),
            ureq::Error::Timeout(_) => Self::Timeout,
            ureq::Error::Io(error) if error.kind() == std::io::ErrorKind::TimedOut => Self::Timeout,
            _ => Self::Unreachable,
        }
    }
}

#[derive(Clone)]
pub struct Mailer {
    /// Nobody to give a letter to when there is none.
    connection: Option<Arc<Connection>>,
}

struct Connection {
    agent: Agent,
    address: String,
    token: String,
}

impl Mailer {
    /// The real service. The token is the secret of our project there.
    pub fn lettermint(token: &str) -> Self {
        Self::connect(SERVICE, token, true)
    }

    /// A stand-in on another address, for tests.
    pub fn at(origin: &str) -> Self {
        Self::connect(origin, "made-up", false)
    }

    /// Nothing can be sent. This is what the server has unless it is given a service.
    pub fn none() -> Self {
        Self { connection: None }
    }

    fn connect(origin: &str, token: &str, https_only: bool) -> Self {
        Self {
            connection: Some(Arc::new(Connection {
                agent: outbound::agent(https_only, TIMEOUT, "skill-trail"),
                address: format!("{}/v1/send", origin.trim_end_matches('/')),
                token: token.to_owned(),
            })),
        }
    }

    pub fn is_connected(&self) -> bool {
        self.connection.is_some()
    }

    pub async fn send(&self, email: Email) -> Result<(), MailError> {
        let connection = self.connection.clone().ok_or(MailError::NotConnected)?;
        // On a thread that may wait.
        tokio::task::spawn_blocking(move || {
            let letter = json!({
                "from": FROM,
                "to": [email.to],
                "subject": email.subject,
                "text": email.text,
                "html": email.html,
            });
            let answer = connection
                .agent
                .post(&connection.address)
                .header("x-lettermint-token", &connection.token)
                .header(CONTENT_TYPE, "application/json")
                .send(letter.to_string().as_bytes())?;
            // A redirect is not an error to the HTTP client, but nothing was sent.
            if answer.status().is_success() {
                Ok(())
            } else {
                Err(MailError::Status(answer.status().as_u16()))
            }
        })
        .await
        .unwrap_or(Err(MailError::Unreachable))
    }
}
