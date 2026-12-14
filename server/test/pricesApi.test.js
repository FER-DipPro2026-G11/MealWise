import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { pool, query, request, useTestApp } from "./helpers.js";
import { searchText } from "../src/prices/normalize.js";

// Imported here, not at the top: modules using the database can only be
// loaded once helpers.js has started it.
const { summarizeChainPrices } =
    await import("../src/repositories/priceRepository.js");

// The public price API (routes/prices.js): reading what the price import
// saved, without signing in.

useTestApp();

// Konzum and Spar in Zagreb, as an import would leave them. Returns product
// ids by name.
async function addPrices() {
    await query(`
        INSERT INTO store_locations (address_key, address, city, zipcode,
                                     latitude, longitude, county, geocoded_at)
        VALUES ('ilica 1|zagreb', 'Ilica 1', 'Zagreb', '10000', 45.81, 15.97, 'HR-21', now()),
               ('vukovarska 2|zagreb', 'Vukovarska 2', 'Zagreb', NULL, 45.80, 15.99, 'HR-21', now()),
               ('riva 5|split', 'Riva 5', 'Split', '21000', 43.50, 16.44, 'HR-17', now()),
               ('kriva 9|zagreb', 'Kriva 9', 'Zagreb', NULL, NULL, NULL, NULL, NULL);
        INSERT INTO stores (chain, code, type, location_id)
        VALUES ('konzum', '0001', 'super', 1), ('spar', '87001', 'supermarket', 2);
    `);
    const products = [
        ["03045140105502", "ČOKOLADA MLIJEČNA 100g", "Milka", true],
        ["03850104216770", "Mlijeko Dukat 1 l", "Dukat", true],
        ["spar:42", "Kruh domaći", null, false],
        ["konzum:7", "Đumbir", null, true],
    ];
    const ids = {};
    for (const [barcode, name, brand, known] of products) {
        const [{ id }] = await query(
            `INSERT INTO products (barcode, name, brand, category_known, search_text)
             VALUES ($1, $2, $3, $4, $5) RETURNING id`,
            [barcode, name, brand, known, searchText(name, brand, barcode)],
        );
        ids[name] = id;
    }
    const prices = [
        [1, "ČOKOLADA MLIJEČNA 100g", 199],
        [2, "ČOKOLADA MLIJEČNA 100g", 179],
        [1, "Mlijeko Dukat 1 l", 129],
        [2, "Kruh domaći", 99],
        [1, "Đumbir", 349],
    ];
    for (const [store, name, cents] of prices) {
        await query(
            "INSERT INTO prices (store_id, product_id, price_cents) VALUES ($1, $2, $3)",
            [store, ids[name], cents],
        );
    }
    await summarizeChainPrices(pool, "konzum");
    await summarizeChainPrices(pool, "spar");
    await query(`
        INSERT INTO price_chain_imports (chain, archive_date, archive_updated, regions)
        VALUES ('konzum', '2026-12-13', '2026-12-13 11:18:40+01', '{HR-21}'),
               ('spar', '2026-12-13', '2026-12-13 11:18:40+01', '{HR-21}')
    `);
    return ids;
}

let ids;
beforeEach(async () => {
    ids = await addPrices();
});

// The names of the products GET /api/prices/products?<search> finds.
async function names(search = "") {
    const result = await request("GET", `/api/prices/products?${search}`);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body.products.map((p) => p.name);
}

test("the health check answers without the database", async () => {
    const result = await request("GET", "/api/health");
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { status: "ok" });
});

test("the status shows what's imported and how far geocoding has got", async () => {
    const result = await request("GET", "/api/prices/status");
    assert.equal(result.status, 200);
    const imported = { archiveDate: "2026-12-13", importedAt: "a time" };
    assert.deepEqual(
        result.body.chains.map((chain) => ({
            ...chain,
            importedAt: Date.parse(chain.importedAt) ? "a time" : "not a time",
        })),
        [
            { chain: "konzum", ...imported, stores: 1, products: 3, prices: 3 },
            { chain: "spar", ...imported, stores: 1, products: 2, prices: 2 },
        ],
    );
    assert.equal(result.body.products, 4);
    assert.deepEqual(result.body.locations, {
        total: 4,
        lookedUp: 3,
        withPoint: 3,
        withCounty: 3,
    });
});

test("products are listed by name, with their prices in each chain", async () => {
    const result = await request("GET", "/api/prices/products");
    assert.equal(result.status, 200);
    const { products, total, page, pageSize } = result.body;
    assert.deepEqual([total, page, pageSize], [4, 1, 50]);
    assert.deepEqual(
        products.map((p) => p.name),
        [
            "Kruh domaći",
            "Mlijeko Dukat 1 l",
            "Đumbir",
            "ČOKOLADA MLIJEČNA 100g",
        ].sort((a, b) => (a < b ? -1 : 1)),
    );
    const chocolate = products.find(
        (p) => p.id === ids["ČOKOLADA MLIJEČNA 100g"],
    );
    assert.deepEqual(chocolate, {
        id: chocolate.id,
        barcode: "03045140105502",
        name: "ČOKOLADA MLIJEČNA 100g",
        brand: "Milka",
        unit: null,
        quantity: null,
        categoryKnown: true,
        minPriceCents: 179,
        maxPriceCents: 199,
        stores: 2,
        chains: [
            {
                chain: "spar",
                minPriceCents: 179,
                maxPriceCents: 179,
                stores: 1,
            },
            {
                chain: "konzum",
                minPriceCents: 199,
                maxPriceCents: 199,
                stores: 1,
            },
        ],
    });
});

