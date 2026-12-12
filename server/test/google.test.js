import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { OAuth2Client } from "google-auth-library";
import {
    googleConfig,
    newGoogleNonce,
    validGoogleNonce,
    sameNonce,
    verifyGoogleCredential,
} from "../src/utils/google.js";

// utils/google.js: its settings, the sign-in nonce and checking Google's
// ID token.

afterEach(() => mock.restoreAll());

test("Google challenge is unpredictable, expires, and rejects future/malformed values", () => {
    const first = newGoogleNonce();
    assert.ok(validGoogleNonce(first));
    assert.notEqual(first, newGoogleNonce());
    assert.equal(validGoogleNonce(undefined), false);
    assert.equal(validGoogleNonce("invalid"), false);
    const random = first.split(".")[1];
    assert.equal(
        validGoogleNonce(`${Date.now() - 11 * 60 * 1000}.${random}`),
        false,
    );
    assert.equal(
        validGoogleNonce(`${Date.now() + 60 * 1000}.${random}`),
        false,
    );
    assert.ok(sameNonce(first, first));
    assert.equal(sameNonce(first, newGoogleNonce()), false);
    assert.equal(sameNonce(first, "short"), false);
    assert.equal(sameNonce(undefined, first), false);
});

test("credential verification supplies the configured audience to Google's verifier", async () => {
    const nonce = newGoogleNonce();
    const verifier = mock.method(
        OAuth2Client.prototype,
        "verifyIdToken",
        async () => ({
            getPayload: () => ({
                sub: "google-user",
                email: "test@example.com",
                email_verified: true,
                nonce,
            }),
        }),
    );
    assert.deepEqual(
        await verifyGoogleCredential("signed-token", "our-client", nonce),
        {
            sub: "google-user",
            email: "test@example.com",
        },
    );
    assert.deepEqual(verifier.mock.calls[0].arguments[0], {
        idToken: "signed-token",
        audience: "our-client",
    });
});

test("Google verification failures are rejected", async () => {
    mock.method(OAuth2Client.prototype, "verifyIdToken", async () => {
        throw new Error("Signature, audience or expiry check failed");
    });
    await assert.rejects(
        verifyGoogleCredential("bad-token", "client", newGoogleNonce()),
    );
});

test("verified tokens still require a matching nonce and verified email", async () => {
    const nonce = newGoogleNonce();
    let payload = {
        sub: "google-user",
        email: "test@example.com",
        email_verified: true,
        nonce,
    };
    mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({
        getPayload: () => payload,
    }));
    for (const change of [
        { nonce: newGoogleNonce() },
        { email_verified: false },
        { sub: "" },
        { email: "" },
    ]) {
        const valid = payload;
        payload = { ...payload, ...change };
        await assert.rejects(verifyGoogleCredential("token", "client", nonce));
        payload = valid;
    }
});

// Runs fn with these environment variables (undefined removes one), then
// puts them back.
function withEnv(vars, fn) {
    const saved = Object.fromEntries(
        Object.keys(vars).map((name) => [name, process.env[name]]),
    );
    const set = (values) => {
        for (const [name, value] of Object.entries(values)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    };
    set(vars);
    try {
        return fn();
    } finally {
        set(saved);
    }
}

test("Google settings are required, since there's no other way to sign in", () => {
    for (const vars of [
        { GOOGLE_CLIENT_ID: undefined, APP_ORIGIN: "http://localhost:5173" },
        { GOOGLE_CLIENT_ID: "client", APP_ORIGIN: undefined },
        { GOOGLE_CLIENT_ID: "  ", APP_ORIGIN: "http://localhost:5173" },
    ]) {
        withEnv(vars, () =>
            assert.throws(googleConfig, /GOOGLE_CLIENT_ID and APP_ORIGIN/),
        );
    }
    withEnv({ GOOGLE_CLIENT_ID: "client", APP_ORIGIN: "localhost" }, () =>
        assert.throws(googleConfig, /APP_ORIGIN must be a URL/),
    );
});

test("APP_ORIGIN is reduced to its origin, as browsers send it", () => {
    const config = withEnv(
        {
            GOOGLE_CLIENT_ID: " client ",
            APP_ORIGIN: "https://MealWise.example/some/page",
        },
        googleConfig,
    );
    assert.deepEqual(config, {
        clientId: "client",
        origin: "https://mealwise.example",
    });
});
