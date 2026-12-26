-- The cover of a book: the picture of the edition that somebody picked in the
-- National Library's catalogue, and how many pages that edition has. The place
-- of a finished book in the dive is calculated from the readings, never stored.
CREATE TABLE book_covers (
    book_id BIGINT PRIMARY KEY REFERENCES books (id) ON DELETE CASCADE,
    image BYTEA NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 131072),
    -- Follows from the picture, so a browser can keep each version for good.
    version TEXT NOT NULL GENERATED ALWAYS AS (left(encode(sha256(image), 'hex'), 16)) STORED,
    pages INTEGER CHECK (pages > 0)
);
