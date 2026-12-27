-- How much the server has sent on each day, to stop before it gets expensive.
-- Only the amount is kept, and nothing about who asked.
CREATE TABLE traffic (
    day DATE PRIMARY KEY,
    bytes BIGINT NOT NULL CHECK (bytes >= 0)
);
