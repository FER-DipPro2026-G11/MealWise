// Settings read from environment variables (see .env.example). Each throws
// on an invalid value, so a typo stops the server on start instead of
// causing odd behavior later.

// The port the server listens on. Default 3000.
export function readPort(value) {
    if (value === undefined || value.trim() === "") return 3000;
    const port = Number(value);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error(
            `PORT must be a whole number between 0 and 65535, got "${value}"`,
        );
    }
    return port;
}

// The number of reverse proxies in front of the app. Default 0.
export function readTrustProxyHops(value) {
    if (value === undefined || value.trim() === "") return 0;
    const hops = Number(value);
    if (!Number.isInteger(hops) || hops < 0) {
        throw new Error(
            `TRUST_PROXY_HOPS must be a whole number >= 0, got "${value}"`,
        );
    }
    return hops;
}

export function readPriceUpdateEnabled(value) {
    if (value === undefined || value.trim() === "") return false;
    if (value === "true") return true;
    if (value === "false") return false;
    throw new Error(
        `PRICE_UPDATES_ENABLED must be "true" or "false", got "${value}"`,
    );
}

// Splits a comma-separated list; [] if empty. Throws on repeated items.
function readList(name, value) {
    if (value === undefined || value.trim() === "") return [];
    const items = value.split(",").map((item) => item.trim());
    const repeated = items.find((item, i) => items.indexOf(item) !== i);
    if (repeated !== undefined) {
        throw new Error(`${name} lists "${repeated}" more than once`);
    }
    return items;
}

// Chains to import prices for: folder names in the price archive, e.g.
// "konzum". The order matters: when chains describe the same product
// differently, the name (brand, unit, quantity) from the earliest one is used.
export function readPriceChains(value) {
    const chains = readList("PRICE_CHAINS", value);
    const invalid = chains.find((chain) => !/^[a-z0-9_-]+$/.test(chain));
    if (invalid !== undefined) {
        throw new Error(
            `PRICE_CHAINS must be archive folder names like "konzum", got "${invalid}"`,
        );
    }
    return chains;
}

// Croatian counties by ISO 3166-2 code, the form the geocoder returns them in.
export const COUNTIES = {
    "HR-01": "Zagrebačka",
    "HR-02": "Krapinsko-zagorska",
    "HR-03": "Sisačko-moslavačka",
    "HR-04": "Karlovačka",
    "HR-05": "Varaždinska",
    "HR-06": "Koprivničko-križevačka",
    "HR-07": "Bjelovarsko-bilogorska",
    "HR-08": "Primorsko-goranska",
    "HR-09": "Ličko-senjska",
    "HR-10": "Virovitičko-podravska",
    "HR-11": "Požeško-slavonska",
    "HR-12": "Brodsko-posavska",
    "HR-13": "Zadarska",
    "HR-14": "Osječko-baranjska",
    "HR-15": "Šibensko-kninska",
    "HR-16": "Vukovarsko-srijemska",
    "HR-17": "Splitsko-dalmatinska",
    "HR-18": "Istarska",
    "HR-19": "Dubrovačko-neretvanska",
    "HR-20": "Međimurska",
    "HR-21": "Grad Zagreb",
};

// Counties whose stores get prices, as ISO 3166-2 codes, e.g. "HR-21".
export function readPriceRegions(value) {
    const regions = readList("PRICE_REGIONS", value);
    const invalid = regions.find((region) => !(region in COUNTIES));
    if (invalid !== undefined) {
        throw new Error(
            `PRICE_REGIONS must be county codes from HR-01 to HR-21, got "${invalid}"`,
        );
    }
    return regions;
}

// Optional contact email sent with geocoding requests, as Nominatim's usage
// policy asks of apps that send many. null if not set.
export function readGeocoderEmail(value) {
    if (value === undefined || value.trim() === "") return null;
    const email = value.trim();
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
        throw new Error(`GEOCODER_EMAIL must be an email, got "${value}"`);
    }
    return email;
}

// All price settings from the environment: null if price updates are off,
// else { chains, regions, geocoderEmail }. Chains and regions are required
// then, as there's no sensible default.
export function readPriceSettings(env) {
    if (!readPriceUpdateEnabled(env.PRICE_UPDATES_ENABLED)) return null;
    const chains = readPriceChains(env.PRICE_CHAINS);
    const regions = readPriceRegions(env.PRICE_REGIONS);
    if (chains.length === 0 || regions.length === 0) {
        throw new Error(
            "PRICE_CHAINS and PRICE_REGIONS must be set when PRICE_UPDATES_ENABLED is true",
        );
    }
    return {
        chains,
        regions,
        geocoderEmail: readGeocoderEmail(env.GEOCODER_EMAIL),
    };
}

// The language model behind the AI features: an OpenAI-compatible API (LM
// Studio's /v1). null if LLM_BASE_URL isn't set, which turns them off; else
// { baseUrl (without a trailing slash), apiKey, model }, all required.
export function readLlmSettings(env) {
    const baseUrl = env.LLM_BASE_URL?.trim();
    if (!baseUrl) return null;
    const apiKey = env.LLM_API_KEY?.trim();
    const model = env.LLM_MODEL?.trim();
    if (!apiKey || !model) {
        throw new Error(
            "LLM_API_KEY and LLM_MODEL must be set when LLM_BASE_URL is",
        );
    }
    if (
        !URL.canParse(baseUrl) ||
        !["https:", "http:"].includes(new URL(baseUrl).protocol)
    ) {
        throw new Error(
            `LLM_BASE_URL must be an http(s) URL, got "${baseUrl}"`,
        );
    }
    return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, model };
}
