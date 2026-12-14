import { createGeocoder } from "./geocoder.js";
import { createPriceUpdater } from "./priceUpdater.js";

const CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

const list = (chains) => chains.join(", ");

const RESULT_MESSAGES = {
    busy: () =>
        "Another server using the database is updating prices, skipping this check",
    "no-archives": () => "No archives listed by the API",
    "up-to-date": ({ date }) => `Up to date (archive ${date})`,
    "not-ready": ({ date }) =>
        `Archive ${date} is listed but not downloadable yet, will retry`,
    imported: ({ date, imported, failed, missing }) =>
        [
            `Archive ${date}: imported ${imported.length ? list(imported) : "nothing"}`,
            failed.length && `failed ${list(failed)} (will retry)`,
            missing.length && `not in the archive: ${list(missing)}`,
        ]
            .filter(Boolean)
            .join("; "),
};

// Checks for new prices now, then every 30 minutes. Doesn't wait for the
// first check, so a slow download never delays anything else.
// settings: from readPriceSettings (config.js); userAgent: names the app to
// the geocoder.
export function startPriceUpdateTask({
    chains,
    regions,
    geocoderEmail,
    userAgent,
}) {
    const updater = createPriceUpdater({
        chains,
        regions,
        geocode: createGeocoder({ userAgent, email: geocoderEmail }),
    });
    // A check can take longer than the interval (the first one geocodes
    // every store); this keeps checks from overlapping.
    let isRunning = false;

    async function runCheck() {
        if (isRunning) {
            console.log(
                "[prices] Previous check still running, skipping this one",
            );
            return;
        }
        isRunning = true;
        try {
            const result = await updater.check();
            console.log(`[prices] ${RESULT_MESSAGES[result.status](result)}`);
        } catch (err) {
            // Log and keep going: the next check tries again.
            console.error("[prices] Check failed:", err);
        } finally {
            isRunning = false;
        }
    }

    runCheck();
    setInterval(runCheck, CHECK_INTERVAL_MS);
}
