-- The second step of the administrator: an app that shows six digits, made from a
-- secret it shares with the server. The secret alone opens nothing.
CREATE TABLE admin_authenticator (
    account_id BIGINT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
    secret BYTEA NOT NULL CHECK (octet_length(secret) = 20),
    -- Empty until the app has shown a right code.
    confirmed_at TIMESTAMPTZ,
    -- The half minute of the last code that was used. No code works twice.
    last_step BIGINT
);

-- Until when the admin area is open in this session.
ALTER TABLE sessions ADD COLUMN admin_until TIMESTAMPTZ;

-- What has happened to the accounts. It names them by number only, and the number
-- stays when the account is gone.
CREATE TABLE security_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    happened_at TIMESTAMPTZ NOT NULL,
    kind TEXT NOT NULL,
    account_id BIGINT
);
