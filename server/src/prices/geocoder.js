// Finds where store addresses are, with OpenStreetMap's Nominatim
// (https://nominatim.org/release-docs/latest/api/Search/). Its usage policy:
// at most 1 request per second and a User-Agent naming the app.

const SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const TIMEOUT_MS = 30 * 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Returns geocode({ address, city, zipcode }), which resolves to:
//   { latitude, longitude, county, zipcode } if the address was found;
//   the same with latitude and longitude null if only its city was found;
//   null if neither was.
// county is an ISO 3166-2 code like "HR-21"; zipcode is the geocoder's (null
// if it has none). zipcode in the input is optional, a hint that is dropped
// if nothing is found with it. Throws on network or HTTP errors.
//
// userAgent names the app; email (optional) is a contact for Nominatim.
// minIntervalMs: time between requests (tests make it 0).
export function createGeocoder({ userAgent, email, minIntervalMs = 1100 }) {
    let lastRequestAt = 0;

    async function search(params) {
        const wait = lastRequestAt + minIntervalMs - Date.now();
        if (wait > 0) await sleep(wait);
        lastRequestAt = Date.now();

        const url = new URL(SEARCH_URL);
        url.search = new URLSearchParams({
            ...params,
            countrycodes: "hr",
            addressdetails: "1",
            limit: "1",
            format: "jsonv2",
            ...(email && { email }),
        });
        const res = await fetch(url, {
            headers: { "User-Agent": userAgent },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`Geocoding failed: HTTP ${res.status}`);
        const places = await res.json();
        return Array.isArray(places) ? (places[0] ?? null) : null;
    }

    return async function geocode({ address, city, zipcode }) {
        const zip = zipcode ? [{ postalcode: zipcode }, {}] : [{}];
        // The address first, then just the city (for the county), each with
        // the zipcode and then without it.
        for (const [exact, params] of [
            ...zip.map((z) => [true, { street: address, city, ...z }]),
            ...zip.map((z) => [false, { city, ...z }]),
        ]) {
            const place = await search(params);
            if (place) return toLocation(place, exact);
        }
        return null;
    };
}

function toLocation(place, exact) {
    const county = place.address?.["ISO3166-2-lvl4"];
    const zipcode = place.address?.postcode?.replace(/\s/g, "");
    const latitude = Number(place.lat);
    const longitude = Number(place.lon);
    const hasPoint =
        exact && Number.isFinite(latitude) && Number.isFinite(longitude);
    return {
        latitude: hasPoint ? latitude : null,
        longitude: hasPoint ? longitude : null,
        county: /^HR-\d\d$/.test(county) ? county : null,
        zipcode: /^\d{5}$/.test(zipcode) ? zipcode : null,
    };
}
