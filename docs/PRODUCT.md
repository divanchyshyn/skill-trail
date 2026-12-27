# Skill Trail: what we are building

Skill Trail makes everyday practice visible and exciting. The practice happens away from the screen, in real books and notebooks. The app remembers it, celebrates it and turns it into a world that changes every day.

It is made for one family and a few people they invite. This document is the direction, not a contract: change it when we learn something better.

## Where we are

Everything described below is built and live unless it says otherwise, and a backup is made every night. Writing and maths come later. Inviting others is being built; until then the administrator has the only account.

## The world: Deep Dive ("Dypdykk")

Every page read takes a research submarine **10 m deeper** through the real ocean. Depth is always the total number of pages times ten, so correcting or deleting a page corrects the dive too.

| How often | What happens |
| --- | --- |
| Every page | The submarine descends 10 m; light, water and life change |
| Every 3-4 pages | A **discovery**: a real photo, its name and a few short true sentences |
| Every 10 pages | The **Workshop**: choose one of three parts to mount on the submarine |
| Every finished book | A **research station** with the book's cover stays at that depth |
| Special depths | Wrecks and record dives, told as engineering |

Between readings the world still moves. Sonar shows a blurred contact up to 30 m below. Animals come to the boat one at a time, from krill and jellyfish to sperm whale. Each stays for less than a minute, and then the water is empty for a while: the wait makes the next one exciting, so the picture is never filled with animals. All of them are known to live at that depth, a different one comes first each day, and the name of the one in the picture stands at the top. When a page is logged on one device, another device plays the descent the next time it opens.

Later skills use the same world: writing goes up from the surface with aircraft and drones, and maths goes on to space.

## Reading

- **Home** is the dive, with one large Start button. Under the boat are the sonar and the logbook, which shows everything already passed.
- **A find** comes up when the boat has sunk past it, and one tap closes it. There is never more than one between two pages: the deepest. The others wait in the logbook, marked as new. Someone who presses Start at once is not held up.
- **The Workshop** opens from a small button above Start when a choice is waiting, never by itself. Each of the three parts can be looked at on the boat before one is mounted for good. The two others come back later. It can always wait, and several waiting choices come one after another. The submarine can get a name there too. The settings also lead to it.
- **A finished book** takes one tap on "Ferdig med boka" (finished the book). The button is with the current book under "Bytt bok" (change book), and also above Start once about four fifths of the book are read, if the library knows its length. The camera turns to the new research station, which comes out of the dark and switches on its lights, with the cover in a lit case or a plain sign with the title. "Angre" (undo) takes it back at once, and the books page does so later. The station never comes up by itself, so it cannot collide with a find or the Workshop: first the boat sinks, then the find comes, then both buttons wait.
- **Stations stay.** Every finished book has one where its last page was read, also books finished long ago. It can be seen behind the boat at that depth. The logbook shows it between the finds, and tapping it there takes the reader back for a visit.
- **While reading**, a calm dark screen shows the time and one large "Side ferdig" (page done) button. It saves one page to the current book, stops the clock and leads back to the dive, where the boat sinks 10 m. The next page begins only with Start. Pause is smaller; the way to stop in the middle of a page is behind it.
- Nothing asks for a form first. Date, pages, time and book can be corrected afterwards.
- A new book is added from the dive with one question, its title, and is then the one to read. If the National Library knows the title, a second question shows a few covers to pick from. "None of these" is always there, and nothing waits for the library.
- A page is kept on the device until the server has it, so a poor connection never loses one or counts it twice.
- A forgotten clock stops by itself after 60 minutes. Someone who stops in the middle of a page is asked whether it was finished.
- The timer survives a page reload, and the screen stays awake while it runs.
- Earlier readings from a paper notebook can be typed in quickly, with pages set to 1.
- The time of the page just read is shown at the dive, beside the recent ones.

## Rules we hold to

