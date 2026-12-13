import { query } from "../db/pool.js";

// What the public price API (routes/prices.js) reads. Prices are in cents.

// Imported chains with counts, and how far geocoding has got.
export async function getPriceStatus() {
    const { rows: chains } = await query(
        `SELECT i.chain, i.archive_date::text AS "archiveDate",
                i.imported_at AS "importedAt",
                (SELECT count(*)::int FROM stores s WHERE s.chain = i.chain) AS stores,
                coalesce(c.products, 0) AS products,
                coalesce(c.prices, 0) AS prices
         FROM price_chain_imports i
         LEFT JOIN (SELECT chain, count(*)::int AS products,
                           sum(store_count)::int AS prices
                    FROM product_chain_prices GROUP BY chain) c
             ON c.chain = i.chain
         ORDER BY i.chain`,
    );
    const {
        rows: [counts],
    } = await query(
        `SELECT (SELECT count(*)::int FROM products) AS products,
                count(*)::int AS "total",
                count(geocoded_at)::int AS "lookedUp",
                count(latitude)::int AS "withPoint",
                count(county)::int AS "withCounty"
         FROM store_locations`,
    );
    const { products, ...locations } = counts;
    return { chains, products, locations };
}

const SORTS = {
    name: "p.name, p.id",
    price: 'r."minPriceCents", p.name, p.id',
    "-price": 'r."minPriceCents" DESC, p.name, p.id',
    stores: "r.stores DESC, p.name, p.id",
};
export const PRODUCT_SORTS = Object.keys(SORTS);

// LIKE treats % and _ as wildcards, and \ escapes them.
const escapeLike = (text) => text.replace(/[\\%_]/g, "\\$&");

// Products sold in some imported store, filtered:
//   words: each must be in products.search_text (searchText form)
//   chains: only prices in these chains count (null: all)
//   minCents, maxCents: the lowest price must be within (null: no limit)
//   food: "known" (a chain says food), "unknown" (unclassified), null: both
//   sort: one of PRODUCT_SORTS
// Returns { total, products }: products of the page, each with its lowest
// and highest price, store count and the same per chain (cheapest first).
export async function searchProducts({
    words = [],
    chains = null,
    minCents = null,
    maxCents = null,
    food = null,
    sort = "name",
    limit,
    offset,
}) {
    const params = [];
    const param = (value) => {
        params.push(value);
        return `$${params.length}`;
    };
    const where = words.map(
        (word) => `p.search_text LIKE ${param(`%${escapeLike(word)}%`)}`,
    );
    if (minCents !== null)
        where.push(`r."minPriceCents" >= ${param(minCents)}`);
    if (maxCents !== null)
        where.push(`r."minPriceCents" <= ${param(maxCents)}`);
    if (food !== null)
        where.push(`p.category_known = ${param(food === "known")}`);
    const inChains = chains
        ? `WHERE chain = ANY(${param(chains)}::text[])`
        : "";

    const { rows } = await query(
        `WITH r AS (
             SELECT product_id, min(min_price_cents) AS "minPriceCents",
                    max(max_price_cents) AS "maxPriceCents",
                    sum(store_count)::int AS stores
             FROM product_chain_prices ${inChains}
             GROUP BY product_id
         )
         SELECT p.id, p.barcode, p.name, p.brand, p.unit, p.quantity,
                p.category_known AS "categoryKnown", r."minPriceCents",
                r."maxPriceCents", r.stores, count(*) OVER ()::int AS total
         FROM products p JOIN r ON r.product_id = p.id
         ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY ${SORTS[sort]}
         LIMIT ${param(limit)} OFFSET ${param(offset)}`,
        params,
    );
    if (rows.length === 0) {
        // Past the last page: the total still says how many there are.
        const first =
            offset > 0
                ? await searchProducts({
                      words,
                      chains,
                      minCents,
                      maxCents,
                      food,
                      sort,
                      limit: 1,
                      offset: 0,
                  })
                : { total: 0 };
        return { total: first.total, products: [] };
    }

    const ids = rows.map((p) => p.id);
    const { rows: chainRows } = await query(
        `SELECT product_id, chain, min_price_cents AS "minPriceCents",
                max_price_cents AS "maxPriceCents", store_count AS stores
         FROM product_chain_prices
         WHERE product_id = ANY($1::int[])
               ${chains ? "AND chain = ANY($2::text[])" : ""}
         ORDER BY min_price_cents, chain`,
        chains ? [ids, chains] : [ids],
    );
    const byProduct = new Map(ids.map((id) => [id, []]));
    for (const { product_id: id, ...chain } of chainRows) {
        byProduct.get(id).push(chain);
    }
    const total = rows[0].total;
    for (const product of rows) {
        delete product.total; // the same in every row: given once
        product.chains = byProduct.get(product.id);
    }
    return { total, products: rows };
}

// A product and its price in every store, cheapest first; null if there's
// no such product.
export async function getProductPrices(id) {
    const {
        rows: [product],
    } = await query(
        `SELECT id, barcode, name, brand, unit, quantity,
                category_known AS "categoryKnown"
         FROM products WHERE id = $1`,
        [id],
    );
    if (!product) return null;
    const { rows: prices } = await query(
        `SELECT s.id AS "storeId", s.chain, s.code, s.type, l.address, l.city,
                l.zipcode, l.latitude, l.longitude,
                pr.price_cents AS "priceCents",
                pr.unit_price_cents AS "unitPriceCents"
         FROM prices pr
         JOIN stores s ON s.id = pr.store_id
         JOIN store_locations l ON l.id = s.location_id
         WHERE pr.product_id = $1
         ORDER BY pr.price_cents, s.chain, s.code`,
        [id],
    );
    return { product, prices };
}

// Every geocoded address with a point on the map, and the imported stores
// there (none if it's outside PRICE_REGIONS or its chain isn't imported yet:
// addresses are geocoded before their chain's prices are imported).
export async function getLocations() {
    const { rows } = await query(
        `SELECT l.id, l.address, l.city, l.zipcode, l.county, l.latitude,
                l.longitude,
                coalesce(
                    json_agg(json_build_object('id', s.id, 'chain', s.chain,
                                               'code', s.code, 'type', s.type)
                             ORDER BY s.chain, s.code)
                        FILTER (WHERE s.id IS NOT NULL),
                    '[]') AS stores
         FROM store_locations l
         LEFT JOIN stores s ON s.location_id = l.id
         WHERE l.latitude IS NOT NULL
         GROUP BY l.id
         ORDER BY l.id`,
    );
    return rows;
}
