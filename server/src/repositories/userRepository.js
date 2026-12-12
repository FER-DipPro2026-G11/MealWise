import { query } from "../db/pool.js";

const USER_COLUMNS = `id, username, email, avatar IS NOT NULL AS "hasAvatar"`;

// The user signing in with this Google account, or null if there is none
// yet. Also saves the email Google has now, in case it changed.
export async function findGoogleUser({ sub, email }) {
    const { rows } = await query(
        `UPDATE users SET email = $2 WHERE google_sub = $1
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
        `INSERT INTO users (google_sub, username, email) VALUES ($1, $2, $3)
         ON CONFLICT (google_sub) DO NOTHING
         RETURNING ${USER_COLUMNS}`,
        [sub, username, email],
    );
    return rows[0] ?? null;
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
