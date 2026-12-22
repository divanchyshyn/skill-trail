ALTER TABLE accounts DROP CONSTRAINT accounts_check;

ALTER TABLE accounts ADD CONSTRAINT accounts_role_language_check CHECK (
    (role = 'child' AND language IS NOT NULL)
    OR role = 'adult'
);
