import { api } from "./client";

// The public price API (server/src/routes/prices.js). Prices are in cents.

// Imported chains with counts, and how far geocoding has got.
export function fetchPriceStatus() {
    return api("/prices/status");
}

// filters: { q, chain, minPrice, maxPrice, food, sort, page }, as strings;
// empty ones are left out. Returns { products, total, page, pageSize }.
export function searchProducts(filters, { signal } = {}) {
    const params = new URLSearchParams(
        Object.entries(filters).filter(([, value]) => value),
    );
    return api(`/prices/products?${params}`, { signal });
}

// Every geocoded store address, with the imported stores there.
export async function fetchLocations() {
    const { locations } = await api("/prices/locations");
    return locations;
}

// Cents as euros in the given language, e.g. 129 -> "1,29 €" in Croatian.
export function formatPrice(cents, language) {
    return new Intl.NumberFormat(language, {
        style: "currency",
        currency: "EUR",
    }).format(cents / 100);
}
