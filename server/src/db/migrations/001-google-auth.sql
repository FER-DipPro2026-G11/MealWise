BEGIN;

-- Serialize this migration with the existing schema setup/reset helpers
SELECT pg_advisory_xact_lock(7315002);

ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE IF NOT EXISTS google_identities (
    google_sub TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE
);

COMMIT;
