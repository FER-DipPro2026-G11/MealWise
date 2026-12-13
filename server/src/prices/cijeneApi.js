import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const LIST_URL = "https://api.cijene.dev/v0/list";
const LIST_TIMEOUT_MS = 30 * 1000;

// An archive is large, give up if the whole download takes longer than this.
const DOWNLOAD_TIMEOUT_MS = 25 * 60 * 1000;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Turns one entry of the list into { date, url, size, updated }, or null if
// it doesn't look like a valid archive.
function parseArchive(entry) {
    const { date, url, size, updated } = entry ?? {};
    if (typeof date !== "string" || !DATE_PATTERN.test(date)) return null;
    if (typeof url !== "string" || !URL.canParse(url)) return null;
    if (new URL(url).protocol !== "https:") return null;
    if (!Number.isInteger(size) || size <= 0) return null;
    const updatedDate = new Date(updated);
    if (typeof updated !== "string" || Number.isNaN(updatedDate.getTime())) {
        return null;
    }
    return { date, url, size, updated: updatedDate };
}

// Returns the newest archive as { date: "YYYY-MM-DD", url, size (bytes),
// updated: Date }, or null if the list is empty.
export async function fetchLatestArchive() {
    const res = await fetch(LIST_URL, {
        signal: AbortSignal.timeout(LIST_TIMEOUT_MS),
    });
    if (!res.ok) {
        throw new Error(`Archive list request failed: HTTP ${res.status}`);
    }
    const body = await res.json();
    if (!Array.isArray(body?.archives)) {
        throw new Error("Archive list response has no archives array");
    }

    const archives = body.archives.map(parseArchive).filter(Boolean);
    const skipped = body.archives.length - archives.length;
    if (skipped > 0) {
        console.warn(
            `[prices] Skipped ${skipped} invalid archive list entries`,
        );
    }

    // Pick the newest date
    let latest = null;
    for (const archive of archives) {
        if (!latest || archive.date > latest.date) latest = archive;
    }
    return latest;
}

// Streams the archive into the file at destPath, without holding it in memory.
// Returns false if the archive isn't there yet (HTTP 404), true once it is
// downloaded completely. Throws if the download fails or is cut short; the
// caller deletes whatever was written to destPath.
export async function downloadArchive(archive, destPath) {
    const res = await fetch(archive.url, {
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (res.status === 404) return false;
    if (!res.ok || !res.body) {
        throw new Error(
            `Archive download failed: HTTP ${res.status} for ${archive.url}`,
        );
    }

    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(destPath));

    const { size } = await fs.promises.stat(destPath);
    if (size !== archive.size) {
        throw new Error(
            `Archive ${archive.date} is incomplete: got ${size} bytes, expected ${archive.size}`,
        );
    }
    return true;
}
