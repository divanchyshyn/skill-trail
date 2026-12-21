CREATE TABLE accounts (
    role TEXT PRIMARY KEY CHECK (role IN ('adult', 'child')),
    display_name TEXT NOT NULL CHECK (
        display_name = btrim(display_name)
        AND char_length(display_name) BETWEEN 1 AND 60
    ),
    password_hash TEXT NOT NULL CHECK (char_length(password_hash) > 0),
    language TEXT CHECK (language IN ('nb', 'en')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
        (role = 'child' AND language IS NOT NULL)
        OR (role = 'adult' AND language IS NULL)
    )
);

CREATE TABLE sessions (
    token_hash BYTEA PRIMARY KEY,
    account_role TEXT NOT NULL REFERENCES accounts (role) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE books (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title TEXT NOT NULL CHECK (
        title = btrim(title)
        AND char_length(title) BETWEEN 1 AND 200
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX books_title_lower_unique ON books (lower(title));

CREATE TABLE reading_records (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    book_id BIGINT NOT NULL REFERENCES books (id),
    activity_date DATE NOT NULL,
    pages INTEGER NOT NULL CHECK (pages > 0),
    active_seconds INTEGER NOT NULL CHECK (active_seconds > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX reading_records_activity_date_id_idx
    ON reading_records (activity_date, id);
