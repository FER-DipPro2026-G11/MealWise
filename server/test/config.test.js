import assert from "node:assert/strict";
import { test } from "node:test";
import { readLlmSettings, readPriceSettings } from "../src/config.js";

// Price settings from the environment (config.js): checked on server start,
// so a typo stops the server instead of importing the wrong thing.

const enabled = {
    PRICE_UPDATES_ENABLED: "true",
    PRICE_CHAINS: "konzum, spar,trgovina-krk",
    PRICE_REGIONS: "HR-21,HR-01, HR-04",
};

test("price settings are read when price updates are on", () => {
    assert.deepEqual(readPriceSettings(enabled), {
        chains: ["konzum", "spar", "trgovina-krk"],
        regions: ["HR-21", "HR-01", "HR-04"],
        geocoderEmail: null,
    });
    const withEmail = { ...enabled, GEOCODER_EMAIL: " dev@example.com " };
    assert.equal(readPriceSettings(withEmail).geocoderEmail, "dev@example.com");
});

test("with price updates off (the default), the other price settings don't matter", () => {
    assert.equal(readPriceSettings({}), null);
    assert.equal(
        readPriceSettings({
            PRICE_UPDATES_ENABLED: "false",
            PRICE_CHAINS: "?",
        }),
        null,
    );
});

test("price updates need chains and regions", () => {
    const message = /PRICE_CHAINS and PRICE_REGIONS must be set/;
    assert.throws(
        () => readPriceSettings({ ...enabled, PRICE_CHAINS: " " }),
        message,
    );
    assert.throws(
        () => readPriceSettings({ ...enabled, PRICE_REGIONS: undefined }),
        message,
    );
});

test("invalid price settings stop the server", () => {
    const cases = [
        [{ PRICE_UPDATES_ENABLED: "yes" }, /PRICE_UPDATES_ENABLED/],
        [{ PRICE_CHAINS: "Konzum" }, /archive folder names.*"Konzum"/],
        [{ PRICE_CHAINS: "konzum,,spar" }, /got ""/],
        [{ PRICE_CHAINS: "konzum,spar,konzum" }, /"konzum" more than once/],
        [{ PRICE_REGIONS: "HR-22" }, /HR-01 to HR-21, got "HR-22"/],
        [{ PRICE_REGIONS: "Zagreb" }, /got "Zagreb"/],
        [{ GEOCODER_EMAIL: "not an email" }, /GEOCODER_EMAIL/],
    ];
    for (const [change, message] of cases) {
        assert.throws(
            () => readPriceSettings({ ...enabled, ...change }),
            message,
        );
    }
});

test("LLM settings: off without LLM_BASE_URL, else all three are needed", () => {
    assert.equal(readLlmSettings({}), null);
    assert.equal(readLlmSettings({ LLM_BASE_URL: " ", LLM_MODEL: "m" }), null);
    assert.deepEqual(
        readLlmSettings({
            LLM_BASE_URL: " https://llm.example.com/v1/ ",
            LLM_API_KEY: "key",
            LLM_MODEL: "qwen/qwen4-35b-a3b",
        }),
        {
            baseUrl: "https://llm.example.com/v1",
            apiKey: "key",
            model: "qwen/qwen4-35b-a3b",
        },
    );

    const full = {
        LLM_BASE_URL: "https://llm.example.com/v1",
        LLM_API_KEY: "key",
        LLM_MODEL: "model",
    };
    const cases = [
        [{ LLM_API_KEY: "" }, /LLM_API_KEY and LLM_MODEL must be set/],
        [{ LLM_MODEL: undefined }, /LLM_API_KEY and LLM_MODEL must be set/],
        [{ LLM_BASE_URL: "llm.example.com" }, /http\(s\) URL/],
        [{ LLM_BASE_URL: "ftp://llm.example.com" }, /http\(s\) URL/],
    ];
    for (const [change, message] of cases) {
        assert.throws(() => readLlmSettings({ ...full, ...change }), message);
    }
});
