import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { after, before, beforeEach, mock, test } from "node:test";
import yazl from "yazl";
import { query, useTestDatabase } from "./helpers.js";

// Imported here, not at the top: modules using the database can only be
// loaded once helpers.js has started it.
const { createPriceUpdater } = await import("../src/prices/priceUpdater.js");
const { openArchive } = await import("../src/prices/archive.js");

// Importing prices (prices/priceUpdater.js and priceImporter.js) from
// archives like api.cijene.dev's, into the real schema. The API and the
// geocoder are faked; the archives are real zips.

useTestDatabase();

let tmpDir;
before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mealwise-price-test-"));
});
after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
beforeEach(() => {
    // The import reports progress; keep test output readable.
    for (const method of ["log", "warn", "error"]) {
        mock.method(console, method, () => {});
    }
});

// --- Archives -------------------------------------------------------------

const COLUMNS = {
    stores: ["store_id", "type", "address", "city", "zipcode"],
    products: [
        "product_id",
        "barcode",
        "name",
        "brand",
        "category",
        "unit",
        "quantity",
    ],
    prices: [
        "store_id",
        "product_id",
        "price",
        "unit_price",
        "best_price_30",
        "anchor_price",
        "special_price",
        "available",
        "special_sale_type",
        "anchor_price_date",
    ],
};

function csv(columns, rows) {
    const field = (value) => {
        const text = String(value ?? "");
        return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    const lines = rows.map((row) =>
        columns.map((c) => field(row[c])).join(","),
    );
    return [columns.join(","), ...lines].join("\n") + "\n";
}

// Writes a zip of the chains' files: { chain: { stores, products, prices } }
// with rows as objects (missing columns are empty), or a string for a file's
// raw text.
async function writeArchive(file, chains) {
    const zip = new yazl.ZipFile();
    for (const [chain, files] of Object.entries(chains)) {
        for (const name of ["stores", "products", "prices"]) {
            const content = files[name] ?? [];
            const text =
                typeof content === "string"
                    ? content
                    : csv(COLUMNS[name], content);
            zip.addBuffer(Buffer.from(text), `${chain}/${name}.csv`);
        }
    }
    zip.end();
    await pipeline(zip.outputStream, fs.createWriteStream(file));
}

// The fake api.cijene.dev: publish() makes an archive the newest one.
const api = {
    latest: null,
    file: null,
    downloads: 0,
    fetchLatestArchive: async () => api.latest,
    async downloadArchive(archive, dest) {
        api.downloads += 1;
        await fs.promises.copyFile(api.file, dest);
        return true;
    },
};
let archiveCount = 0;

async function publish(chains, date = "2026-12-13") {
    archiveCount += 1;
    const file = path.join(tmpDir, `archive-${archiveCount}.zip`);
    await writeArchive(file, chains);
    api.file = file;
    api.latest = {
        date,
        url: `https://api.example/${date}.zip`,
        size: fs.statSync(file).size,
        updated: new Date(Date.UTC(2026, 11, 13, 14, archiveCount)),
    };
}
beforeEach(() => {
    api.latest = null;
    api.downloads = 0;
});

// A fake geocoder that knows a few cities' counties (any street in them is
// found) and records what it was asked. Addresses in `failing` throw.
function fakeGeocoder({ failing = [] } = {}) {
    const counties = { zagreb: "HR-21", karlovac: "HR-04", split: "HR-17" };
    const calls = [];
    async function geocode(input) {
        calls.push(input);
        if (failing.includes(input.address)) throw new Error("geocoder down");
        const county = counties[input.city.toLowerCase()];
        return county
            ? { latitude: 45.8, longitude: 15.9, county, zipcode: null }
            : null;
    }
    return { geocode, calls };
}

// An updater for Zagreb and Karlovac counties (as configured) and the given
// chains, first in order.
function updater({
    chains = ["konzum", "spar"],
    geocoder = fakeGeocoder(),
} = {}) {
    return createPriceUpdater({
        chains,
        regions: ["HR-21", "HR-01", "HR-04"],
        geocode: geocoder.geocode,
        api,
        downloadDir: path.join(tmpDir, "downloads"),
    });
}

// --- Reading the database -------------------------------------------------

const storesInDb = () =>
    query(
        `SELECT s.chain, s.code, s.type, l.address, l.city, l.zipcode, l.county
         FROM stores s JOIN store_locations l ON l.id = s.location_id
         ORDER BY s.chain, s.code`,
    );

const productsInDb = () =>
    query(
        `SELECT barcode, name, brand, unit, quantity, category_known AS "categoryKnown"
         FROM products ORDER BY barcode`,
    );

// Prices as "chain/store barcode": cents (or [cents, unit price cents]).
async function pricesInDb() {
    const rows = await query(
        `SELECT s.chain, s.code, p.barcode, pr.price_cents, pr.unit_price_cents
         FROM prices pr
         JOIN stores s ON s.id = pr.store_id
         JOIN products p ON p.id = pr.product_id`,
    );
    return Object.fromEntries(
        rows
            .map((r) => [
                `${r.chain}/${r.code} ${r.barcode}`,
                r.unit_price_cents === null
                    ? r.price_cents
                    : [r.price_cents, r.unit_price_cents],
            ])
            .sort(([a], [b]) => a.localeCompare(b)),
    );
}

// The digits with a valid check digit added: a barcode shared by chains.
function ean(digits) {
    let sum = 0;
    let weight = 3;
    for (let i = digits.length - 1; i >= 0; i--) {
        sum += Number(digits[i]) * weight;
        weight = 4 - weight;
    }
    return digits + ((10 - (sum % 10)) % 10);
}
const MILK = ean("385000000001");
const BREAD = ean("385000000002");
const SHAMPOO = ean("385000000003");

// --- Reading the archive ----------------------------------------------------

test("an archive is read straight from the zip, quoted fields included", async () => {
    const file = path.join(tmpDir, "read.zip");
    await writeArchive(file, {
        lidl: {
            products: [
                { product_id: "10", name: 'Voda s okusom limuna, "gazirana"' },
            ],
        },
        konzum: {},
    });
    const archive = await openArchive(file);
    try {
        assert.deepEqual(archive.chains, ["konzum", "lidl"]);
        const rows = [];
        for await (const row of archive.rows("lidl", "products"))
            rows.push(row);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].name, 'Voda s okusom limuna, "gazirana"');
        assert.equal(rows[0].barcode, "");
        await assert.rejects(
            archive.rows("spar", "stores").next(),
            /no spar\/stores\.csv/,
        );
    } finally {
        archive.close();
    }
});

