import fs from "node:fs/promises";
import pool from "../pool.js";

const file = new URL("../migrations/001-google-auth.sql", import.meta.url);
const client = await pool.connect();
try {
    await client.query(await fs.readFile(file, "utf8"));
    console.log(
        "Google auth migration applied. Existing users and sessions kept.",
    );
} catch (error) {
    await client.query("ROLLBACK");
    console.error("Google auth migration failed:", error.message);
    process.exitCode = 1;
} finally {
    client.release();
    await pool.end();
}
