//! What the emails say, in both languages.

use crate::{domain::Language, mail::Email};

/// A letter with a link in it, or one that only tells what has happened.
pub enum Letter<'a> {
    Invitation {
        link: &'a str,
    },
    NewPassword {
        link: &'a str,
    },
    NewAddress {
        link: &'a str,
    },
    PasswordChanged,
    AddressChanged,
    AccountDeleted,
    /// Only the administrator has one.
    AuthenticatorAdded,
    /// To the admin area, after the right password.
    WrongCodes,
}

struct Text {
    subject: &'static str,
    before: &'static str,
    button: &'static str,
    after: &'static str,
}

struct Footer {
    words: &'static str,
    link: String,
}

impl Letter<'_> {
    /// `origin` is the address of the app. Every letter leads to the privacy page there.
    pub fn to(&self, email: &str, language: Language, origin: &str) -> Email {
        let text = self.words(language);
        let link = match self {
            Self::Invitation { link } | Self::NewPassword { link } | Self::NewAddress { link } => {
                Some(*link)
            }
            Self::PasswordChanged
            | Self::AddressChanged
            | Self::AccountDeleted
            | Self::AuthenticatorAdded
            | Self::WrongCodes => None,
        };
        let privacy = Footer {
            words: match language {
                Language::Nb => "Personvern",
                Language::En => "Privacy",
            },
            link: format!("{origin}/#/privacy"),
        };
        Email {
            to: email.to_owned(),
            subject: text.subject.to_owned(),
            text: plain(&text, link, &privacy),
            html: page(&text, link, &privacy, language),
        }
    }

    fn words(&self, language: Language) -> Text {
        match (self, language) {
            (Self::Invitation { .. }, Language::Nb) => Text {
                subject: "Du er invitert til Skill Trail",
                before: "Du er invitert til Skill Trail, en liten privat app der lesing blir til et dykk. Hver side du leser, tar ubåten ti meter dypere.",
                button: "Bli med",
                after: "Lenka virker én gang og i sju dager. Vet du ikke hva dette er, kan du se bort fra e-posten.",
            },
            (Self::Invitation { .. }, Language::En) => Text {
                subject: "You are invited to Skill Trail",
                before: "You are invited to Skill Trail, a small private app that turns reading into a dive. Each page you read takes the submarine ten metres deeper.",
                button: "Join",
                after: "The link works once, for seven days. If you do not know what this is, you can ignore this email.",
            },
            (Self::NewPassword { .. }, Language::Nb) => Text {
                subject: "Velg et nytt passord for Skill Trail",
                before: "Noen, forhåpentligvis du, har bedt om et nytt passord for Skill Trail.",
                button: "Velg nytt passord",
                after: "Lenka virker én gang og i en time. Var det ikke du som spurte, kan du se bort fra e-posten. Passordet ditt er ikke endret.",
            },
            (Self::NewPassword { .. }, Language::En) => Text {
                subject: "Choose a new password for Skill Trail",
                before: "Somebody, hopefully you, asked for a new password for Skill Trail.",
                button: "Choose a new password",
                after: "The link works once, for one hour. If it was not you, you can ignore this email. Your password has not changed.",
            },
            (Self::NewAddress { .. }, Language::Nb) => Text {
                subject: "Bekreft den nye e-postadressen din",
                before: "Bekreft at du vil bruke denne adressen til å logge inn i Skill Trail.",
                button: "Bekreft adressen",
                after: "Lenka virker én gang og i en time. Var det ikke du som ba om dette, kan du se bort fra e-posten.",
            },
            (Self::NewAddress { .. }, Language::En) => Text {
                subject: "Confirm your new email address",
                before: "Confirm that you want to use this address to sign in to Skill Trail.",
                button: "Confirm the address",
                after: "The link works once, for one hour. If you did not ask for this, you can ignore this email.",
            },
            (Self::PasswordChanged, Language::Nb) => Text {
                subject: "Passordet ditt for Skill Trail er endret",
                before: "Passordet ditt for Skill Trail er nettopp endret, og andre enheter er logget ut.",
                button: "",
                after: "Var det ikke du som gjorde det? Åpne Skill Trail, velg «Glemt passordet?» med en gang, og si fra til den som inviterte deg.",
            },
            (Self::PasswordChanged, Language::En) => Text {
                subject: "Your Skill Trail password was changed",
                before: "Your password for Skill Trail has just been changed, and other devices are signed out.",
                button: "",
                after: "Was it not you? Open Skill Trail, choose “Forgot your password?” right away, and tell the person who invited you.",
            },
            (Self::AddressChanged, Language::Nb) => Text {
                subject: "E-postadressen din for Skill Trail er endret",
                before: "Kontoen din i Skill Trail har nettopp fått en ny e-postadresse. Denne adressen kan ikke lenger brukes til å logge inn.",
                button: "",
                after: "Var det ikke du som gjorde det? Si fra til den som inviterte deg med en gang.",
            },
            (Self::AddressChanged, Language::En) => Text {
                subject: "Your Skill Trail email address was changed",
                before: "Your Skill Trail account has just got a new email address. This one can no longer be used to sign in.",
                button: "",
                after: "Was it not you? Tell the person who invited you right away.",
            },
            (Self::AccountDeleted, Language::Nb) => Text {
                subject: "Kontoen din i Skill Trail er slettet",
                before: "Kontoen din i Skill Trail er slettet, med alle bøkene og sidene i den. Sikkerhetskopiene har det i opptil 90 dager til.",
                button: "",
                after: "Takk for turen!",
            },
            (Self::AccountDeleted, Language::En) => Text {
                subject: "Your Skill Trail account was deleted",
                before: "Your Skill Trail account was deleted, with all its books and pages. The backups have it for up to 90 days more.",
                button: "",
                after: "Thank you for diving with us!",
            },
            (Self::AuthenticatorAdded, Language::Nb) => Text {
                subject: "En kodeapp er koblet til Skill Trail",
                before: "En kodeapp er nettopp koblet til administrasjonen av Skill Trail. Den åpnes fra nå av med passordet ditt og en kode fra appen.",
                button: "",
                after: "Var det ikke du som gjorde det? Da kan noen passordet ditt. Kjør «skill-trail admin reset» med en gang.",
            },
            (Self::AuthenticatorAdded, Language::En) => Text {
                subject: "An authenticator app was added to Skill Trail",
                before: "An authenticator app has just been added to the admin area of Skill Trail. From now on it opens with your password and a code from the app.",
                button: "",
                after: "Was it not you? Then somebody knows your password. Run “skill-trail admin reset” right away.",
            },
            (Self::WrongCodes, Language::Nb) => Text {
                subject: "Noen prøver seg fram med koder i Skill Trail",
                before: "Noen har skrevet feil kode flere ganger for å åpne administrasjonen av Skill Trail. Passordet ditt var riktig hver gang.",
                button: "",
                after: "Var det ikke du? Da kan noen passordet ditt. Velg et nytt med en gang. Da blir alle andre enheter logget ut.",
            },
            (Self::WrongCodes, Language::En) => Text {
                subject: "Somebody is trying codes in Skill Trail",
                before: "Somebody has typed several wrong codes to open the admin area of Skill Trail. Your password was right each time.",
                button: "",
                after: "Was it not you? Then somebody knows your password. Choose a new one right away. That signs out every other device.",
            },
        }
    }
}