// --- Stores -----------------------------------------------------------------

test("stores of the configured chains in the configured counties are imported", async () => {
    await publish({
        konzum: {
            stores: [
                {
                    store_id: "0001",
                    type: "super",
                    address: "Ilica 1",
                    city: "Zagreb",
                    zipcode: "10000",
                },
                {
                    store_id: "0002",
                    type: "mali",
                    address: "Riva 5",
                    city: "Split",
                    zipcode: "21000",
                },
                { store_id: "0003", type: "webshop" },
                {
                    store_id: "0004",
                    type: "maxi",
                    address: "Bilo gdje 1",
                    city: "Nigdjevo",
                },
            ],
            products: [{ product_id: "1", barcode: MILK, name: "Mlijeko" }],
            prices: ["0001", "0002", "0004"].map((store) => ({
                store_id: store,
                product_id: "1",
                price: "1.29",
            })),
        },
        lidl: {
            stores: [
                {
                    store_id: "1",
                    address: "Ilica 2",
                    city: "Zagreb",
                    zipcode: "10000",
                },
            ],
        },
    });
    const result = await updater({ chains: ["konzum"] }).check();
    assert.deepEqual(result, {
        status: "imported",
        date: "2026-12-13",
        imported: ["konzum"],
        failed: [],
        missing: [],
    });
    // Split is in another county, Nigdjevo couldn't be found.
    assert.deepEqual(await storesInDb(), [
        {
            chain: "konzum",
            code: "0001",
            type: "super",
            address: "Ilica 1",
            city: "Zagreb",
            zipcode: "10000",
            county: "HR-21",
        },
    ]);
    assert.deepEqual(await pricesInDb(), { [`konzum/0001 0${MILK}`]: 129 });
    // Every address was looked up, and is kept for next time.
    const locations = await query(
        "SELECT city, county FROM store_locations ORDER BY city",
    );
    assert.deepEqual(locations, [
        { city: "Nigdjevo", county: null },
        { city: "Split", county: "HR-17" },
        { city: "Zagreb", county: "HR-21" },
    ]);
    const [state] = await query("SELECT * FROM price_chain_imports");
    assert.equal(state.chain, "konzum");
    assert.deepEqual(state.regions, ["HR-21", "HR-01", "HR-04"]);
});

