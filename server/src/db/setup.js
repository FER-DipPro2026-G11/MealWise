import crypto from "node:crypto";
import fs from "node:fs/promises";
import pool from "./pool.js";

const SCHEMA_FILE = new URL("./schema.sql", import.meta.url);
const SEED_FILE = new URL("./seed.sql", import.meta.url);

// Arbitrary constant; makes sure only one process sets up the database at a time.
const SETUP_LOCK_ID = 7_315_002;

// The SQL without `--` comments and with whitespace collapsed, so editing
// comments or formatting doesn't count as a schema change.
function stripSql(sql) {
    return sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
}

async function readSqlFiles() {
    return Promise.all(
        [SCHEMA_FILE, SEED_FILE].map((file) => fs.readFile(file, "utf8")),
    );
}

// Identifies the current schema.sql + seed.sql. Stored in the database by
// applySchemaAndSeed, so server start can tell if the database is outdated.
async function schemaFingerprint() {
    const hash = crypto.createHash("sha256");
    for (const sql of await readSqlFiles()) hash.update(stripSql(sql) + "\0");
    return hash.digest("hex");
}

async function applySchemaAndSeed(client) {
    for (const sql of await readSqlFiles()) {
        if (stripSql(sql) !== "") await client.query(sql);
    }
    await client.query("CREATE TABLE schema_info (fingerprint TEXT NOT NULL)");
    await client.query("INSERT INTO schema_info (fingerprint) VALUES ($1)", [
        await schemaFingerprint(),
    ]);
}

// Runs fn inside one transaction: if any statement fails, nothing changes.
async function inTransaction(fn) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock($1)", [SETUP_LOCK_ID]);
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
}

async function hasTables(client) {
    const { rows } = await client.query(`
        SELECT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public'
        ) AS has_tables
    `);
    return rows[0].has_tables;
}

// Fingerprint the database was set up with, or null if it has none (set up
// before fingerprints existed).
async function storedFingerprint(client) {
    const { rows } = await client.query(
        "SELECT to_regclass('public.schema_info') IS NOT NULL AS exists",
    );
    if (!rows[0].exists) return null;
    const result = await client.query("SELECT fingerprint FROM schema_info");
    return result.rows[0]?.fingerprint ?? null;
}

// Called on server start: sets up a brand-new database, and refuses to start
// on one set up from a different schema.sql/seed.sql. There are no
// migrations: schema changes need `npm run db:reset`.
export async function initDatabase() {
    const status = await inTransaction(async (client) => {
        if (!(await hasTables(client))) {
            await applySchemaAndSeed(client);
            return "created";
        }
        const current = await schemaFingerprint();
        return (await storedFingerprint(client)) === current
            ? "current"
            : "outdated";
    });
    if (status === "created") {
        console.log("Empty database: created schema and inserted seed data");
    }
    if (status === "outdated") {
        throw new Error(
            "The database was set up from a different schema.sql/seed.sql. " +
                "Run `npm run db:reset` to recreate it (deletes all data).",
        );
    }
}

// Deletes everything in the database: tables, data, types, sequences...
async function dropEverything(client) {
    await client.query("DROP SCHEMA public CASCADE");
    await client.query("CREATE SCHEMA public");
}

// Starts over from schema.sql and seed.sql.
export async function resetDatabase() {
    await inTransaction(async (client) => {
        await dropEverything(client);
        await applySchemaAndSeed(client);
    });
}

// Replaces everything with a dump from `npm run db:dump`. Deleting and
// loading happen in one transaction: if the dump fails halfway, the old
// database is left exactly as it was.
export async function restoreDatabase(dumpSql) {
    await inTransaction(async (client) => {
        await dropEverything(client);
        await client.query(dumpSql);
    });
}
