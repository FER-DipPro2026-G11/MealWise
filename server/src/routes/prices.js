import express from "express";
import { priceApiRateLimit } from "../middleware/rateLimit.js";
import { searchText } from "../prices/normalize.js";
import {
    PRODUCT_SORTS,
    getLocations,
    getPriceStatus,
    getProductPrices,
    searchProducts,
} from "../repositories/priceApiRepository.js";
import { sendError } from "../utils/apiError.js";

// The public price API: no sign-in needed. Prices are in cents.

export const PRODUCTS_PAGE_SIZE = 50;
const MAX_PAGE = 5000;
const MAX_QUERY_LENGTH = 100;

const router = express.Router();
router.use(priceApiRateLimit);

// { chains: [{ chain, archiveDate, importedAt, stores, products, prices }],
//   products, locations: { total, lookedUp, withPoint, withCounty } }
router.get("/status", async (req, res) => {
    res.json(await getPriceStatus());
});

// Query (all optional): q (words in name, brand or barcode), chain (comma-
// separated), minPrice and maxPrice (euros; the lowest price must be
// within), food ("known" or "unknown"), sort (name, price, -price, stores),
// page (from 1). Responds { products, total, page, pageSize }.
router.get("/products", async (req, res) => {
    const filters = readProductFilters(req.query);
    if (typeof filters === "string") {
        return sendError(res, 400, "INVALID_REQUEST", filters);
    }
    const { page, ...search } = filters;
    const result = await searchProducts({
        ...search,
        limit: PRODUCTS_PAGE_SIZE,
        offset: (page - 1) * PRODUCTS_PAGE_SIZE,
    });
    res.json({ ...result, page, pageSize: PRODUCTS_PAGE_SIZE });
});

// { product, prices: [{ storeId, chain, code, type, address, city, zipcode,
//   latitude, longitude, priceCents, unitPriceCents }] }, cheapest first.
router.get("/products/:id", async (req, res) => {
    const id = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : null;
    const result = id && (await getProductPrices(id));
    if (!result) return sendError(res, 404, "NOT_FOUND", "No such product");
    res.json(result);
});

// { locations: [{ id, address, city, zipcode, county, latitude, longitude,
//   stores: [{ id, chain, code, type }] }] }: every geocoded address on the
// map, with the imported stores there.
router.get("/locations", async (req, res) => {
    res.json({ locations: await getLocations() });
});

// The search filters of GET /products, or an error message (a string).
function readProductFilters(query) {
    const text = (name) => {
        const value = query[name] ?? "";
        return typeof value === "string" ? value.trim() : null;
    };
    for (const name of [
        "q",
        "chain",
        "minPrice",
        "maxPrice",
        "food",
        "sort",
        "page",
    ]) {
        if (text(name) === null) return `${name} must be given once`;
    }

    const q = text("q");
    if (q.length > MAX_QUERY_LENGTH) {
        return `q must be at most ${MAX_QUERY_LENGTH} characters`;
    }
    const chains = text("chain") ? text("chain").split(",") : null;
    if (chains?.some((chain) => !/^[a-z0-9_-]+$/.test(chain))) {
        return 'chain must be chain names like "konzum", comma-separated';
    }
    const cents = (name) => {
        const value = text(name);
        if (value === "") return null;
        if (!/^\d{1,6}([.,]\d{1,2})?$/.test(value)) return undefined;
        return Math.round(Number(value.replace(",", ".")) * 100);
    };
    const minCents = cents("minPrice");
    const maxCents = cents("maxPrice");
    if (minCents === undefined || maxCents === undefined) {
        return "minPrice and maxPrice must be amounts in euros, like 1.99";
    }
    const food = text("food") || null;
    if (food !== null && food !== "known" && food !== "unknown") {
        return 'food must be "known" or "unknown"';
    }
    const sort = text("sort") || "name";
    if (!PRODUCT_SORTS.includes(sort)) {
        return `sort must be one of ${PRODUCT_SORTS.join(", ")}`;
    }
    const page = text("page") ? Number(text("page")) : 1;
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) {
        return `page must be a whole number from 1 to ${MAX_PAGE}`;
    }

    return {
        words: searchText(q).split(" ").filter(Boolean).slice(0, 10),
        chains,
        minCents,
        maxCents,
        food,
        sort,
        page,
    };
}

export default router;