test("missing zipcodes are filled in from other chains' stores and the geocoder", async () => {
    await publish({
        // Konzum publishes zipcodes; Spar doesn't. Zagreb has two zipcodes,
        // Karlovac one.
        konzum: {
            stores: [
                {
                    store_id: "1",
                    address: "Ilica 1",
                    city: "Zagreb",
                    zipcode: "10000",
                },
                {
                    store_id: "2",
                    address: "Avenija 7",
                    city: "Zagreb",
                    zipcode: "10020",
                },
                {
                    store_id: "3",
                    address: "Trg 1",
                    city: "Karlovac",
                    zipcode: "47000",
                },
            ],
        },
        spar: {
            stores: [
                // The same address as Konzum's, written differently.
                { store_id: "a", address: "ILICA  1", city: "zagreb" },
                { store_id: "b", address: "Nova 2", city: "Karlovac" },
                { store_id: "c", address: "Nova 3", city: "Zagreb" },
            ],
        },
    });
    const geocoder = fakeGeocoder();
    await updater({ geocoder }).check();

    const zipcodes = Object.fromEntries(
        (await storesInDb()).map((s) => [`${s.chain}/${s.code}`, s.zipcode]),
    );
    assert.deepEqual(zipcodes, {
        "konzum/1": "10000",
        "konzum/2": "10020",
        "konzum/3": "47000",
        "spar/a": "10000", // the same place as konzum/1
        "spar/b": "47000", // the only zipcode in Karlovac
        "spar/c": null, // Zagreb has several, and the geocoder gave none
    });
    // Both stores at Ilica 1 are one location, looked up once, and the
    // geocoder got the zipcodes as hints.
    assert.equal(
        (await query("SELECT count(*)::int AS n FROM store_locations"))[0].n,
        5,
    );
    assert.deepEqual(
        geocoder.calls
            .map((c) => `${c.address}, ${c.zipcode ?? "-"} ${c.city}`)
            .sort(),
        [
            "Avenija 7, 10020 Zagreb",
            "Ilica 1, 10000 Zagreb",
            "Nova 2, 47000 Karlovac",
            "Nova 3, - Zagreb",
            "Trg 1, 47000 Karlovac",
        ],
    );
});

test("addresses are geocoded once; ones that fail are tried again next import", async () => {
    const chains = (price) => ({
        konzum: {
            stores: [
                { store_id: "1", address: "Ilica 1", city: "Zagreb" },
                { store_id: "2", address: "Kriva 9", city: "Zagreb" },
            ],
            products: [{ product_id: "1", barcode: MILK, name: "Mlijeko" }],
            prices: ["1", "2"].map((store) => ({
                store_id: store,
                product_id: "1",
                price,
            })),
        },
    });
    await publish(chains("1.29"));
    const failing = fakeGeocoder({ failing: ["Kriva 9"] });
    await updater({ chains: ["konzum"], geocoder: failing }).check();
    // The store that couldn't be placed is left out for now.
    assert.deepEqual(await pricesInDb(), { [`konzum/1 0${MILK}`]: 129 });

    await publish(chains("1.19"), "2026-12-14");
    const working = fakeGeocoder();
    await updater({ chains: ["konzum"], geocoder: working }).check();
    assert.deepEqual(
        working.calls.map((c) => c.address),
        ["Kriva 9"],
    );
    assert.deepEqual(await pricesInDb(), {
        [`konzum/1 0${MILK}`]: 119,
        [`konzum/2 0${MILK}`]: 119,
    });
});

