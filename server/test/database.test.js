import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
    createUser,
    pool,
    query,
    sessionCookie,
    useTestDatabase,
} from "./helpers.js";

// Imported here, not at the top: modules using the database can only be
// loaded once helpers.js has started it.
const { initDatabase, resetDatabase, restoreDatabase } =
    await import("../src/db/setup.js");
const { createDump } = await import("../src/db/dump.js");

// The database itself: setting it up on start, `npm run db:reset`, and
// `npm run db:dump` / `db:restore`.

useTestDatabase();

const tables = async () =>
    (
        await query(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
        )
    ).map((row) => row.tablename);

async function dump() {
    const client = await pool.connect();
    try {
        return await createDump(client);
    } finally {
        client.release();
    }
}

// --- Setting up on server start -----------------------------------------

test("an empty database is set up from schema.sql when the server starts", async () => {
    await query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
    const log = mock.method(console, "log", () => {});
    await initDatabase();
    assert.deepEqual(await tables(), [
        "ingredients",
        "price_chain_imports",
        "prices",
        "product_chain_prices",
        "products",
        "recipe_ingredients",
        "recipe_steps",
        "recipes",
        "schema_info",
        "sessions",
        "store_locations",
        "stores",
        "users",
    ]);
    assert.match(log.mock.calls[0].arguments[0], /Empty database/);
});

test("a database set up from the current schema.sql starts and keeps its data", async () => {
    const user = await createUser();
    await initDatabase();
    const [row] = await query("SELECT id FROM users");
    assert.equal(row.id, user.id);
});

test("a database set up from a different schema.sql refuses to start", async () => {
    await query("UPDATE schema_info SET fingerprint = 'from an older schema'");
    await assert.rejects(initDatabase(), /npm run db:reset/);
});

test("a database set up before schema fingerprints refuses to start", async () => {
    await query("DROP TABLE schema_info");
    await assert.rejects(initDatabase(), /npm run db:reset/);
});

// --- Reset ------------------------------------------------------------

test("reset deletes all data and starts ids from 1 again", async () => {
    await createUser();
    await createUser();
    await resetDatabase();
    assert.deepEqual(await query("SELECT * FROM users"), []);
    assert.equal((await createUser()).id, 1);
    await initDatabase(); // and the fingerprint is current
});

// --- Dump and restore ---------------------------------------------------

const allRows = async () => ({
    users: await query("SELECT * FROM users ORDER BY id"),
    sessions: await query("SELECT * FROM sessions ORDER BY token_hash"),
    schemaInfo: await query("SELECT * FROM schema_info"),
});

test("restoring a dump brings back exactly what was dumped", async () => {
    // Values that are easy to get wrong: quotes, non-English letters,
    // binary data (with a zero byte and a quote), NULL and timestamps.
    const first = await createUser({
        username: "Šime_Đurić",
        googleEmail: "o'brien@example.com",
        password: "secret123",
    });
    await query("UPDATE users SET avatar = $2 WHERE id = $1", [
        first.id,
        Buffer.from([0, 39, 255, 92]),
    ]);
    const second = await createUser();
    await sessionCookie(first.id);
    await sessionCookie(second.id);
    const before = await allRows();

    const { sql, rowCounts, warnings } = await dump();
    assert.deepEqual(rowCounts, [
        ["ingredients", 0],
        ["recipe_ingredients", 0],
        ["recipe_steps", 0],
        ["recipes", 0],
        ["schema_info", 1],
        ["sessions", 2],
        ["store_locations", 0],
        ["users", 2],
    ]);
    assert.deepEqual(warnings, []);

    // Change things, then go back to the dump.
    await query("DELETE FROM users WHERE id = $1", [second.id]);
    await createUser();
    await restoreDatabase(sql);
    assert.deepEqual(await allRows(), before);

    // Ids continue after the restored ones.
    assert.equal((await createUser()).id, second.id + 1);
    // The unique index and the foreign key are back too.
    await assert.rejects(createUser({ username: "šime_đurić" }), {
        code: "23505",
    });
    await query("DELETE FROM users WHERE id = $1", [first.id]);
    const sessions = await query("SELECT user_id FROM sessions");
    assert.deepEqual(sessions, [{ user_id: second.id }]);
    // And the server starts on it.
    await initDatabase();
});

