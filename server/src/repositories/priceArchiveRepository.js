import { query } from "../db/pool.js";

// Returns the currently loaded price archive, or null if none imported yet.
// archiveDate is a "YYYY-MM-DD" string (same format as the API's "date"),
export async function getCurrentArchive() {
    const { rows } = await query(
        `SELECT archive_date::text AS "archiveDate",
                archive_updated AS "archiveUpdated",
                imported_at AS "importedAt"
         FROM price_archive_state`,
    );
    return rows[0] ?? null;
}

// Records the archive whose prices are now loaded, replacing the previous one.
// date: "YYYY-MM-DD"; updated: a Date or an ISO timestamp string from the API.
export async function saveCurrentArchive(date, updated) {
    await query(
        `INSERT INTO price_archive_state (archive_date, archive_updated)
         VALUES ($1, $2)
         ON CONFLICT (id) DO UPDATE
         SET archive_date = EXCLUDED.archive_date,
             archive_updated = EXCLUDED.archive_updated,
             imported_at = now()`,
        [date, updated],
    );
}