// --- Products -----------------------------------------------------------------

const zagrebStore = (code) => ({
    store_id: code,
    address: `Ilica ${code}`,
    city: "Zagreb",
});

test("one product per barcode across chains, its details merged from all of them", async () => {
    const restricted = ean("200000000123"); // the chains' own codes, not shared
    await publish({
        konzum: {
            stores: [zagrebStore("1")],
            products: [
                {
                    product_id: "k1",
                    barcode: MILK,
                    name: "MLIJEKO DUKAT 1L",
                    unit: "ko",
                },
                {
                    product_id: "k2",
                    barcode: restricted,
                    name: "Kobasica (vaga)",
                },
                { product_id: "k3", barcode: "konzum:k3", name: "Kruh domaći" },
            ],
            prices: ["k1", "k2", "k3"].map((id) => ({
                store_id: "1",
                product_id: id,
                price: "2",
            })),
        },
        spar: {
            stores: [zagrebStore("2")],
            products: [
                {
                    product_id: "s1",
                    barcode: `0${MILK}`, // the same barcode, zero-padded
                    name: "Mlijeko Dukat 1 l",
                    brand: "Dukat",
                    unit: "L",
                    quantity: "1,000",
                },
                { product_id: "s2", barcode: restricted, name: "Sir (vaga)" },
            ],
            prices: ["s1", "s2"].map((id) => ({
                store_id: "2",
                product_id: id,
                price: "3",
            })),
        },
        // Not configured, but its details count too.
        kaufland: {
            products: [
                { product_id: "x", barcode: MILK, brand: "Kaufland brand" },
            ],
        },
    });
    await updater({ chains: ["konzum", "spar"] }).check();

    assert.deepEqual(await productsInDb(), [
        {
            // Konzum comes first in PRICE_CHAINS: its name. Brand, unit and
            // quantity it doesn't have come from Spar (unit and quantity
            // together, as each chain writes them its own way).
            barcode: `0${MILK}`,
            name: "MLIJEKO DUKAT 1L",
            brand: "Dukat",
            unit: "L",
            quantity: "1,000",
            categoryKnown: false,
        },
        {
            barcode: "konzum:k2",
            name: "Kobasica (vaga)",
            brand: null,
            unit: null,
            quantity: null,
            categoryKnown: false,
        },
        {
            barcode: "konzum:k3",
            name: "Kruh domaći",
            brand: null,
            unit: null,
            quantity: null,
            categoryKnown: false,
        },
        {
            barcode: "spar:s2",
            name: "Sir (vaga)",
            brand: null,
            unit: null,
            quantity: null,
            categoryKnown: false,
        },
    ]);
    assert.deepEqual(await pricesInDb(), {
        [`konzum/1 0${MILK}`]: 200,
        "konzum/1 konzum:k2": 200,
        "konzum/1 konzum:k3": 200,
        [`spar/2 0${MILK}`]: 300,
        "spar/2 spar:s2": 300,
    });
});

