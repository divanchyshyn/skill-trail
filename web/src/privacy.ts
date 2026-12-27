import type { Contact, Language } from './types'

interface PrivacyText {
  title: string
  intro: string
  back: string
  sections: { title: string; items: string[] }[]
}

/**
 * What the privacy page says. It has to be true: change it together with what the
 * app stores, who keeps it and for how long.
 */
export function privacyText(language: Language, { name, email }: Contact): PrivacyText {
  return language === 'nb'
    ? {
        title: 'Personvern',
        intro:
          'Skill Trail er en liten, privat app uten reklame og sporing. Her står hva den lagrer om deg.',
        back: 'Tilbake',
        sections: [
          {
            title: 'Hvem som står bak',
            items: [
              name && email
                ? `${name} driver appen på fritiden og er ansvarlig for opplysningene. Spørsmål? Skriv til ${email}.`
                : 'Den som inviterte deg, driver appen på fritiden og er ansvarlig for opplysningene.',
            ],
          },
          {
            title: 'Hva som lagres',
            items: [
              'Kontoen din: e-postadressen, språket, når du ble med og omtrent når du sist var innom. Passordet lagres bare som en kode som ikke kan gjøres om til passordet igjen.',
              'Lesingen din: bøkene, sidene med dato og tid, og ubåten.',
              'Hva som skjer med kontoen, for eksempel et nytt passord, i 90 dager, og når du fikk e-post fra oss, i en måned.',
              'IP-adressen til enheten din, i loggen på serveren i 30 dager. Den hjelper oss å stoppe misbruk.',
              'På din egen enhet: innloggingen, i en informasjonskapsel, og det du har lest der.',
            ],
          },
          {
            title: 'Hvorfor',
            items: [
              'For at du skal kunne logge inn og se lesingen din, og for å holde kontoene trygge. Loven kaller det første en avtale med deg og det andre en berettiget interesse (personvernforordningen artikkel 6 nr. 1 bokstav b og f).',
            ],
          },
          {
            title: 'Hvem som ser det',
            items: [
              'Ingen andre lesere ser noe om deg.',
              'Den som driver appen, ser e-postadressen din, når du ble med, omtrent når du sist var innom og hva som har skjedd med kontoen. Hva du leser, vises ikke, men det ligger i databasen, som må kunne åpnes når noe skal repareres.',
              'Google har serveren i Finland og Neon databasen i Tyskland. De er amerikanske selskaper, men opplysningene ligger i Europa. Lettermint i Nederland sender e-postene og sletter dem etter 28 dager.',
              'Når noen leter etter et omslag, får Nasjonalbiblioteket tittelen, men ikke vite hvem som spør.',
            ],
          },
          {
            title: 'Hvor lenge',
            items: [
              'Til du sletter kontoen. Det gjør du selv i innstillingene, under kontoen. Da forsvinner alt fra appen med en gang, og fra sikkerhetskopiene innen 90 dager. Like lenge står det i en logg hva som skjedde med et kontonummer, men ikke hvem det var.',
              'En enkelt side som du sletter, skjules først og forsvinner for godt sammen med kontoen.',
            ],
          },
          {
            title: 'Hva du kan gjøre',
            items: [
              'Du kan se og rette alt i appen, lagre en kopi i innstillingene og slette kontoen. Trenger du hjelp, er det bare å spørre. Du kan også klage til Datatilsynet.',
              'For et barn er det en av foreldrene som har kontoen og bestemmer.',
            ],
          },
        ],
      }
    : {
        title: 'Privacy',
        intro:
          'Skill Trail is a small private app without ads or tracking. This is what it stores about you.',
        back: 'Back',
        sections: [
          {
            title: 'Who is behind it',
            items: [
              name && email
                ? `${name} runs the app as a hobby and is responsible for the data. Questions? Write to ${email}.`
                : 'The person who invited you runs the app as a hobby and is responsible for the data.',
            ],
          },
          {
            title: 'What is stored',
            items: [
              'Your account: the email address, the language, when you joined and about when you last used the app. The password is stored only as a code that cannot be turned back into it.',
              'Your reading: the books, the pages with their date and time, and the submarine.',
              'What happens to the account, such as a new password, for 90 days, and when you got an email from us, for a month.',
              'The IP address of your device, in the log of the server for 30 days. It helps us stop abuse.',
              'On your own device: that you are signed in, in a cookie, and what you have read there.',
            ],
          },
          {
            title: 'Why',
            items: [
              'So that you can sign in and see your reading, and to keep the accounts safe. The law calls the first a contract with you and the second a legitimate interest (GDPR article 6(1)(b) and (f)).',
            ],
          },
          {
            title: 'Who sees it',
            items: [
              'No other reader sees anything about you.',
              'The person who runs the app sees your email address, when you joined, about when you last used the app and what has happened to the account. What you read is not shown, but it is in the database, which has to be opened when something needs repair.',
              'Google has the server in Finland and Neon the database in Germany. They are American companies, but the data stays in Europe. Lettermint in the Netherlands sends the emails and deletes them after 28 days.',
              'When somebody looks for a cover, the National Library of Norway gets the title, but does not learn who asks.',
            ],
          },
          {
            title: 'For how long',
            items: [
              'Until you delete the account. You do that yourself in the settings, under your account. Everything leaves the app at once, and the backups within 90 days. For just as long, a log says what happened to an account number, but not whose it was.',
              'A single page that you delete is hidden first, and goes for good together with the account.',
            ],
          },
          {
            title: 'What you can do',
            items: [
              'You can see and correct everything in the app, save a copy in the settings and delete the account. If you need help, just ask. You can also complain to the Norwegian Data Protection Authority, Datatilsynet.',
              'For a child, a parent has the account and decides.',
            ],
          },
        ],
      }
}
