import pool, { query } from "../db/pool.js";

export async function hasGoogleIdentity(userId) {
    const { rows } = await query(
        "SELECT 1 FROM google_identities WHERE user_id = $1",
        [userId],
    );
    return rows.length > 0;
}

//the subject lock serializes simultaneous first logins from the same Google account
//the existing unique user indexes also protect against concurrent local sign-ups
export async function resolveGoogleUser({ sub, email, username }) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query(
            "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
            [`google:${sub}`],
        );
        const existing = await client.query(
            `SELECT u.id, u.username, u.email, u.avatar IS NOT NULL AS "hasAvatar"
             FROM google_identities g JOIN users u ON u.id = g.user_id
             WHERE g.google_sub = $1`,
            [sub],
        );
        if (existing.rows[0]) {
            await client.query("COMMIT");
            return { user: existing.rows[0] };
        }

        const matchingEmail = await client.query(
            "SELECT 1 FROM users WHERE lower(email) = lower($1)",
            [email],
        );
        if (matchingEmail.rows.length) {
            await client.query("COMMIT");
            return { error: "GOOGLE_ACCOUNT_EXISTS" };
        }
        if (!username) {
            await client.query("COMMIT");
            return { needsUsername: true };
        }

        const { rows } = await client.query(
            `INSERT INTO users (username, email, password_hash) VALUES ($1, $2, NULL)
             RETURNING id, username, email, false AS "hasAvatar"`,
            [username, email],
        );
        await client.query(
            "INSERT INTO google_identities (google_sub, user_id) VALUES ($1, $2)",
            [sub, rows[0].id],
        );
        await client.query("COMMIT");
        return { user: rows[0] };
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") {
            return {
                error:
                    error.constraint === "users_username_lower_idx"
                        ? "USERNAME_TAKEN"
                        : "GOOGLE_ACCOUNT_EXISTS",
            };
        }
        throw error;
    } finally {
        client.release();
    }
}

export async function linkGoogleIdentity(userId, sub) {
    const { rows } = await query(
        `INSERT INTO google_identities (google_sub, user_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING RETURNING user_id`,
        [sub, userId],
    );
    if (rows.length) return true;

    // Repeating the same link is harmless; a different user/subject is a conflict.
    const existing = await query(
        "SELECT 1 FROM google_identities WHERE google_sub = $1 AND user_id = $2",
        [sub, userId],
    );
    return existing.rows.length > 0;
}
