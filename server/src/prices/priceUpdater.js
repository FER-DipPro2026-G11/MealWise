import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { downloadArchive, fetchLatestArchive } from "./cijeneApi.js";
import {
    getCurrentArchive,
    saveCurrentArchive,
} from "../repositories/priceArchiveRepository.js";

// Downloaded archives go here; emptied before and after every download, so a
// file left behind by a crash or a `--watch` restart is cleaned up next time.
const DOWNLOAD_DIR = path.join(os.tmpdir(), "mealwise-price-archives");

// True if `latest` (from the API) should replace `current` (from the
// database): a newer day, or the same day published again later.
function isNewer(latest, current) {
    if (!current) return true;
    if (latest.date !== current.archiveDate) {
        return latest.date > current.archiveDate;
    }
    return latest.updated.getTime() > current.archiveUpdated.getTime();
}

async function emptyDownloadDir() {
    await fs.rm(DOWNLOAD_DIR, { recursive: true, force: true });
}

function formatMegabytes(bytes) {
    return `${Math.round(bytes / 1_000_000)} MB`;
}

// Checks api.cijene.dev for a price archive newer than the one loaded, and
// imports it if there is one. Returns { status, date }, where status is:
//   "no-archives" - the API lists no archives at all
//   "up-to-date"  - the newest archive is already loaded
//   "not-ready"   - the newest archive is listed but can't be downloaded yet
//   "imported"    - the newest archive was downloaded and saved as current
// Throws on network, API or database errors; nothing is saved then, so the
// next check tries again.
export async function checkForNewPrices() {
    const latest = await fetchLatestArchive();
    if (!latest) return { status: "no-archives", date: null };

    const current = await getCurrentArchive();
    if (!isNewer(latest, current)) {
        return { status: "up-to-date", date: current.archiveDate };
    }

    await emptyDownloadDir();
    await fs.mkdir(DOWNLOAD_DIR, { recursive: true });
    const zipPath = path.join(DOWNLOAD_DIR, `${latest.date}.zip`);
    try {
        console.log(
            `[prices] Downloading archive ${latest.date} (${formatMegabytes(latest.size)})...`,
        );
        const startedAt = Date.now();
        if (!(await downloadArchive(latest, zipPath))) {
            return { status: "not-ready", date: latest.date };
        }
        const seconds = Math.round((Date.now() - startedAt) / 1000);
        console.log(
            `[prices] Downloaded archive ${latest.date} in ${seconds}s`,
        );

        // TODO (next step): read the prices from zipPath and store them, in
        // one transaction together with saving the archive below.
        await saveCurrentArchive(latest.date, latest.updated);
        return { status: "imported", date: latest.date };
    } finally {
        await emptyDownloadDir();
    }
}
