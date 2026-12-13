import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import en from "./locales/en.json";
import hr from "./locales/hr.json";

// The translation files against the code: nothing missing, nothing unused,
// and the same texts in every language.

const LOCALES = { en, hr };
const PLURAL = /_(zero|one|two|few|many|other)$/;

// All keys of a translation file, e.g. "login.title".
function keys(object, prefix = "") {
    return Object.entries(object).flatMap(([key, value]) =>
        typeof value === "object"
            ? keys(value, `${prefix}${key}.`)
            : [`${prefix}${key}`],
    );
}

// The source of every .js/.jsx file under a folder, tests left out.
function sources(folder) {
    const root = fileURLToPath(new URL(folder, import.meta.url));
    return fs
        .readdirSync(root, { recursive: true })
        .filter(
            (file) => /\.jsx?$/.test(file) && !/\.test\.|^test\b/.test(file),
        )
        .map((file) => fs.readFileSync(path.join(root, file), "utf8"))
        .join("\n");
}

const matches = (text, pattern) =>
    new Set([...text.matchAll(pattern)].map((match) => match[1]));

const clientCode = sources("../");
const serverCode = sources("../../../server/src/");

// Keys written out in the code: t("some.key").
const usedKeys = matches(clientCode, /\bt\(\s*"([\w.]+)"/g);

// Error codes the server can send, and the ones the client makes itself.
// ErrorMessage shows "errors.<code>" for each.
const errorCodes = new Set([
    ...matches(serverCode, /sendError\(\s*res,\s*[^,]+,\s*"([A-Z_]+)"/g),
    ...matches(serverCode, /(?:limitMessage|new ImageError)\(\s*"([A-Z_]+)"/g),
    ...matches(clientCode, /code:\s*"([A-Z_]+)"/g),
    ...matches(clientCode, /setLocalError\("([A-Z_]+)"\)/g),
    ...matches(clientCode, /\?\s*"([A-Z_]+)"\s*:/g), // "SERVER_ERROR" : ...
    "UNKNOWN", // the other fallback, in api/client.js and ErrorMessage
]);

test("the error codes are found in the code (so the checks below see them)", () => {
    for (const code of [
        "USERNAME_TAKEN",
        "TOO_MANY_SIGN_IN_ATTEMPTS",
        "IMAGE_DIMENSIONS_TOO_LARGE",
        "INVALID_REQUEST",
        "NETWORK_ERROR",
        "SERVER_ERROR",
        "GOOGLE_CONFIG_FAILED",
    ]) {
        expect(errorCodes).toContain(code);
    }
});

test.each(Object.keys(LOCALES))(
    "%s has every text the code uses, and every error code",
    (locale) => {
        const available = new Set(
            keys(LOCALES[locale]).map((key) => key.replace(PLURAL, "")),
        );
        const missing = [
            ...usedKeys,
            ...[...errorCodes].map((code) => `errors.${code}`),
        ].filter((key) => !available.has(key));
        expect(missing).toEqual([]);
    },
);

test("every language has the same texts", () => {
    const withoutPlurals = (locale) =>
        new Set(keys(LOCALES[locale]).map((key) => key.replace(PLURAL, "")));
    expect(withoutPlurals("hr")).toEqual(withoutPlurals("en"));
});

test.each(Object.keys(LOCALES))(
    "%s has every plural form its language needs",
    (locale) => {
        const needed = new Intl.PluralRules(locale).resolvedOptions()
            .pluralCategories;
        const plurals = keys(LOCALES[locale]).filter((key) => PLURAL.test(key));
        for (const base of new Set(plurals.map((k) => k.replace(PLURAL, "")))) {
            for (const category of needed) {
                expect(plurals).toContain(`${base}_${category}`);
            }
        }
    },
);

test("no text is unused", () => {
    // errors.* are used through their codes (checked above); time.* through
    // $t(...) inside other texts.
    const unused = keys(en).filter(
        (key) =>
            !usedKeys.has(key) &&
            !(key.startsWith("errors.") && errorCodes.has(key.slice(7))) &&
            !key.startsWith("time."),
    );
    expect(unused).toEqual([]);
});
