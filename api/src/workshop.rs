//! The Workshop: after every ten pages the reader chooses one of three parts
//! for the submarine. Only the choices are stored. How many there are, and
//! which three come next, follows from the pages and the earlier choices.

use std::collections::{HashSet, VecDeque};

use serde::Serialize;
use sqlx::FromRow;

pub const PAGES_PER_CHOICE: i64 = 10;
const OFFER_SIZE: usize = 3;
const NAME_LENGTH: usize = 24;
const PART_LENGTH: usize = 40;

/// Every part, in the order in which they are first shown. The page draws them
/// by these names (`web/src/dive/parts/index.ts`). Names never change, and new
/// parts go at the end.
pub const PARTS: [&str; 18] = [
    "light-bar",
    "robot-arm",
    "yellow-paint",
    "drone",
    "camera-mast",
    "tilt-thrusters",
    "laser-scanner",
    "bow-stripes",
    "main-propeller",
    "sonar",
    "mapping-drone",
    "water-bottles",
    "blue-lamps",
    "core-drill",
    "hydrophones",
    "position-lights",
    "suction-sampler",
    "sail-wings",
];

/// What is stored about the submarine.
#[derive(Clone, Debug, Default, PartialEq, Eq, FromRow)]
pub struct SubmarineRow {
    pub name: Option<String>,
    /// In the order they were chosen.
    pub parts: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Submarine {
    pub name: Option<String>,
    pub parts: Vec<String>,
    /// How many choices are open now.
    pub waiting: usize,
    /// The parts to choose from, or none when nothing is waiting.
    pub offer: Vec<&'static str>,
}

impl Submarine {
    pub fn new(row: SubmarineRow, total_pages: i64) -> Self {
        let waiting = choices_waiting(total_pages, &row.parts);
        let offer = if waiting > 0 {
            next_offer(&row.parts)
        } else {
            Vec::new()
        };
        Self {
            name: row.name,
            parts: row.parts,
            waiting,
            offer,
        }
    }
}

/// Corrected or deleted pages can leave fewer choices than were made. The parts
/// stay, and the next choice comes when the pages have caught up.
fn choices_waiting(total_pages: i64, chosen: &[String]) -> usize {
    let earned = usize::try_from(total_pages / PAGES_PER_CHOICE).unwrap_or(0);
    earned.saturating_sub(chosen.len()).min(remaining(chosen))
}

fn remaining(chosen: &[String]) -> usize {
    PARTS
        .iter()
        .filter(|part| !chosen.iter().any(|name| name == *part))
        .count()
}

/// The parts wait in a queue and the first three are offered. The chosen one
/// leaves it and the other two go to the end, so they come back later.
fn next_offer(chosen: &[String]) -> Vec<&'static str> {
    let mut queue = VecDeque::from(PARTS);
    for part in chosen {
        let Some(position) = queue.iter().position(|name| name == part) else {
            // A part from a later version of the app.
            continue;
        };
        queue.remove(position);
        // After a change to the list above, an old choice may not have been
        // among the first three here. Then nothing was passed over.
        if position < OFFER_SIZE {
            let passed_over = (OFFER_SIZE - 1).min(queue.len());
            queue.rotate_left(passed_over);
        }
    }
    queue.into_iter().take(OFFER_SIZE).collect()
}

pub fn is_part(name: &str) -> bool {
    PARTS.contains(&name)
}

/// Returns the name as it is stored, without surrounding spaces.
pub fn normalize_name(input: &str) -> Result<String, &'static str> {
    let name = input.trim();
    let length = name.chars().count();
    if length == 0 || length > NAME_LENGTH || name.chars().any(char::is_control) {
        return Err(
            "The submarine's name must contain 1 to 24 characters and no control characters.",
        );
    }
    Ok(name.to_string())
}

