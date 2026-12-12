-- The whole database schema. There are no migrations: after changing this
-- file (or seed.sql), run `npm run db:reset` to recreate the database.

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    google_sub TEXT NOT NULL UNIQUE, -- Google's id for the account; how users sign in
    username TEXT NOT NULL, -- as typed; unique ignoring case (index below)
    email TEXT NOT NULL, -- from Google, updated on every sign-in; not unique
    avatar BYTEA -- 512x512 WebP with transparency, NULL if none
);
CREATE UNIQUE INDEX users_username_lower_idx ON users (lower(username));

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE price_archive_state (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id), -- ensures at most one row
    archive_date DATE NOT NULL, -- the day the prices are for
    archive_updated TIMESTAMPTZ NOT NULL, -- when the archive was published
    imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