test("products any chain calls non-food are left out; food is marked as known", async () => {
    const product = (id, barcode, category) => ({
        product_id: id,
        barcode,
        name: id,
        category,
    });
    const conflicting = ean("385000000004");
    const petFood = ean("385000000005");
    await publish({
        konzum: {
            stores: [zagrebStore("1")],
            // Konzum has no categories, so other chains tell.
            products: [
                product("milk", MILK),
                product("bread", BREAD),
                product("shampoo", SHAMPOO),
                product("odd", conflicting),
                product("dog food", petFood),
            ],
            prices: ["milk", "bread", "shampoo", "odd", "dog food"].map(
                (id) => ({
                    store_id: "1",
                    product_id: id,
                    price: "1",
                }),
            ),
        },
        kaufland: {
            products: [
                product("1", MILK, "HRANA"),
                product("2", SHAMPOO, "KOZMETIKA"),
                product("3", conflicting, "PIĆE"),
            ],
        },
        ntl: { products: [product("1", conflicting, "Kozmetika")] },
        petcentar: { products: [product("1", petFood, "Dog Food - Dry")] },
    });
    await updater({ chains: ["konzum"] }).check();
    const known = Object.fromEntries(
        (await productsInDb()).map((p) => [p.name, p.categoryKnown]),
    );
    // Bread: no chain says. "odd": chains disagree, so it stays, unclassified.
    assert.deepEqual(known, { milk: true, bread: false, odd: false });
});

// --- Prices ---------------------------------------------------------------------

test("a price is what a customer pays: sales included, unavailable left out", async () => {
    const products = ["a", "b", "c", "d", "e", "f"].map((id, i) => ({
        product_id: id,
        barcode: ean(`38500000010${i}`),
        name: id,
    }));
    await publish({
        konzum: {
            stores: [zagrebStore("1")],
            products,
            prices: [
                // Most chains already put the sale price in price...
                {
                    product_id: "a",
                    price: "0.97",
                    special_price: "0.97",
                    unit_price: "4,85",
                },
                // ...some don't.
                { product_id: "b", price: "7.99", special_price: "4.69" },
                { product_id: "c", price: "1.00", available: "0" },
                { product_id: "d", price: "0.00" },
                // Listed twice: the lower price, with its unit price.
                { product_id: "e", price: "2.50", unit_price: "5.00" },
                { product_id: "e", price: "2.20", unit_price: "4.40" },
                { product_id: "e", price: "2.30", unit_price: "4.60" },
                { product_id: "f", price: "3.00", available: "1" },
            ].map((row) => ({ store_id: "1", ...row })),
        },
    });
    await updater({ chains: ["konzum"] }).check();
    const prices = Object.fromEntries(
        Object.entries(await pricesInDb()).map(([key, value]) => [
            products.find((p) => key.endsWith(`0${p.barcode}`)).name,
            value,
        ]),
    );
    assert.deepEqual(prices, { a: [97, 485], b: 469, e: [220, 440], f: 300 });
    // Products only listed with no valid price aren't kept either.
    assert.deepEqual(
        (await productsInDb()).map((p) => p.name),
        ["a", "b", "e", "f"],
    );
});

// --- Updates over time ------------------------------------------------------------

test("a newer archive replaces a chain's stores, products and prices", async () => {
    await publish({
        konzum: {
            stores: [zagrebStore("1"), zagrebStore("2")],
            products: [
                { product_id: "1", barcode: MILK, name: "Mlijeko" },
                { product_id: "2", barcode: BREAD, name: "Kruh" },
            ],
            prices: [
                { store_id: "1", product_id: "1", price: "1.29" },
                { store_id: "2", product_id: "2", price: "0.99" },
            ],
        },
    });
    const prices = updater({ chains: ["konzum"] });
    await prices.check();
    assert.deepEqual(await prices.check(), {
        status: "up-to-date",
        date: "2026-12-13",
    });
    assert.equal(api.downloads, 1);

    // Store 2 closed, so nobody sells bread anymore; milk got cheaper.
    await publish(
        {
            konzum: {
                stores: [zagrebStore("1")],
                products: [{ product_id: "1", barcode: MILK, name: "Mlijeko" }],
                prices: [{ store_id: "1", product_id: "1", price: "1.19" }],
            },
        },
        "2026-12-14",
    );
    await prices.check();
    assert.deepEqual(await pricesInDb(), { [`konzum/1 0${MILK}`]: 119 });
    assert.deepEqual(
        (await storesInDb()).map((s) => s.code),
        ["1"],
    );
    assert.deepEqual(
        (await productsInDb()).map((p) => p.name),
        ["Mlijeko"],
    );
    const [state] = await query(
        "SELECT archive_date::text AS date FROM price_chain_imports",
    );
    assert.equal(state.date, "2026-12-14");
});

