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