fn plain(text: &Text, link: Option<&str>, privacy: &Footer) -> String {
    let link = link.map_or(String::new(), |link| {
        format!("{}:\n{link}\n\n", text.button)
    });
    format!(
        "{}\n\n{link}{}\n\nSkill Trail\n{}: {}\n",
        text.before, text.after, privacy.words, privacy.link
    )
}

/// Nothing in it comes from a reader: only our own words, and a link made of our
/// own address and a secret in plain letters.
fn page(text: &Text, link: Option<&str>, privacy: &Footer, language: Language) -> String {
    let link = link.map_or(String::new(), |link| {
        format!(
            r#"<p style="margin:28px 0"><a href="{link}" style="background:#0b5563;color:#ffffff;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:600">{}</a></p><p style="font-size:14px;color:#51646c;word-break:break-all">{link}</p>"#,
            text.button
        )
    });
    format!(
        r#"<!doctype html><html lang="{}"><head><meta charset="utf-8"><title>{}</title></head><body style="margin:0;padding:32px 20px;background:#ffffff;color:#10242c;font:17px/1.55 system-ui,-apple-system,'Segoe UI',sans-serif"><div style="max-width:520px;margin:0 auto"><p>{}</p>{link}<p>{}</p><p style="font-size:14px;color:#51646c">Skill Trail · <a href="{}" style="color:#51646c">{}</a></p></div></body></html>"#,
        language.as_str(),
        text.subject,
        text.before,
        text.after,
        privacy.link,
        privacy.words
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const LINK: &str = "https://made-up.test/#/join/abc_-123";

    #[test]
    fn every_letter_is_complete_in_both_languages() {
        let letters = [
            Letter::Invitation { link: LINK },
            Letter::NewPassword { link: LINK },
            Letter::NewAddress { link: LINK },
            Letter::PasswordChanged,
            Letter::AddressChanged,
            Letter::AccountDeleted,
            Letter::AuthenticatorAdded,
        ];
        let mut subjects = std::collections::HashSet::new();
        for (number, letter) in letters.iter().enumerate() {
            for language in [Language::Nb, Language::En] {
                let email = letter.to("reader@example.test", language, "https://made-up.test");
                assert_eq!(email.to, "reader@example.test");
                assert!(subjects.insert(email.subject.clone()), "{}", email.subject);
                assert!(
                    email
                        .html
                        .contains(&format!("lang=\"{}\"", language.as_str()))
                );
                for body in [&email.text, &email.html] {
                    assert_eq!(body.contains(LINK), number < 3, "{body}");
                    assert!(body.contains("https://made-up.test/#/privacy"), "{body}");
                    // The address is on the envelope, and need not be in the letter too.
                    assert!(!body.contains('@'), "{body}");
                }
            }
        }
    }
}