/// Checks a list of chosen parts from a file. A part that only a later version
/// knows is kept: whatever was chosen once is never lost.
pub fn validate_chosen_parts(parts: &[String]) -> Result<(), String> {
    let mut seen = HashSet::new();
    for (index, part) in parts.iter().enumerate() {
        let number = index + 1;
        let well_formed = (1..=PART_LENGTH).contains(&part.len())
            && part
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-');
        if !well_formed {
            return Err(format!("Part {number} does not have the name of a part."));
        }
        if !seen.insert(part) {
            return Err(format!("Part {number} was chosen before."));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chosen(parts: &[&str]) -> Vec<String> {
        parts.iter().map(|part| part.to_string()).collect()
    }

    fn submarine(pages: i64, parts: &[&str]) -> Submarine {
        let row = SubmarineRow {
            name: None,
            parts: chosen(parts),
        };
        Submarine::new(row, pages)
    }

    #[test]
    fn every_ten_pages_open_one_choice() {
        for (pages, waiting) in [(0, 0), (9, 0), (10, 1), (19, 1), (20, 2), (57, 5)] {
            assert_eq!(submarine(pages, &[]).waiting, waiting, "{pages} pages");
        }
        assert_eq!(submarine(20, &["light-bar"]).waiting, 1);
        assert_eq!(submarine(20, &["light-bar", "drone"]).waiting, 0);
    }

    #[test]
    fn nothing_is_offered_before_it_is_earned() {
        assert!(submarine(9, &[]).offer.is_empty());
        assert_eq!(
            submarine(10, &[]).offer,
            ["light-bar", "robot-arm", "yellow-paint"]
        );
        assert!(submarine(10, &["robot-arm"]).offer.is_empty());
    }

    #[test]
    fn parts_stay_when_pages_are_taken_back() {
        let parts = ["light-bar", "drone", "sonar"];
        for pages in [0, 9, 25, 39] {
            let after = submarine(pages, &parts);
            assert_eq!(after.parts, parts);
            assert_eq!(after.waiting, 0, "{pages} pages");
            assert!(after.offer.is_empty());
        }
        assert_eq!(submarine(40, &parts).waiting, 1);
    }

    #[test]
    fn all_parts_are_shown_once_before_any_comes_back() {
        let mut parts: Vec<String> = Vec::new();
        let mut shown = Vec::new();
        for choice in 0..6 {
            let offer = next_offer(&parts);
            assert_eq!(offer.len(), 3);
            shown.extend(offer.clone());
            parts.push(offer[choice % 3].to_string());
        }
        assert_eq!(shown, PARTS);
        // The two passed over first are the first to return.
        assert_eq!(next_offer(&parts), ["robot-arm", "yellow-paint", "drone"]);
    }

    #[test]
    fn every_part_can_be_chosen_in_the_end() {
        for position in 0..3 {
            let mut parts: Vec<String> = Vec::new();
            for left in (1..=PARTS.len()).rev() {
                let row = SubmarineRow {
                    name: None,
                    parts: parts.clone(),
                };
                let now = Submarine::new(row, 10_000);
                assert_eq!(now.waiting, left);
                assert_eq!(now.offer.len(), left.min(3));
                assert_eq!(now.offer.iter().collect::<HashSet<_>>().len(), left.min(3));
                parts.push(now.offer[position.min(now.offer.len() - 1)].to_string());
            }
            assert_eq!(parts.iter().collect::<HashSet<_>>().len(), PARTS.len());
            let done = submarine(10_000, &PARTS);
            assert_eq!(done.waiting, 0);
            assert!(done.offer.is_empty());
        }
    }

    #[test]
    fn choices_that_do_not_fit_this_version_are_kept_and_skipped() {
        // One that was never offered here, and one from a later version.
        let now = submarine(40, &["sail-wings", "something-newer"]);
        assert_eq!(now.parts, ["sail-wings", "something-newer"]);
        assert_eq!(now.waiting, 2);
        assert_eq!(now.offer, ["light-bar", "robot-arm", "yellow-paint"]);
    }

    #[test]
    fn names_are_trimmed_and_kept_short() {
        assert_eq!(normalize_name("  Havfruen "), Ok("Havfruen".to_string()));
        assert_eq!(normalize_name(&"å".repeat(24)), Ok("å".repeat(24)));
        for name in ["", "   ", "To\nlinjer", &"å".repeat(25)] {
            assert!(normalize_name(name).is_err(), "{name:?}");
        }
    }

    #[test]
    fn the_list_has_no_repeats_and_only_storable_names() {
        let all = chosen(&PARTS);
        assert_eq!(validate_chosen_parts(&all), Ok(()));
        for wrong in ["", "Light-Bar", "light bar", "lyskåpe", &"a".repeat(41)] {
            assert_eq!(
                validate_chosen_parts(&chosen(&["light-bar", wrong])),
                Err("Part 2 does not have the name of a part.".to_string()),
                "{wrong:?}"
            );
        }
        assert_eq!(
            validate_chosen_parts(&chosen(&["drone", "sonar", "drone"])),
            Err("Part 3 was chosen before.".to_string())
        );
    }
}