test("a dump also restores what schema.sql doesn't use yet", async () => {
    // An extension, an enum, a standalone sequence, both kinds of identity
    // column, a generated column, a CHECK, arrays, JSON and dates.
    await query(`
        CREATE EXTENSION citext;
        CREATE TYPE meal_kind AS ENUM ('breakfast', 'lunch', 'it''s dinner');
        CREATE SEQUENCE order_numbers START WITH 1000 INCREMENT BY 5;
        CREATE TABLE meals (
            id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            kind meal_kind NOT NULL,
            name citext UNIQUE,
            price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
            price_eur NUMERIC GENERATED ALWAYS AS (price_cents / 100.0) STORED,
            order_number INTEGER NOT NULL DEFAULT nextval('order_numbers'),
            tags TEXT[],
            details JSONB,
            eaten_on DATE,
            user_id INTEGER REFERENCES users (id) ON DELETE SET NULL
        );
        CREATE TABLE notes (
            id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            text TEXT
        );
    `);
    const user = await createUser();
    await query(
        `INSERT INTO meals (kind, name, price_cents, tags, details, eaten_on, user_id)
         VALUES ('breakfast', 'Burek', 350, '{cheese,"with, comma"}',
                 '{"spicy": false, "note": "it''s fine"}', '2026-12-01', $1),
                ('it''s dinner', 'Sarma', 1200, NULL, NULL, NULL, NULL)`,
        [user.id],
    );
    await query("INSERT INTO notes (text) VALUES ('first'), ('second')");
    const rows = async () => ({
        meals: await query("SELECT * FROM meals ORDER BY id"),
        notes: await query("SELECT * FROM notes ORDER BY id"),
    });
    const before = await rows();

    const { sql, warnings } = await dump();
    assert.deepEqual(warnings, []);
    await query("DROP TABLE meals, notes; DROP TYPE meal_kind");
    await restoreDatabase(sql);
    assert.deepEqual(await rows(), before);

    // Numbering continues where it was, and generated values are computed.
    const [meal] = await query(
        `INSERT INTO meals (kind, name, price_cents) VALUES ('lunch', 'Čevapi', 999)
         RETURNING id, order_number, price_eur`,
    );
    assert.equal(meal.id, 3);
    assert.equal(meal.order_number, 1010);
    assert.equal(Number(meal.price_eur), 9.99);
    const [note] = await query(
        "INSERT INTO notes (text) VALUES ('third') RETURNING id",
    );
    assert.equal(note.id, 3);

    // The rules came back too.
    const insertMeal = (kind, name, price) =>
        query(
            "INSERT INTO meals (kind, name, price_cents) VALUES ($1, $2, $3)",
            [kind, name, price],
        );
    await assert.rejects(insertMeal("lunch", "BUREK", 100), { code: "23505" });
    await assert.rejects(insertMeal("dessert", "Kremšnita", 100), {
        code: "22P02", // not one of the enum's values
    });
    await assert.rejects(insertMeal("lunch", "Juha", -1), { code: "23514" });
    await query("DELETE FROM users WHERE id = $1", [user.id]);
    const [burek] = await query("SELECT user_id FROM meals WHERE id = 1");
    assert.equal(burek.user_id, null);
});

test("a dump leaves out the rows the price import refills, but keeps geocoded addresses", async () => {
    await query(`
        INSERT INTO store_locations (address_key, address, city, zipcode,
                                     latitude, longitude, county, geocoded_at)
        VALUES ('ilica 1|zagreb', 'Ilica 1', 'Zagreb', '10000',
                45.8128, 15.9759, 'HR-21', '2026-12-13 15:00:00+01');
        INSERT INTO stores (chain, code, location_id) VALUES ('konzum', '0001', 1);
        INSERT INTO products (barcode, name, category_known, search_text)
        VALUES ('03850104216770', 'Prašak za pecivo', true, 'prasak za pecivo');
        INSERT INTO prices (product_id, store_id, price_cents) VALUES (1, 1, 39);
        INSERT INTO price_chain_imports (chain, archive_date, archive_updated, regions)
        VALUES ('konzum', '2026-12-13', '2026-12-13 11:18:40+01', '{HR-21}');
    `);
    const locations = await query("SELECT * FROM store_locations");

    const { sql, rowCounts, skippedTables } = await dump();
    assert.deepEqual(skippedTables, [
        "price_chain_imports",
        "prices",
        "product_chain_prices",
        "products",
        "stores",
    ]);
    assert.ok(!rowCounts.some(([table]) => skippedTables.includes(table)));
    await restoreDatabase(sql);

    assert.deepEqual(await query("SELECT * FROM store_locations"), locations);
    for (const table of skippedTables) {
        assert.deepEqual(await query(`SELECT * FROM ${table}`), [], table);
    }
    // The tables are all there, and the next import can fill them.
    const [store] = await query(
        "INSERT INTO stores (chain, code, location_id) VALUES ('spar', '1', 1) RETURNING id",
    );
    assert.equal(store.id, 2); // ids continue, as for other tables
    await initDatabase();
});

test("a dump that fails halfway leaves the database as it was", async () => {
    const { sql } = await dump();
    const user = await createUser();
    await assert.rejects(
        restoreDatabase(`${sql}\nINSERT INTO missing_table VALUES (1);`),
    );
    const users = await query("SELECT id FROM users");
    assert.deepEqual(users, [{ id: user.id }]);
});

test("the dump warns about what it can't include", async () => {
    await query("CREATE VIEW user_names AS SELECT username FROM users");
    const { warnings, sql } = await dump();
    assert.deepEqual(warnings, [
        'view "user_names" is not included in the dump',
    ]);
    assert.match(sql, /-- WARNING: not included in this dump:/);
});
