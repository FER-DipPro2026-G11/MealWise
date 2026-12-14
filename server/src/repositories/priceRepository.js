import pool, { query } from "../db/pool.js";

// Rows per INSERT when loading many: few round trips, modest statements.
const BATCH_SIZE = 5000;

function batches(items) {
    const result = [];
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
        result.push(items.slice(i, i + BATCH_SIZE));
    }
    return result;
}

// Runs fn(client) in one transaction: if it throws, nothing it did is kept.
// fn must use only that client: on the test database (PGlite) every other
// connection waits for the transaction to end.
export async function inTransaction(fn) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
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

// --- Only one server at a time -----------------------------------------------

// Arbitrary constant (as SETUP_LOCK_ID in db/setup.js): the advisory lock of
// price updates.
const PRICE_UPDATE_LOCK_ID = 7_315_003;

// Runs fn() while holding the price update lock, so servers sharing the
// database (say, the deployed one and one run locally) never import at the
// same time: their imports would wait on each other's rows and deadlock.
// Returns { ran: true, result } with fn's result, or { ran: false } without
// running it if another server holds the lock. The lock belongs to one pool
// connection, kept for as long as fn runs; Postgres drops it by itself if
// that connection or the server goes away.
export async function withPriceUpdateLock(fn) {
    const client = await pool.connect();
    // A connection lost while held doesn't come back through a query: without
    // a listener its error would crash the server.
    let broken = false;
    const onError = () => {
        broken = true;
    };
    client.on("error", onError);
    const lockQuery = async (fnName) => {
        try {
            const { rows } = await client.query(
                `SELECT ${fnName}($1) AS done`,
                [PRICE_UPDATE_LOCK_ID],
            );
            return rows[0].done;
        } catch (err) {
            broken = true;
            throw err;
        }
    };
    try {
        if (!(await lockQuery("pg_try_advisory_lock"))) return { ran: false };
        try {
            return { ran: true, result: await fn() };
        } finally {
            // If unlocking fails, closing the connection (below) unlocks.
            if (!broken) {
                await lockQuery("pg_advisory_unlock").catch(() => {});
            }
        }
    } finally {
        client.off("error", onError);
        client.release(broken);
    }
}

// --- Import state ---------------------------------------------------------

// Imported chains: Map of chain -> { archiveDate ("YYYY-MM-DD"),
// archiveUpdated (Date), regions }.
export async function getChainImports() {
    const { rows } = await query(
        `SELECT chain, archive_date::text AS "archiveDate",
                archive_updated AS "archiveUpdated", regions
         FROM price_chain_imports`,
    );
    return new Map(rows.map(({ chain, ...row }) => [chain, row]));
}

// Records that the chain's prices now come from this archive.
export async function saveChainImport(client, chain, archive, regions) {
    await client.query(
        `INSERT INTO price_chain_imports (chain, archive_date, archive_updated, regions)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (chain) DO UPDATE
         SET archive_date = EXCLUDED.archive_date,
             archive_updated = EXCLUDED.archive_updated,
             regions = EXCLUDED.regions,
             imported_at = now()`,
        [chain, archive.date, archive.updated, regions],
    );
}

// Deletes everything of these chains: stores, their prices, import state.
export async function deleteChains(chains) {
    await inTransaction(async (client) => {
        await client.query("DELETE FROM stores WHERE chain = ANY($1)", [
            chains,
        ]);
        for (const table of ["product_chain_prices", "price_chain_imports"]) {
            await client.query(`DELETE FROM ${table} WHERE chain = ANY($1)`, [
                chains,
            ]);
        }
    });
}

// --- Locations ------------------------------------------------------------

// Adds the addresses that aren't saved yet: [{ key, address, city, zipcode }]
// with unique keys; zipcode is null unless a chain published it, and then
// replaces a saved one. Returns every one of them as saved: Map of key ->
// { id, zipcode, county, needsGeocoding }. Addresses not found at all are
// looked up again after 30 days, in case the map got them meanwhile.
export async function saveLocations(locations) {
    const saved = new Map();
    for (const batch of batches(locations)) {
        const { rows } = await query(
            `INSERT INTO store_locations (address_key, address, city, zipcode)
             SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[])
             ON CONFLICT (address_key) DO UPDATE
             SET zipcode = COALESCE(EXCLUDED.zipcode, store_locations.zipcode)
             RETURNING id, address_key AS key, zipcode, county,
                       geocoded_at IS NULL OR (county IS NULL
                           AND geocoded_at < now() - interval '30 days')
                           AS "needsGeocoding"`,
            [
                batch.map((l) => l.key),
                batch.map((l) => l.address),
                batch.map((l) => l.city),
                batch.map((l) => l.zipcode),
            ],
        );
        for (const { key, ...row } of rows) saved.set(key, row);
    }
    return saved;
}

// Saves a geocoding result (see geocoder.js; null = not found). A zipcode
// already saved stays; otherwise the geocoder's, else fallbackZipcode.
export async function saveGeocoding(id, result, fallbackZipcode) {
    const { rows } = await query(
        `UPDATE store_locations
         SET latitude = $2, longitude = $3, county = $4,
             zipcode = COALESCE(zipcode, $5, $6), geocoded_at = now()
         WHERE id = $1
         RETURNING zipcode, county`,
        [
            id,
            result?.latitude ?? null,
            result?.longitude ?? null,
            result?.county ?? null,
            result?.zipcode ?? null,
            fallbackZipcode,
        ],
    );
    return rows[0];
}

