// Dumps the whole database into server/src/db/dumps/dump-<time>.sql.
// What is included: see ../dump.js. Restore with `npm run db:restore`.

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pool from "../pool.js";
import { createDump } from "../dump.js";

const DUMPS_DIR = fileURLToPath(new URL("../dumps/", import.meta.url));

const client = await pool.connect();
try {
    const { sql, rowCounts, skippedTables, warnings } =
        await createDump(client);

    await fs.mkdir(DUMPS_DIR, { recursive: true });
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    const file = path.join(DUMPS_DIR, `dump-${timestamp}.sql`);
    await fs.writeFile(file, sql);

    for (const [table, count] of rowCounts) {
        console.log(`  ${table}: ${count} rows`);
    }
    for (const table of skippedTables) {
        console.log(
            `  ${table}: rows not dumped (the price import refills it)`,
        );
    }
    for (const warning of warnings) console.warn(`  WARNING: ${warning}`);
    console.log(`Dump written to ${file}`);
} finally {
    client.release();
    await pool.end();
}
