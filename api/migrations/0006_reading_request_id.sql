-- Marks which attempt to save a reading a row came from, so a page that is sent
-- again after a lost answer is stored once. Older rows and other clients have none.
ALTER TABLE reading_records
    ADD COLUMN request_id TEXT UNIQUE CHECK (char_length(request_id) BETWEEN 1 AND 64);
