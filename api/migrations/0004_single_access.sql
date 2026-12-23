CREATE TABLE app_access (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    password_hash TEXT NOT NULL CHECK (char_length(password_hash) > 0),
    language TEXT NOT NULL CHECK (language IN ('nb', 'en')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO app_access (id, password_hash, language)
SELECT 1, password_hash, COALESCE(language, 'en')
FROM accounts
WHERE role = 'adult';

LOCK TABLE sessions IN ACCESS EXCLUSIVE MODE;

DELETE FROM sessions;

ALTER TABLE sessions DROP COLUMN account_role;

DROP TABLE accounts;