test("search finds words in the name, brand or barcode, however they're typed", async () => {
    assert.deepEqual(await names("q=cokolada"), ["ČOKOLADA MLIJEČNA 100g"]);
    assert.deepEqual(await names("q=cokolaa"), ["ČOKOLADA MLIJEČNA 100g"]);
    assert.deepEqual(await names("q=MLIJECNA%20milka"), [
        "ČOKOLADA MLIJEČNA 100g",
    ]);
    assert.deepEqual(await names("q=dumbir"), ["Đumbir"]);
    assert.deepEqual(await names("q=3850104216770"), ["Mlijeko Dukat 1 l"]);
    assert.deepEqual(
        await names("q=mli"),
        ["ČOKOLADA MLIJEČNA 100g", "Mlijeko Dukat 1 l"].sort((a, b) =>
            a < b ? -1 : 1,
        ),
    );
    // Wildcards are searched for as they are.
    assert.deepEqual(await names("q=%25"), []);
    assert.deepEqual(await names("q=_"), []);
});

test("products can be filtered by chain, price and whether they're known food", async () => {
    // Only Spar's prices count: the chocolate is 1.79 there.
    const spar = await request(
        "GET",
        "/api/prices/products?chain=spar&sort=price",
    );
    assert.deepEqual(
        spar.body.products.map((p) => [
            p.name,
            p.minPriceCents,
            p.chains.length,
        ]),
        [
            ["Kruh domaći", 99, 1],
            ["ČOKOLADA MLIJEČNA 100g", 179, 1],
        ],
    );
    assert.deepEqual(
        await names("chain=konzum,spar&minPrice=1,30&maxPrice=3"),
        ["ČOKOLADA MLIJEČNA 100g"],
    );
    assert.deepEqual(await names("food=unknown"), ["Kruh domaći"]);
    assert.deepEqual(await names("sort=-price"), [
        "Đumbir",
        "ČOKOLADA MLIJEČNA 100g",
        "Mlijeko Dukat 1 l",
        "Kruh domaći",
    ]);
    assert.equal((await names("sort=stores"))[0], "ČOKOLADA MLIJEČNA 100g");
});

test("products come in pages of 50", async () => {
    await query(`
        INSERT INTO products (barcode, name, category_known, search_text)
        SELECT 'test:' || i, 'Product ' || lpad(i::text, 3, '0'), false, 'product'
        FROM generate_series(1, 60) AS i;
        INSERT INTO prices (store_id, product_id, price_cents)
        SELECT 1, id, 100 FROM products WHERE barcode LIKE 'test:%';
    `);
    await summarizeChainPrices(pool, "konzum");
    const second = await request(
        "GET",
        "/api/prices/products?q=product&page=2",
    );
    assert.deepEqual(
        [second.body.total, second.body.products.length],
        [60, 10],
    );
    assert.equal(second.body.products[0].name, "Product 051");
    // Past the last page: no products, but still the total.
    const past = await request("GET", "/api/prices/products?q=product&page=9");
    assert.deepEqual([past.body.total, past.body.products], [60, []]);
});

test("invalid search filters are refused", async () => {
    for (const search of [
        "sort=cheapest",
        "minPrice=abc",
        "maxPrice=-1",
        "page=0",
        "page=1.5",
        "food=maybe",
        "chain=Konzum",
        "q=a&q=b",
        `q=${"a".repeat(101)}`,
    ]) {
        const result = await request("GET", `/api/prices/products?${search}`);
        assert.equal(result.status, 400, search);
        assert.equal(result.body.code, "INVALID_REQUEST", search);
    }
});

test("a product's prices in every store, cheapest first", async () => {
    const id = ids["ČOKOLADA MLIJEČNA 100g"];
    const result = await request("GET", `/api/prices/products/${id}`);
    assert.equal(result.status, 200);
    assert.equal(result.body.product.name, "ČOKOLADA MLIJEČNA 100g");
    assert.deepEqual(
        result.body.prices.map((p) => [p.chain, p.address, p.priceCents]),
        [
            ["spar", "Vukovarska 2", 179],
            ["konzum", "Ilica 1", 199],
        ],
    );
    for (const missing of ["999999", "abc"]) {
        const result = await request("GET", `/api/prices/products/${missing}`);
        assert.equal(result.status, 404, missing);
        assert.equal(result.body.code, "NOT_FOUND");
    }
});

test("the map gets every geocoded address, with the stores imported there", async () => {
    const result = await request("GET", "/api/prices/locations");
    assert.equal(result.status, 200);
    const byAddress = Object.fromEntries(
        result.body.locations.map((l) => [l.address, l]),
    );
    // Kriva 9 isn't geocoded yet; Split is outside the regions, no stores.
    assert.deepEqual(Object.keys(byAddress).sort(), [
        "Ilica 1",
        "Riva 5",
        "Vukovarska 2",
    ]);
    assert.deepEqual(byAddress["Ilica 1"], {
        id: byAddress["Ilica 1"].id,
        address: "Ilica 1",
        city: "Zagreb",
        zipcode: "10000",
        county: "HR-21",
        latitude: 45.81,
        longitude: 15.97,
        stores: [{ id: 1, chain: "konzum", code: "0001", type: "super" }],
    });
    assert.deepEqual(byAddress["Riva 5"].stores, []);
});
