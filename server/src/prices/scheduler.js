import { checkForNewPrices } from "./priceUpdater.js";

const CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

const RESULT_MESSAGES = {
    "no-archives": () => "No archives listed by the API",
    "up-to-date": (date) => `Up to date (archive ${date})`,
    "not-ready": (date) =>
        `Archive ${date} is listed but not downloadable yet, will retry`,
    imported: (date) => `Imported archive ${date}`,
};

// A download can take longer than the interval; this keeps checks from overlapping.
let isRunning = false;

async function runCheck() {
    if (isRunning) {
        console.log("[prices] Previous check still running, skipping this one");
        return;
    }
    isRunning = true;
    try {
        const { status, date } = await checkForNewPrices();
        console.log(`[prices] ${RESULT_MESSAGES[status](date)}`);
    } catch (err) {
        // Log and keep going: the next check tries again.
        console.error("[prices] Check failed:", err);
    } finally {
        isRunning = false;
    }
}

// Checks for new prices now, then every 15 minutes. Doesn't wait for the
// first check, so a slow download never delays anything else.
export function startPriceUpdateTask() {
    runCheck();
    setInterval(runCheck, CHECK_INTERVAL_MS);
}
