// Turning the archive's raw values into what's stored: product keys, prices
// in cents, address keys and food/non-food verdicts. All pure functions.

// Whether a barcode means the same product in every chain: a valid EAN-8,
// UPC-A, EAN-13 or GTIN-14 outside the "restricted circulation" ranges, which
// chains use for their own codes (weighed goods, in-store labels): there, the
// same number is a different product in each chain.
function isSharedGtin(code) {
    if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) {
        return false;
    }
    if (/^0+$/.test(code) || !hasValidCheckDigit(code)) return false;
    if (code.length === 8) return code[0] !== "0" && code[0] !== "2";
    // As GTIN-14, position 1 is where an EAN-13 starts: 2x is restricted,
    // and so are 02x and 04x (UPC-A starting with 2 or 4).
    const gtin = code.padStart(14, "0");
    return gtin[1] !== "2" && !["02", "04"].includes(gtin.slice(1, 3));
}

function hasValidCheckDigit(code) {
    let sum = 0;
    let weight = 3; // from the right, digits are weighted 3, 1, 3, 1...
    for (let i = code.length - 2; i >= 0; i--) {
        sum += Number(code[i]) * weight;
        weight = 4 - weight;
    }
    return (10 - (sum % 10)) % 10 === Number(code.at(-1));
}

// The key products are stored and merged by (products.barcode): the barcode
// as GTIN-14 (zero-padded) if it means the same product everywhere, else
// "chain:product_id", the archive's own form for products without a barcode.
export function productKey(chain, productId, barcode) {
    const code = (barcode ?? "").trim();
    return isSharedGtin(code)
        ? code.padStart(14, "0")
        : `${chain}:${productId}`;
}

// A price as the archive writes it ("1.99", some chains "1,99") in cents, or
// null if it's empty, not a number, or not positive.
export function parseCents(text) {
    const trimmed = (text ?? "").trim();
    if (trimmed === "") return null;
    const cents = Math.round(Number(trimmed.replace(",", ".")) * 100);
    return Number.isFinite(cents) && cents > 0 ? cents : null;
}

// Trimmed text, or null if empty.
export function cleanText(text) {
    const trimmed = (text ?? "").trim();
    return trimmed === "" ? null : trimmed;
}

// Text for searching (products.search_text): lowercase, diacritics removed
// ("Čokolada" -> "cokolada", đ -> d), spaces collapsed. Search words go
// through the same, so they match however they're typed.
export function searchText(...parts) {
    return parts
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replaceAll("đ", "d")
        .replace(/\s+/g, " ")
        .trim();
}

// The key an address is geocoded and stored by (store_locations.address_key):
// the same address written with other capitals or spacing is the same place.
export function addressKey(address, city) {
    const clean = (text) => text.trim().toLowerCase().replace(/\s+/g, " ");
    return `${clean(address)}|${clean(city)}`;
}

// Categories as chains name them (lowercase). Most chains that publish
// categories use these groups from the price regulation; Tommy has its own.
// Anything else ("Ostalo", Studenac's detailed categories) says nothing.
const FOOD_CATEGORIES = new Set([
    "hrana",
    "piće",
    "pakirana hrana i piće",
    "svježi odjeli",
    "hlađeno i smrznuto",
]);
const NON_FOOD_CATEGORIES = new Set([
    "proizvodi za kućanstvo",
    "kozmetika",
    "sredstva za čišćenje",
    "toaletne potrepštine",
    "neprehrana",
    "duhanski proizvodi",
    "ambalaža",
]);

// Pet shops: whatever they sell isn't food for people, pet food included,
// which other chains sell too but don't categorize.
const NON_FOOD_CHAINS = new Set(["petcentar", "zoocity"]);

// What one chain's category says about a product: "food" (or drink),
// "non-food", or null if it doesn't tell.
export function categoryVerdict(chain, category) {
    if (NON_FOOD_CHAINS.has(chain)) return "non-food";
    const name = (category ?? "").trim().toLowerCase();
    if (FOOD_CATEGORIES.has(name)) return "food";
    if (NON_FOOD_CATEGORIES.has(name)) return "non-food";
    return null;
}
