import {
    addressKey,
    categoryVerdict,
    cleanText,
    parseCents,
    productKey,
    searchText,
} from "./normalize.js";
import * as repo from "../repositories/priceRepository.js";

// Geocoding stops for this import after this many errors in a row (the
// service is down or refuses us); the rest is looked up next time.
const MAX_GEOCODING_ERRORS = 5;

const log = (message) => console.log(`[prices] ${message}`);
const formatCount = (n) => n.toLocaleString("en-US");

// Imports the chains (in order) from an opened archive (archive.js), whose
// list entry `archiveInfo` ({ date, updated }) is recorded with each chain.
// Each chain is replaced in its own transaction. A chain whose files can't
// be read or saved fails alone: its previous prices stay, the others are
// still imported.
//   priority: all configured chains in order; for products several chains
//     sell, the earliest one's details win (then other chains, by name).
//   regions: counties (ISO 3166-2) whose stores are imported.
//   geocode: from geocoder.js.
// Returns { imported, failed }: chain names.
export async function importChains({
    archive,
    archiveInfo,
    chains,
    priority,
    regions,
    geocode,
}) {
    const failures = new Set();
    const fail = (chain, err) => {
        console.error(`[prices] Importing ${chain} failed:`, err);
        failures.add(chain);
    };

    const storesByChain = await readAllStores(archive);
    for (const chain of chains) {
        if (!storesByChain.has(chain)) {
            fail(chain, new Error(`Can't read ${chain}/stores.csv`));
        }
    }
    const locations = await locateStores(
        chains.flatMap((chain) => storesByChain.get(chain) ?? []),
        storesByChain,
        geocode,
    );

    // Which stores and products each chain's import covers.
    const plans = new Map();
    for (const chain of chains.filter((c) => !failures.has(c))) {
        const stores = storesByChain
            .get(chain)
            .filter((s) => regions.includes(locations.get(s.key)?.county))
            .map((s) => ({
                code: s.code,
                type: s.type,
                locationId: locations.get(s.key).id,
            }));
        const storeCodes = new Set(stores.map((s) => s.code));
        try {
            const productKeys = await soldProductKeys(
                archive,
                chain,
                storeCodes,
            );
            plans.set(chain, { stores, storeCodes, productKeys });
        } catch (err) {
            fail(chain, err);
        }
    }
    const productInfo = await readProductInfo(
        archive,
        new Set(
            [...plans.values()].flatMap((p) => [...p.productKeys.values()]),
        ),
        [
            ...priority.filter((c) => archive.chains.includes(c)),
            ...archive.chains.filter((c) => !priority.includes(c)),
        ],
    );

    const imported = [];
    for (const [chain, plan] of plans) {
        try {
            await importChain(chain, plan, productInfo, {
                archive,
                archiveInfo,
                regions,
            });
            imported.push(chain);
        } catch (err) {
            fail(chain, err);
        }
    }
    return { imported, failed: chains.filter((c) => failures.has(c)) };
}

// --- Stores and where they are ----------------------------------------------

// Stores of every chain in the archive (all of them, to fill in each other's
// zipcodes): Map of chain -> [{ code, type, address, city, zipcode, key }].
// Leaves out webshops and stores without an address, which aren't anywhere,
// and chains whose stores.csv can't be read.
async function readAllStores(archive) {
    const storesByChain = new Map();
    for (const chain of archive.chains) {
        const stores = [];
        try {
            for await (const row of archive.rows(chain, "stores")) {
                const code = cleanText(row.store_id);
                const type = cleanText(row.type);
                const address = cleanText(row.address);
                const city = cleanText(row.city);
                if (!code || !address || !city) continue;
                if (type?.toLowerCase() === "webshop") continue;
                stores.push({
                    code,
                    type,
                    address,
                    city,
                    zipcode: zipcodeOrNull(row.zipcode),
                    key: addressKey(address, city),
                });
            }
        } catch (err) {
            console.warn(`[prices] Can't read ${chain}/stores.csv:`, err);
            continue;
        }
        storesByChain.set(chain, stores);
    }
    return storesByChain;
}

function zipcodeOrNull(text) {
    const zipcode = (text ?? "").replace(/\s/g, "");
    return /^\d{5}$/.test(zipcode) ? zipcode : null;
}