// --- One chain's import (all inside its transaction) ----------------------

// Saves the chain's stores ([{ code, type, locationId }]) and deletes its
// stores not among them, with their prices. Returns Map of code -> store id.
export async function replaceStores(client, chain, stores) {
    await client.query(
        "DELETE FROM stores WHERE chain = $1 AND code <> ALL($2::text[])",
        [chain, stores.map((s) => s.code)],
    );
    const ids = new Map();
    for (const batch of batches(stores)) {
        const { rows } = await client.query(
            `INSERT INTO stores (chain, code, type, location_id)
             SELECT $1, * FROM unnest($2::text[], $3::text[], $4::int[])
             ON CONFLICT (chain, code) DO UPDATE
             SET type = EXCLUDED.type, location_id = EXCLUDED.location_id
             RETURNING id, code`,
            [
                chain,
                batch.map((s) => s.code),
                batch.map((s) => s.type),
                batch.map((s) => s.locationId),
            ],
        );
        for (const { id, code } of rows) ids.set(code, id);
    }
    return ids;
}

// Adds or updates products ([{ key, name, brand, unit, quantity,
// categoryKnown, searchText }] with unique keys; key = products.barcode).
// Rows that wouldn't change aren't rewritten. Returns Map of key -> id.
export async function saveProducts(client, products) {
    const ids = new Map();
    for (const batch of batches(products)) {
        const keys = batch.map((p) => p.key);
        await client.query(
            `INSERT INTO products (barcode, name, brand, unit, quantity,
                                   category_known, search_text)
             SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[],
                                  $5::text[], $6::boolean[], $7::text[])
             ON CONFLICT (barcode) DO UPDATE
             SET name = EXCLUDED.name, brand = EXCLUDED.brand,
                 unit = EXCLUDED.unit, quantity = EXCLUDED.quantity,
                 category_known = EXCLUDED.category_known,
                 search_text = EXCLUDED.search_text
             WHERE (products.name, products.brand, products.unit,
                    products.quantity, products.category_known)
                   IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.brand, EXCLUDED.unit,
                                     EXCLUDED.quantity, EXCLUDED.category_known)`,
            [
                keys,
                batch.map((p) => p.name),
                batch.map((p) => p.brand),
                batch.map((p) => p.unit),
                batch.map((p) => p.quantity),
                batch.map((p) => p.categoryKnown),
                batch.map((p) => p.searchText),
            ],
        );
        const { rows } = await client.query(
            "SELECT id, barcode FROM products WHERE barcode = ANY($1::text[])",
            [keys],
        );
        for (const { id, barcode } of rows) ids.set(barcode, id);
    }
    return ids;
}

// Sets prices: [{ storeId, productId, priceCents, unitPriceCents }], each
// store and product at most once. Only new and changed prices are written:
// rewriting unchanged rows would leave the space of the old ones behind.
export async function savePrices(client, prices) {
    for (const batch of batches(prices)) {
        await client.query(
            `INSERT INTO prices (store_id, product_id, price_cents, unit_price_cents)
             SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::int[])
             ON CONFLICT (store_id, product_id) DO UPDATE
             SET price_cents = EXCLUDED.price_cents,
                 unit_price_cents = EXCLUDED.unit_price_cents
             WHERE (prices.price_cents, prices.unit_price_cents)
                   IS DISTINCT FROM (EXCLUDED.price_cents, EXCLUDED.unit_price_cents)`,
            [
                batch.map((p) => p.storeId),
                batch.map((p) => p.productId),
                batch.map((p) => p.priceCents),
                batch.map((p) => p.unitPriceCents),
            ],
        );
    }
}

// Deletes the store's prices of products not among productIds (ones the
// archive no longer lists for it).
export async function deleteOtherPrices(client, storeId, productIds) {
    await client.query(
        `DELETE FROM prices p
         WHERE p.store_id = $1 AND NOT EXISTS (
             SELECT 1 FROM unnest($2::int[]) AS listed (id)
             WHERE listed.id = p.product_id)`,
        [storeId, productIds],
    );
}

// Sums up the chain's prices into product_chain_prices (after they're saved).
export async function summarizeChainPrices(client, chain) {
    await client.query("DELETE FROM product_chain_prices WHERE chain = $1", [
        chain,
    ]);
    await client.query(
        `INSERT INTO product_chain_prices
             (product_id, chain, min_price_cents, max_price_cents, store_count)
         SELECT pr.product_id, $1, min(pr.price_cents), max(pr.price_cents), count(*)
         FROM prices pr JOIN stores s ON s.id = pr.store_id
         WHERE s.chain = $1
         GROUP BY pr.product_id`,
        [chain],
    );
}

// --- After importing ------------------------------------------------------

// Deletes products no store sells anymore. Returns how many.
export async function deleteUnsoldProducts() {
    const { rowCount } = await query(
        `DELETE FROM products p
         WHERE NOT EXISTS (SELECT 1 FROM prices WHERE product_id = p.id)`,
    );
    return rowCount;
}

// Makes the space of deleted rows reusable (and refreshes the planner's
// statistics), so replacing one chain's prices after another doesn't grow
// the tables by more than one chain. Can't run inside a transaction.
export async function vacuumPriceTables() {
    await query(
        "VACUUM (ANALYZE) prices, product_chain_prices, products, stores",
    );
}
