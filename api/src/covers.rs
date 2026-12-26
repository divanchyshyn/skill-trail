//! What counts as a usable cover, for the API and for restoring a backup.

/// The library's own small pictures are 5 to 20 kB. The database has the same limit.
pub const LARGEST_COVER: usize = 128 * 1024;
const LARGEST_SIDE: u16 = 2_000;
const MOST_PAGES: i32 = 20_000;

/// Accepts a JPEG picture of a sensible size. It is stored and shown as it is.
pub fn validate_cover(image: &[u8]) -> Result<(), &'static str> {
    if image.len() > LARGEST_COVER {
        return Err("The cover is too large.");
    }
    match jpeg_size(image) {
        Some((width, height))
            if (1..=LARGEST_SIDE).contains(&width) && (1..=LARGEST_SIDE).contains(&height) =>
        {
            Ok(())
        }
        _ => Err("The cover is not a usable JPEG picture."),
    }
}

pub fn validate_page_count(pages: Option<i32>) -> Result<(), &'static str> {
    match pages {
        Some(pages) if !(1..=MOST_PAGES).contains(&pages) => {
            Err("The number of pages in the book is not possible.")
        }
        _ => Ok(()),
    }
}

/// Width and height from the frame header of a complete JPEG file. The picture
/// itself is not decoded: that is the browser's work.
fn jpeg_size(image: &[u8]) -> Option<(u16, u16)> {
    let word = |at: usize| Some(u16::from_be_bytes([*image.get(at)?, *image.get(at + 1)?]));
    if !image.starts_with(&[0xff, 0xd8]) || !image.ends_with(&[0xff, 0xd9]) {
        return None;
    }
    let mut at = 2;
    loop {
        if *image.get(at)? != 0xff {
            return None;
        }
        match *image.get(at + 1)? {
            // Any number of these may stand before a marker.
            0xff => at += 1,
            // The frame header: length, precision, height, width.
            0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf => {
                return Some((word(at + 7)?, word(at + 5)?));
            }
            // The picture may not start, or end, before its size is known.
            0xd8..=0xda => return None,
            // Every other segment says how long it is, its two length bytes included.
            _ => {
                let length = usize::from(word(at + 2)?);
                if length < 2 {
                    return None;
                }
                at += 2 + length;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The outside of a JPEG file: enough for everything that is checked here.
    fn jpeg(width: u16, height: u16) -> Vec<u8> {
        let mut image = vec![0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46];
        image.extend([0xff, 0xff, 0xc0, 0x00, 0x0b, 0x08]);
        image.extend(height.to_be_bytes());
        image.extend(width.to_be_bytes());
        image.extend([0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);
        image
    }

    #[test]
    fn reads_the_size_past_other_segments() {
        assert_eq!(jpeg_size(&jpeg(164, 215)), Some((164, 215)));
        assert_eq!(validate_cover(&jpeg(164, 215)), Ok(()));
    }

    #[test]
    fn refuses_everything_that_is_not_a_whole_jpeg_of_a_sensible_size() {
        let whole = jpeg(164, 215);
        let cut = &whole[..whole.len() - 2];
        let without_size = [0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9];
        let endless = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0xff, 0xd9];
        let past_the_end = [0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0xff, 0xd9];
        let mut too_large = whole.clone();
        too_large.splice(8..8, vec![0xff; LARGEST_COVER]);
        for image in [
            &b""[..],
            b"<html>Not found</html>",
            b"\x89PNG\r\n\x1a\n",
            &[0xff, 0xd8],
            &[0xff, 0xd8, 0xff, 0xd9],
            cut,
            &without_size,
            &endless,
            &past_the_end,
            &jpeg(0, 215),
            &jpeg(164, 0),
            &jpeg(164, 2_001),
            &jpeg(60_000, 60_000),
            &too_large,
        ] {
            assert!(validate_cover(image).is_err());
        }
    }

    #[test]
    fn a_page_count_is_left_out_or_possible() {
        for pages in [None, Some(1), Some(96), Some(MOST_PAGES)] {
            assert_eq!(validate_page_count(pages), Ok(()));
        }
        for pages in [0, -1, MOST_PAGES + 1] {
            assert!(validate_page_count(Some(pages)).is_err());
        }
    }
}
