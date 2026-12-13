import assert from "node:assert/strict";
import { test } from "node:test";
import {
    addressKey,
    categoryVerdict,
    parseCents,
    productKey,
} from "../src/prices/normalize.js";

// How the price import reads the archive's raw values (prices/normalize.js).

// The digits with a valid check digit added.
function withCheckDigit(digits) {
    let sum = 0;
    let weight = 3;
    for (let i = digits.length - 1; i >= 0; i--) {
        sum += Number(digits[i]) * weight;
        weight = 4 - weight;
    }
    return digits + ((10 - (sum % 10)) % 10);
}

test("a valid barcode is the product's key in every chain, as 14 digits", () => {
    const ean13 = "3850104216770"; // a real one: Podravka baking powder
    assert.equal(productKey("konzum", "1", ean13), "03850104216770");
    assert.equal(productKey("spar", "2", ` ${ean13} `), "03850104216770");
    const ean8 = withCheckDigit("4001234");
    assert.equal(productKey("lidl", "3", ean8), `000000${ean8}`);
    const upc = withCheckDigit("01234567890");
    assert.equal(productKey("lidl", "4", upc), `00${upc}`);
    const gtin14 = withCheckDigit("1385010421677");
    assert.equal(productKey("metro", "5", gtin14), gtin14);
});

test("codes that only mean something in one chain are keyed by chain and product id", () => {
    const cases = [
        withCheckDigit("200000012345"), // EAN-13 2x: weighed goods, in-store labels
        withCheckDigit("290000012345"),
        withCheckDigit("041234567890"), // EAN-13 04x = UPC-A 4xxxx
        withCheckDigit("22345678901"), // UPC-A starting with 2
        withCheckDigit("2123456"), // EAN-8 starting with 2 or 0
        withCheckDigit("0123456"),
        "3850104216771", // wrong check digit
        "12345", // the chain's own short code
        "385010421677A",
        "0000000000000",
        "konzum:123", // the archive's form when there's no barcode
        "",
    ];
    for (const barcode of cases) {
        assert.equal(
            productKey("konzum", "123", barcode),
            "konzum:123",
            barcode,
        );
    }
    assert.equal(productKey("spar", "9", undefined), "spar:9");
});

test("prices are read in cents, with a decimal point or comma", () => {
    assert.equal(parseCents("1.99"), 199);
    assert.equal(parseCents("1,99"), 199);
    assert.equal(parseCents(" 0.97 "), 97);
    assert.equal(parseCents("12"), 1200);
    assert.equal(parseCents("6028.22"), 602822);
    for (const text of [
        "",
        " ",
        "0",
        "0.00",
        "-1.50",
        "0.001",
        "abc",
        undefined,
    ]) {
        assert.equal(parseCents(text), null, String(text));
    }
});

test("the same address with other capitals or spacing has the same key", () => {
    const key = addressKey("Ilica 1", "Zagreb");
    assert.equal(addressKey("  ILICA   1 ", " zagreb"), key);
    assert.equal(
        addressKey("Šetalište Ž. 2", "Đakovo"),
        "šetalište ž. 2|đakovo",
    );
    assert.notEqual(addressKey("Ilica 1", "Zadar"), key);
});

test("a chain's category tells food from non-food, if it's one of the known groups", () => {
    assert.equal(categoryVerdict("kaufland", "HRANA"), "food");
    assert.equal(categoryVerdict("ntl", " Piće "), "food");
    assert.equal(categoryVerdict("tommy", "SVJEŽI ODJELI"), "food");
    assert.equal(categoryVerdict("kaufland", "KOZMETIKA"), "non-food");
    assert.equal(categoryVerdict("tommy", "NEPREHRANA"), "non-food");
    assert.equal(categoryVerdict("ntl", "Ostalo"), null);
    assert.equal(categoryVerdict("studenac", "REGIONALNI KRUH"), null);
    assert.equal(categoryVerdict("konzum", ""), null);
    // Pet shops sell nothing for people to eat.
    assert.equal(
        categoryVerdict("petcentar", "Dog Snacks & Chews"),
        "non-food",
    );
    assert.equal(categoryVerdict("zoocity", ""), "non-food");
});