// Saves the stores' addresses and geocodes the new ones. Returns Map of
// address key -> { id, county }, for addresses that could be saved.
//
// Six chains publish no zipcodes. A store without one gets the zipcode
// another chain published for the same address; failing that, the geocoder's,
// or the one all stores in its city share (cities with several zipcodes,
// like Zagreb, give none).
async function locateStores(stores, storesByChain, geocode) {
    const byAddress = new Map();
    const byCity = new Map();
    for (const store of [...storesByChain.values()].flat()) {
        if (!store.zipcode) continue;
        if (!byAddress.has(store.key)) byAddress.set(store.key, store.zipcode);
        const city = store.city.toLowerCase();
        if (!byCity.has(city)) byCity.set(city, new Set());
        byCity.get(city).add(store.zipcode);
    }
    const cityZipcode = (city) => {
        const zipcodes = byCity.get(city.toLowerCase());
        return zipcodes?.size === 1 ? [...zipcodes][0] : null;
    };

    const unique = new Map();
    for (const s of stores) {
        if (unique.has(s.key)) continue;
        unique.set(s.key, {
            key: s.key,
            address: s.address,
            city: s.city,
            zipcode: s.zipcode ?? byAddress.get(s.key) ?? null,
        });
    }
    const saved = await repo.saveLocations([...unique.values()]);

    const pending = [...saved].filter(([, l]) => l.needsGeocoding);
    if (pending.length > 0) {
        const minutes = Math.ceil((pending.length * 1.1) / 60);
        log(
            `Geocoding ${formatCount(pending.length)} new addresses (at least ${minutes} min)...`,
        );
    }
    let errorsInRow = 0;
    let done = 0;
    for (const [key, location] of pending) {
        const { address, city } = unique.get(key);
        const fallbackZipcode = cityZipcode(city);
        let result;
        try {
            result = await geocode({
                address,
                city,
                zipcode: location.zipcode ?? fallbackZipcode,
            });
            errorsInRow = 0;
        } catch (err) {
            console.error(
                `[prices] Geocoding "${address}, ${city}" failed:`,
                err,
            );
            if (++errorsInRow >= MAX_GEOCODING_ERRORS) {
                log(
                    "Too many geocoding errors, stopping until the next import",
                );
                break;
            }
            continue;
        }
        const { county } = await repo.saveGeocoding(
            location.id,
            result,
            fallbackZipcode,
        );
        location.county = county;
        location.needsGeocoding = false;
        if (++done % 100 === 0) {
            log(
                `Geocoded ${formatCount(done)} of ${formatCount(pending.length)}`,
            );
        }
    }

    // Addresses still waiting for geocoding have no county: their stores are
    // left out until a later import finds them.
    return new Map(
        [...saved]
            .filter(([, l]) => !l.needsGeocoding)
            .map(([key, l]) => [key, { id: l.id, county: l.county }]),
    );
}

// --- Products and prices ----------------------------------------------------

// The chain's prices in the given stores, as stored: rows with available=0
// or no valid price are left out, and a sale price replaces a higher price
// (most chains already put it in price, but not all).
async function* keptPrices(archive, chain, storeCodes) {
    for await (const row of archive.rows(chain, "prices")) {
        const storeCode = cleanText(row.store_id);
        const productId = cleanText(row.product_id);
        if (!storeCodes.has(storeCode) || !productId) continue;
        if (cleanText(row.available) === "0") continue;
        const price = parseCents(row.price);
        if (price === null) continue;
        const special = parseCents(row.special_price);
        yield {
            storeCode,
            productId,
            priceCents: special !== null && special < price ? special : price,
            unitPriceCents: parseCents(row.unit_price),
        };
    }
}

// The chain's products sold in the given stores: Map of the chain's product
// id -> product key (see productKey).
async function soldProductKeys(archive, chain, storeCodes) {
    const sold = new Set();
    for await (const price of keptPrices(archive, chain, storeCodes)) {
        sold.add(price.productId);
    }
    const keys = new Map();
    for await (const row of archive.rows(chain, "products")) {
        const id = cleanText(row.product_id);
        if (sold.has(id)) keys.set(id, productKey(chain, id, row.barcode));
    }
    return keys;
}