test("only prices that changed are written again", async () => {
    const day = (breadPrice) => ({
        konzum: {
            stores: [zagrebStore("1")],
            products: [
                { product_id: "1", barcode: MILK, name: "Mlijeko" },
                { product_id: "2", barcode: BREAD, name: "Kruh" },
            ],
            prices: [
                { store_id: "1", product_id: "1", price: "1.29" },
                { store_id: "1", product_id: "2", price: breadPrice },
            ],
        },
    });
    // xmin: the transaction that wrote the row's current version.
    const versions = async () =>
        Object.fromEntries(
            (
                await query(
                    `SELECT p.name, pr.xmin::text AS version
                     FROM prices pr JOIN products p ON p.id = pr.product_id`,
                )
            ).map((r) => [r.name, r.version]),
        );
    const prices = updater({ chains: ["konzum"] });
    await publish(day("0.99"));
    await prices.check();
    const before = await versions();

    await publish(day("0.89"), "2026-12-14");
    await prices.check();
    const after = await versions();
    assert.equal(after.Mlijeko, before.Mlijeko);
    assert.notEqual(after.Kruh, before.Kruh);
    assert.deepEqual(await pricesInDb(), {
        [`konzum/1 0${MILK}`]: 129,
        [`konzum/1 0${BREAD}`]: 89,
    });
});

test("a chain that fails keeps its previous prices and is retried without downloading again", async () => {
    const chains = (sparPrices) => ({
        konzum: {
            stores: [zagrebStore("1")],
            products: [{ product_id: "1", barcode: MILK, name: "Mlijeko" }],
            prices: [{ store_id: "1", product_id: "1", price: "1.29" }],
        },
        spar: {
            stores: [zagrebStore("2")],
            products: [{ product_id: "1", barcode: MILK, name: "Mlijeko" }],
            prices: sparPrices,
        },
    });
    await publish(chains([{ store_id: "2", product_id: "1", price: "1.49" }]));
    const prices = updater();
    await prices.check();

    // The next archive's Spar prices can't be read (a quote never closed).
    const broken = `${COLUMNS.prices.join(",")}\n2,1,"1.39\n`;
    await publish(chains(broken), "2026-12-14");
    const result = await prices.check();
    assert.deepEqual([result.imported, result.failed], [["konzum"], ["spar"]]);
    assert.deepEqual(await pricesInDb(), {
        [`konzum/1 0${MILK}`]: 129,
        [`spar/2 0${MILK}`]: 149, // the previous day's
    });
    const states = await query(
        "SELECT chain, archive_date::text AS date FROM price_chain_imports ORDER BY chain",
    );
    assert.deepEqual(states, [
        { chain: "konzum", date: "2026-12-14" },
        { chain: "spar", date: "2026-12-13" },
    ]);

    // The next check tries Spar again, from the archive already downloaded.
    const downloads = api.downloads;
    const retry = await prices.check();
    assert.deepEqual(retry.failed, ["spar"]);
    assert.equal(api.downloads, downloads);
});

test("chains no longer configured are deleted; other regions mean importing again", async () => {
    await publish({
        konzum: {
            stores: [
                zagrebStore("1"),
                { store_id: "2", address: "Riva 1", city: "Split" },
            ],
            products: [{ product_id: "1", barcode: MILK, name: "Mlijeko" }],
            prices: ["1", "2"].map((store) => ({
                store_id: store,
                product_id: "1",
                price: "1",
            })),
        },
        spar: {
            stores: [zagrebStore("3")],
            products: [{ product_id: "1", barcode: BREAD, name: "Kruh" }],
            prices: [{ store_id: "3", product_id: "1", price: "1" }],
        },
    });
    await updater({ chains: ["konzum", "spar"] }).check();

    const onlyKonzum = await updater({ chains: ["konzum"] }).check();
    assert.equal(onlyKonzum.status, "up-to-date");
    assert.deepEqual(
        (await storesInDb()).map((s) => `${s.chain}/${s.code}`),
        ["konzum/1"],
    );
    assert.deepEqual(
        (await productsInDb()).map((p) => p.name),
        ["Mlijeko"],
    );

    const withSplit = createPriceUpdater({
        chains: ["konzum"],
        regions: ["HR-21", "HR-17"],
        geocode: fakeGeocoder().geocode,
        api,
        downloadDir: path.join(tmpDir, "downloads"),
    });
    assert.deepEqual((await withSplit.check()).imported, ["konzum"]);
    assert.deepEqual(
        (await storesInDb()).map((s) => `${s.chain}/${s.code}`),
        ["konzum/1", "konzum/2"],
    );
});

