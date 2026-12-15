import crypto from "node:crypto";
import { query } from "../db/pool.js";
import { USER_COLUMNS } from "./userRepository.js";

export const SESSION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

// Returns the raw token for the cookie; only its hash goes in the database.
export async function createSession(userId) {
    const token = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);
    await query(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
        [hashToken(token), userId, expiresAt],
    );
    return { token, expiresAt };
}

export async function findUserBySessionToken(token) {
    const { rows } = await query(
        `SELECT ${USER_COLUMNS} FROM users WHERE id = (
             SELECT user_id FROM sessions
             WHERE token_hash = $1 AND expires_at > now()
         )`,
        [hashToken(token)],
    );
    return rows[0] ?? null;
}

export async function deleteSession(token) {
    await query("DELETE FROM sessions WHERE token_hash = $1", [
        hashToken(token),
    ]);
}

// Signs the user out everywhere except with this token (the session that
// asks, e.g. after changing the password).
export async function deleteOtherSessions(userId, token) {
    await query(
        "DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2",
        [userId, hashToken(token)],
    );
}

export async function deleteExpiredSessions() {
    await query("DELETE FROM sessions WHERE expires_at <= now()");
}
