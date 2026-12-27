-- Shuts out the versions from before there were accounts. They showed every record
-- to whoever had the one password, and would now show those of all accounts.
DROP TABLE app_access;

-- They also never said whose a record was.
ALTER TABLE sessions ALTER COLUMN account_id DROP DEFAULT;
ALTER TABLE books ALTER COLUMN account_id DROP DEFAULT;

-- What one account sends has nothing to do with what another one has sent.
ALTER TABLE reading_records
    ALTER COLUMN account_id DROP DEFAULT,
    DROP CONSTRAINT reading_records_request_id_key,
    ADD CONSTRAINT reading_records_account_request_unique UNIQUE (account_id, request_id);

-- Everybody signs in with an address by now. This stops here if the records from
-- before accounts have no owner yet.
ALTER TABLE accounts ALTER COLUMN email SET NOT NULL;
