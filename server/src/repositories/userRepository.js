import { query } from "../db/pool.js";

// A user as the routes use it (req.user): no password hash, only whether
// there is one.
export const USER_COLUMNS = `id, username, google_email AS "googleEmail",
    password_hash IS NOT NULL AS "hasPassword",
    avatar IS NOT NULL AS "hasAvatar"`;

// Postgres error codes the routes handle.
export const UNIQUE_VIOLATION = "23505";
// The users table's CHECK: the last way to sign in can't be removed.
export const CHECK_VIOLATION = "23514";

// The user signing in with this Google account, or null if there is none
// yet. Also saves the email Google has now, in case it changed.
export async function findGoogleUser({ sub, email }) {
    const { rows } = await query(
        `UPDATE users SET google_email = $2 WHERE google_sub = $1
         RETURNING ${USER_COLUMNS}`,
        [sub, email],
    );
    return rows[0] ?? null;
}

// Returns null if this Google account already has a user (created by
// another request at the same moment). Throws a pg error with code "23505"
// if the username is taken (err.constraint is "users_username_lower_idx").
export async function createGoogleUser({ sub, email, username }) {
    const { rows } = await query(
        `INSERT INTO users (google_sub, username, google_email)
         VALUES ($1, $2, $3)
         ON CONFLICT (google_sub) DO NOTHING
         RETURNING ${USER_COLUMNS}`,
        [sub, username, email],
    );
    return rows[0] ?? null;
}

// Throws a pg error with code "23505" if the username is taken.
export async function createPasswordUser({ username, passwordHash }) {
    const { rows } = await query(
        `INSERT INTO users (username, password_hash) VALUES ($1, $2)
         RETURNING ${USER_COLUMNS}`,
        [username, passwordHash],
    );
    return rows[0];
}

// The user with this username (any case) and their password hash
// (passwordHash, null if they have none), or null if there's no such user.
export async function findUserByUsername(username) {
    const { rows } = await query(
        `SELECT ${USER_COLUMNS}, password_hash AS "passwordHash" FROM users
         WHERE lower(username) = lower($1)`,
        [username],
    );
    return rows[0] ?? null;
}

// The user's password hash, or null if they have none.
export async function findPasswordHash(userId) {
    const { rows } = await query(
        "SELECT password_hash FROM users WHERE id = $1",
        [userId],
    );
    return rows[0]?.password_hash ?? null;
}

// Sets a new password hash, or with null removes the password. Returns the
// updated user. Throws a pg error with code "23514" if that would leave the
// user without a way to sign in.
export async function setPasswordHash(userId, passwordHash) {
    const { rows } = await query(
        `UPDATE users SET password_hash = $2 WHERE id = $1
         RETURNING ${USER_COLUMNS}`,
        [userId, passwordHash],
    );
    return rows[0];
}

// Links a Google account to the user. Returns the updated user, or null if
// the user has one linked already. Throws a pg error with code "23505" if
// the Google account belongs to another user.
export async function linkGoogle(userId, { sub, email }) {
    const { rows } = await query(
        `UPDATE users SET google_sub = $2, google_email = $3
         WHERE id = $1 AND google_sub IS NULL
         RETURNING ${USER_COLUMNS}`,
        [userId, sub, email],
    );
    return rows[0] ?? null;
}

// Returns the updated user. Throws a pg error with code "23514" if the user
// has no password to sign in with instead.
export async function unlinkGoogle(userId) {
    const { rows } = await query(
        `UPDATE users SET google_sub = NULL, google_email = NULL WHERE id = $1
         RETURNING ${USER_COLUMNS}`,
        [userId],
    );
    return rows[0];
}

// Deletes the user and, through ON DELETE CASCADE, their sessions.
export async function deleteUser(userId) {
    await query("DELETE FROM users WHERE id = $1", [userId]);
}

// Returns the updated user. Throws a pg error with code "23505" if the
// username is taken by someone else.
export async function setUsername(userId, username) {
    const { rows } = await query(
        `UPDATE users SET username = $2 WHERE id = $1
         RETURNING ${USER_COLUMNS}`,
        [userId, username],
    );
    return rows[0];
}

// Returns the avatar image as a Buffer, or null if the user has none.
export async function findAvatar(userId) {
    const { rows } = await query("SELECT avatar FROM users WHERE id = $1", [
        userId,
    ]);
    return rows[0]?.avatar ?? null;
}

// Sets (or with null, removes) the user's avatar.
export async function setAvatar(userId, image) {
    await query("UPDATE users SET avatar = $2 WHERE id = $1", [userId, image]);
}
