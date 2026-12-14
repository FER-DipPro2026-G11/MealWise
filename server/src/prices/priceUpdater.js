import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openArchive } from "./archive.js";
import { downloadArchive, fetchLatestArchive } from "./cijeneApi.js";
import { importChains } from "./priceImporter.js";
import {
    deleteChains,
    deleteUnsoldProducts,
    getChainImports,
    vacuumPriceTables,
    withPriceUpdateLock,
} from "../repositories/priceRepository.js";

// Downloaded archives go here. An archive stays until all chains are imported
// from it (so a failed chain doesn't mean downloading it again); a file left
// behind by a crash or a `--watch` restart is replaced on the next download.
const DOWNLOAD_DIR = path.join(os.tmpdir(), "mealwise-price-archives");

// True if the file exists and has the archive's size.
async function isDownloaded(file, size) {
    try {
        return (await fs.stat(file)).size === size;
    } catch {
        return false;
    }
}

function formatMegabytes(bytes) {
    return `${Math.round(bytes / 1_000_000)} MB`;
}

// Whether a chain must be imported from the `latest` archive: it never was,
// it was from an older archive (or the same day published earlier), or with
// other regions.
function isDue(imported, latest, regions) {
    if (!imported) return true;
    if (latest.date !== imported.archiveDate) {
        return latest.date > imported.archiveDate;
    }
    if (latest.updated.getTime() > imported.archiveUpdated.getTime()) {
        return true;
    }
    const sorted = (list) => [...list].sort().join(",");
    return sorted(imported.regions) !== sorted(regions);
}

// Keeps the database's prices up to date with api.cijene.dev for the
// chains and regions of the price settings (config.js). geocode: from
// geocoder.js. api, downloadDir and lock replace the network, the download
// folder and the lock between servers (withPriceUpdateLock) in tests.
// Returns { check }, see below.
export function createPriceUpdater({
    chains,
    regions,
    geocode,
    api = { fetchLatestArchive, downloadArchive },
    downloadDir = DOWNLOAD_DIR,
    lock = withPriceUpdateLock,
}) {
    const emptyDownloadDir = () =>
        fs.rm(downloadDir, { recursive: true, force: true });

    // Configured chains the newest archive doesn't have: they're skipped
    // until a newer archive comes, instead of downloading this one again.
    let missing = { archiveId: null, chains: [] };

    // Imports what's due from the newest archive, unless another server
    // using the same database is checking right now. Returns { status, date }
    // (date: the newest archive's), where status is:
    //   "busy"        - another server is checking; this one did nothing
    //                   (date: null)
    //   "no-archives" - the API lists no archives at all
    //   "up-to-date"  - every configured chain is imported from the newest
    //   "not-ready"   - the newest archive is listed but can't be downloaded yet
    //   "imported"    - the archive was imported; then also { imported,
    //                   failed, missing }: chains imported, chains that failed
    //                   (tried again next check), chains not in the archive
    // Chains no longer configured are deleted first. Throws on network, API or
    // database errors outside a chain's import; the next check tries again.
    async function check() {
        const { ran, result } = await lock(importLatest);
        return ran ? result : { status: "busy", date: null };
    }

    // check() itself, once no other server is checking.
    async function importLatest() {
        const latest = await api.fetchLatestArchive();
        if (!latest) return { status: "no-archives", date: null };

        const imports = await getChainImports();
        const removed = [...imports.keys()].filter((c) => !chains.includes(c));
        if (removed.length > 0) {
            await deleteChains(removed);
            await deleteUnsoldProducts();
            console.log(`[prices] Deleted chains ${removed.join(", ")}`);
        }

        const archiveId = `${latest.date}-${latest.updated.getTime()}`;
        const due = chains.filter(
            (chain) =>
                isDue(imports.get(chain), latest, regions) &&
                !(
                    missing.archiveId === archiveId &&
                    missing.chains.includes(chain)
                ),
        );
        if (due.length === 0) {
            return { status: "up-to-date", date: latest.date };
        }

        const zipPath = path.join(downloadDir, `${archiveId}.zip`);
        if (!(await isDownloaded(zipPath, latest.size))) {
            await emptyDownloadDir();
            await fs.mkdir(downloadDir, { recursive: true });
            console.log(
                `[prices] Downloading archive ${latest.date} (${formatMegabytes(latest.size)})...`,
            );
            const startedAt = Date.now();
            let downloaded;
            try {
                downloaded = await api.downloadArchive(latest, zipPath);
            } catch (err) {
                await emptyDownloadDir();
                throw err;
            }
            if (!downloaded) {
                await emptyDownloadDir();
                return { status: "not-ready", date: latest.date };
            }
            const seconds = Math.round((Date.now() - startedAt) / 1000);
            console.log(
                `[prices] Downloaded archive ${latest.date} in ${seconds}s`,
            );
        }

        const archive = await openArchive(zipPath);
        let result = { imported: [], failed: [] };
        let absent;
        try {
            absent = due.filter((chain) => !archive.chains.includes(chain));
            if (absent.length > 0) {
                missing = { archiveId, chains: absent };
                console.warn(
                    `[prices] Archive ${latest.date} has no ${absent.join(", ")}`,
                );
            }
            const present = due.filter((c) => archive.chains.includes(c));
            if (present.length > 0) {
                result = await importChains({
                    archive,
                    archiveInfo: latest,
                    chains: present,
                    priority: chains,
                    regions,
                    geocode,
                });
            }
        } finally {
            archive.close();
        }

        await deleteUnsoldProducts();
        await vacuumPriceTables();
        if (result.failed.length === 0) await emptyDownloadDir();
        return {
            status: "imported",
            date: latest.date,
            ...result,
            missing: absent,
        };
    }

    return { check };
}