// What all chains in the archive say about the products with these keys,
// merged: Map of key -> { name, brand, unit, quantity, food, nonFood }.
// Chains are read in `order`: name and brand come from the first that has
// them, unit and quantity together from the first that gives a quantity (each
// chain writes them its own way, so they aren't mixed). food and nonFood:
// whether any chain's category says so. A chain whose products.csv breaks
// off adds what was read up to there.
async function readProductInfo(archive, keys, order) {
    const info = new Map();
    for (const chain of order) {
        try {
            await addProductInfo(info, archive, chain, keys);
        } catch (err) {
            console.warn(`[prices] Can't read ${chain}/products.csv:`, err);
        }
    }
    return info;
}

// Adds one chain's details to info (see readProductInfo).
async function addProductInfo(info, archive, chain, keys) {
    for await (const row of archive.rows(chain, "products")) {
        const id = cleanText(row.product_id);
        if (!id) continue;
        const key = productKey(chain, id, row.barcode);
        if (!keys.has(key)) continue;
        let product = info.get(key);
        if (!product) {
            product = {
                name: null,
                brand: null,
                unit: null,
                quantity: null,
                food: false,
                nonFood: false,
            };
            info.set(key, product);
        }
        product.name ??= cleanText(row.name);
        product.brand ??= cleanText(row.brand);
        const quantity = cleanText(row.quantity);
        if (product.quantity === null && quantity !== null) {
            product.quantity = quantity;
            product.unit = cleanText(row.unit);
        } else if (product.quantity === null) {
            product.unit ??= cleanText(row.unit);
        }
        const verdict = categoryVerdict(chain, row.category);
        if (verdict === "food") product.food = true;
        if (verdict === "non-food") product.nonFood = true;
    }
}

// The products to save for a chain: all it sells, except those known to be
// non-food (a chain says so and none says food) or without a name.
function productsToSave(productKeys, productInfo) {
    const products = [];
    for (const key of new Set(productKeys.values())) {
        const p = productInfo.get(key);
        if (!p?.name || (p.nonFood && !p.food)) continue;
        products.push({
            key,
            name: p.name,
            brand: p.brand,
            unit: p.unit,
            quantity: p.quantity,
            categoryKnown: p.food && !p.nonFood,
            searchText: searchText(p.name, p.brand, key),
        });
    }
    return products;
}

// --- One chain ----------------------------------------------------------------

// Brings the chain's stores, products and prices in line with the archive,
// in one transaction, writing only what changed; then reclaims the space of
// rows it replaced.
async function importChain(chain, plan, productInfo, context) {
    const { archive, archiveInfo, regions } = context;
    const started = Date.now();
    const products = productsToSave(plan.productKeys, productInfo);
    let priceCount = 0;

    await repo.inTransaction(async (client) => {
        const storeIds = await repo.replaceStores(client, chain, plan.stores);
        const productIds = await repo.saveProducts(client, products);

        // Prices are saved one store at a time (the archive lists them by
        // store), one per product: the lowest if a product is listed twice.
        // Which products each store has is kept, to delete the rest after.
        const listed = new Map(); // store id -> product ids
        let block = new Map(); // product id -> price, of blockStore
        let blockStore;
        const saveBlock = async () => {
            await repo.savePrices(client, [...block.values()]);
            if (!listed.has(blockStore)) listed.set(blockStore, []);
            listed.get(blockStore).push(...block.keys());
            priceCount += block.size;
            block = new Map();
        };
        for await (const p of keptPrices(archive, chain, plan.storeCodes)) {
            const productId = productIds.get(plan.productKeys.get(p.productId));
            if (productId === undefined) continue; // non-food or no name
            const storeId = storeIds.get(p.storeCode);
            if (storeId !== blockStore) {
                if (block.size > 0) await saveBlock();
                blockStore = storeId;
            }
            if (p.priceCents < (block.get(productId)?.priceCents ?? Infinity)) {
                block.set(productId, {
                    storeId,
                    productId,
                    priceCents: p.priceCents,
                    unitPriceCents: p.unitPriceCents,
                });
            }
        }
        if (block.size > 0) await saveBlock();
        for (const storeId of storeIds.values()) {
            await repo.deleteOtherPrices(
                client,
                storeId,
                listed.get(storeId) ?? [],
            );
        }
        await repo.summarizeChainPrices(client, chain);
        await repo.saveChainImport(client, chain, archiveInfo, regions);
    });
    await repo.vacuumPriceTables();

    const seconds = Math.round((Date.now() - started) / 1000);
    log(
        `${chain}: ${formatCount(plan.stores.length)} stores, ` +
            `${formatCount(products.length)} products, ` +
            `${formatCount(priceCount)} prices (${seconds}s)`,
    );
}
