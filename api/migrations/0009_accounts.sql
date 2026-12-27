-- An account for each reader. Every book and reading belongs to exactly one.
-- The version that is live while this runs knows nothing about accounts. So the
-- records from before become account 1, and what that version still writes
-- belongs to account 1 by default. A later migration takes the default away.
CREATE TABLE accounts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Nobody can sign in to an account without an address or a password. The
    -- first account has no address until `skill-trail admin init` has run.
    email TEXT UNIQUE CHECK (
        email = lower(email)
        AND email ~ '^[!-~]+@[!-~]+$'
        AND char_length(email) <= 254
    ),
    password_hash TEXT CHECK (char_length(password_hash) > 0),
    language TEXT NOT NULL CHECK (language IN ('nb', 'en')),
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    blocked_at TIMESTAMPTZ,
    last_seen_on DATE
);

-- There is one person who looks after the accounts.
CREATE UNIQUE INDEX accounts_one_admin ON accounts (is_admin) WHERE is_admin;

INSERT INTO accounts (id, password_hash, language, created_at)
OVERRIDING SYSTEM VALUE
SELECT id, password_hash, language, created_at
FROM app_access;

SELECT setval(pg_get_serial_sequence('accounts', 'id'), max(id))
FROM accounts
HAVING max(id) IS NOT NULL;

-- Every account has one submarine. Its id is the number of the account.
DELETE FROM submarine
WHERE NOT EXISTS (SELECT 1 FROM accounts);

ALTER TABLE submarine
    DROP CONSTRAINT submarine_id_check,
    ALTER COLUMN id DROP DEFAULT,
    ALTER COLUMN id TYPE BIGINT,
    ADD CONSTRAINT submarine_account_fkey
        FOREIGN KEY (id) REFERENCES accounts (id) ON DELETE CASCADE;

ALTER TABLE sessions
    ADD COLUMN account_id BIGINT NOT NULL DEFAULT 1
        REFERENCES accounts (id) ON DELETE CASCADE;

CREATE INDEX sessions_account_idx ON sessions (account_id);

ALTER TABLE books
    ADD COLUMN account_id BIGINT NOT NULL DEFAULT 1
        REFERENCES accounts (id) ON DELETE CASCADE,
    ADD CONSTRAINT books_id_account_unique UNIQUE (id, account_id);

DROP INDEX books_title_lower_unique;

CREATE UNIQUE INDEX books_account_title_unique ON books (account_id, lower(title));

-- With both columns in the key, a reading can only be of a book in the same account.
ALTER TABLE reading_records
    ADD COLUMN account_id BIGINT NOT NULL DEFAULT 1,
    DROP CONSTRAINT reading_records_book_id_fkey,
    ADD CONSTRAINT reading_records_book_account_fkey
        FOREIGN KEY (book_id, account_id) REFERENCES books (id, account_id) ON DELETE CASCADE;

DROP INDEX reading_records_activity_date_id_idx;

CREATE INDEX reading_records_account_date_id_idx
    ON reading_records (account_id, activity_date, id);