- **Rewards come from pages and days, never from speed.** Time is information.
- **A missed day costs nothing.** Depth, finds and chosen parts stay. When pages are corrected away, the parts stay as well; the next choice then comes when the pages for it have been read. Seven lamps show this week. The strict day streak belongs on the numbers page.
- **No bad news in the reader's view.** Times are shown plainly, without red or "slower". One switch hides them.
- **Compare only with yourself.** No rankings, grades, levels or combined score.
- **Everything is true, except the dark.** Depths, animals, ships and facts are checked against a source. In truth it is black below about 200 m. Here some blue always stays, and the boat carries lamps along its hull and to all sides, so that there is something to see on the whole long way down. It still gets darker with every page.
- **Finds, stations and depth are calculated, not stored.** Only real choices, such as a mounted part, are saved.

## Look and language

- **Realistic, not childish.** The feel is the camera feed of a real research dive and a well-built model: correct proportions, true depths, instrument panels. No mascots, cartoon shapes, confetti or baby talk.
- Photos are real and free to use. Each image's source and licence is recorded in the repository.
- Few words, large plain type, short lines, sentence case. Every text in the reader's view can be read aloud.
- The interface exists in Norwegian Bokmål and American English, never mixed. One saved choice applies to everyone.
- It must feel right on an Android phone first, and work on tablets and computers. Animation respects the reduced-motion setting.

## How records work

- A reading has a book, a date, a whole number of pages and an active time in seconds. Paused time does not count. Dates can be in the past, never in the future. "Today" is the date in Oslo.
- Average time per page is **total seconds divided by total pages**, never an average of averages. Ten minutes for 1 page and eight minutes for 2 pages make 6:00 per page.
- A book is finished when it has a finish date: the day someone tapped "Ferdig med boka", or the one given on the books page. That can be changed or cleared, and a book counts once.
- A station stands at the depth reached with the book's last page up to its finish date. If no page of the book is recorded, it stands where the boat was at the end of that day.
- The day streak counts days in a row with at least one reading, ending today or yesterday.

## Grown-up area

History, books, numbers, export and settings sit behind a small button, in the same dark look as the dive. History is the way down: the surface at the top, the boat at the bottom, and a mark on the depth line for every reading. It opens at the boat, and tapping a reading corrects or deletes it. The books page finds, changes and removes covers, and shows how much of a book has been read when the library knows its length. Everybody signs in with an email address and a password and has a dive of their own. Whoever forgets the password gets a link by email. The settings lead to the account page, for a new address or password, signing out other devices and deleting the account. The administrator also finds the other accounts there, behind a code from an authenticator app: to invite somebody, send a link for a new password, sign out, block or delete an account, and to see what has happened to accounts. What others read is not shown. The button keeps the reader's view calm; it is not security. The numbers page shows the totals, the strict day streak and the time per page through each book: a dot for every reading and a smoothed line. All books share one scale, and one very long time does not stretch it.

## Privacy and data

- The app has a [privacy page](https://skilltrail.divanchyshyn.com/#/privacy) for its readers. It must say the same as this section.
- Store only what the app uses: readings, books, the reader's choices in the app, and for each account the email address, the language, a hash of the password and about when it was last used. What happens to accounts, such as a new password or a block, is kept for 90 days. No names, birth dates or locations.
- Data stays in Europe. Nothing is shared or public, and no account sees another's records. Two things leave the server: when somebody looks for a cover, the title goes to the National Library of Norway, without anything about who asks; and every email goes through Lettermint in the Netherlands, which sees the address and the text and keeps them for 28 days.
- Deleting a reading hides it; it can still be recovered in the database.
- The export contains all active data. It can be restored, and a backup is made every night.

## Not doing

Lessons, exercises or automatic marking. Competition or social features. Public sign-up. Native apps. Ads or analytics.

## Still open

1. Voice recordings and notebook photos: useful proof of progress, but personal. Not allowed until decided.
2. What happens after the deepest point of the ocean, at roughly 1,090 pages.
3. What a writing record contains, and what maths should measure.
4. Reminders.
