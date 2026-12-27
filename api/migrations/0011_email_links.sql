-- Links that are sent by email. Whoever opens one has shown that the address is theirs.
-- Only the hash of the secret in the link is stored, so this table opens nothing.
CREATE TABLE email_links (
    token_hash BYTEA PRIMARY KEY,
    purpose TEXT NOT NULL CHECK (purpose IN ('invite', 'password', 'email')),
    -- Where the link went. For 'email' this is the new address of the account.
    email TEXT NOT NULL CHECK (
        email = lower(email)
        AND email ~ '^[!-~]+@[!-~]+$'
        AND char_length(email) <= 254
    ),
    -- An invitation is for somebody who has no account yet.
    account_id BIGINT REFERENCES accounts (id) ON DELETE CASCADE,
    language TEXT NOT NULL CHECK (language IN ('nb', 'en')),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK ((purpose = 'invite') = (account_id IS NULL))
);

-- A new link takes the place of the one before it.
CREATE UNIQUE INDEX email_links_one_invitation ON email_links (email) WHERE purpose = 'invite';
CREATE UNIQUE INDEX email_links_one_of_each ON email_links (account_id, purpose);

-- When an email was sent, to stay within what is free. It never says to which address.
CREATE TABLE sent_emails (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sent_at TIMESTAMPTZ NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('invite', 'password', 'email', 'notice')),
    account_id BIGINT REFERENCES accounts (id) ON DELETE SET NULL
);
