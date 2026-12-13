import { parse } from "csv-parse";
import yauzl from "yauzl";

// Opens a price archive (a zip from api.cijene.dev) without unpacking it:
// each CSV is read straight from the zip, one row at a time, so even the
// largest (about 200 MB) never has to fit in memory.
//
// Returns { chains, rows(chain, file), close() }: chains are the folders that
// have prices, sorted; rows(chain, "stores" | "products" | "prices") yields
// each row of <chain>/<file>.csv as an object keyed by the header's column
// names (older archives lack some columns).
export async function openArchive(zipPath) {
    const zipfile = await new Promise((resolve, reject) => {
        yauzl.open(
            zipPath,
            { lazyEntries: true, autoClose: false },
            (err, zf) => (err ? reject(err) : resolve(zf)),
        );
    });
    let entries;
    try {
        entries = await readEntries(zipfile);
    } catch (err) {
        zipfile.close();
        throw err;
    }
    const chains = [...entries.keys()]
        .filter((name) => /^[^/]+\/prices\.csv$/.test(name))
        .map((name) => name.split("/")[0])
        .sort();

    async function* rows(chain, file) {
        const name = `${chain}/${file}.csv`;
        const entry = entries.get(name);
        if (!entry) throw new Error(`The archive has no ${name}`);
        const input = await new Promise((resolve, reject) => {
            zipfile.openReadStream(entry, (err, stream) =>
                err ? reject(err) : resolve(stream),
            );
        });
        const parser = parse({
            columns: true,
            skip_empty_lines: true,
            relax_column_count: true,
        });
        input.on("error", (err) => parser.destroy(err));
        input.pipe(parser);
        try {
            yield* parser;
        } finally {
            // Also when the caller stops early.
            input.destroy();
            parser.destroy();
        }
    }

    return { chains, rows, close: () => zipfile.close() };
}

// All entries of the zip by file name.
function readEntries(zipfile) {
    return new Promise((resolve, reject) => {
        const entries = new Map();
        zipfile.on("entry", (entry) => {
            entries.set(entry.fileName, entry);
            zipfile.readEntry();
        });
        zipfile.on("end", () => resolve(entries));
        zipfile.on("error", reject);
        zipfile.readEntry();
    });
}