test("a configured chain missing from the archive doesn't mean downloading it again", async () => {
    await publish({
        konzum: {
            stores: [zagrebStore("1")],
            products: [{ product_id: "1", barcode: MILK, name: "Mlijeko" }],
            prices: [{ store_id: "1", product_id: "1", price: "1" }],
        },
    });
    const prices = updater({ chains: ["konzum", "spar"] });
    const result = await prices.check();
    assert.deepEqual([result.imported, result.missing], [["konzum"], ["spar"]]);
    assert.deepEqual(await prices.check(), {
        status: "up-to-date",
        date: "2026-12-13",
    });
    assert.equal(api.downloads, 1);
});

test("nothing is imported while there's no archive, or it isn't downloadable yet", async () => {
    assert.deepEqual(await updater().check(), {
        status: "no-archives",
        date: null,
    });

    await publish({ konzum: {} });
    const notReady = createPriceUpdater({
        chains: ["konzum"],
        regions: ["HR-21"],
        geocode: fakeGeocoder().geocode,
        api: {
            ...api,
            fetchLatestArchive: api.fetchLatestArchive,
            downloadArchive: async () => false,
        },
        downloadDir: path.join(tmpDir, "downloads"),
    });
    assert.deepEqual(await notReady.check(), {
        status: "not-ready",
        date: "2026-12-13",
    });
    assert.deepEqual(await query("SELECT * FROM price_chain_imports"), []);
});

// --- One server at a time --------------------------------------------------

// Sessions holding the price update lock (withPriceUpdateLock).
const priceUpdateLocks = () =>
    query(
        `SELECT pid FROM pg_locks
         WHERE locktype = 'advisory' AND objid = 7315003 AND granted`,
    );

test("a check does nothing while another server is checking", async () => {
    await publish({ konzum: {} });
    let fetched = false;
    const prices = createPriceUpdater({
        chains: ["konzum"],
        regions: ["HR-21"],
        geocode: fakeGeocoder().geocode,
        api: {
            ...api,
            fetchLatestArchive: async () => {
                fetched = true;
                return api.latest;
            },
        },
        downloadDir: path.join(tmpDir, "downloads"),
        lock: async () => ({ ran: false }),
    });
    assert.deepEqual(await prices.check(), { status: "busy", date: null });
    assert.equal(fetched, false);
    assert.deepEqual(await query("SELECT * FROM price_chain_imports"), []);
});

test("a check holds the lock between servers while it runs, and lets it go", async () => {
    await publish({ konzum: {} });
    let locksDuringCheck;
    const prices = (fetchLatestArchive) =>
        createPriceUpdater({
            chains: ["konzum"],
            regions: ["HR-21"],
            geocode: fakeGeocoder().geocode,
            api: { ...api, fetchLatestArchive },
            downloadDir: path.join(tmpDir, "downloads"),
        });

    await prices(async () => {
        locksDuringCheck = await priceUpdateLocks();
        return api.latest;
    }).check();
    assert.equal(locksDuringCheck.length, 1);
    assert.deepEqual(await priceUpdateLocks(), []);

    const failing = prices(async () => {
        throw new Error("API down");
    });
    await assert.rejects(failing.check(), /API down/);
    assert.deepEqual(await priceUpdateLocks(), []);
});
