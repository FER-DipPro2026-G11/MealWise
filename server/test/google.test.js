import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { OAuth2Client } from "google-auth-library";
import {
    newGoogleNonce,
    validGoogleNonce,
    sameNonce,
    verifyGoogleCredential,
} from "../src/utils/google.js";
import { hashPassword, verifyPassword } from "../src/utils/password.js";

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

test("Google-only accounts cannot authenticate with a local password", async () => {
    assert.equal(await verifyPassword("anything", null), false);
    assert.equal(await verifyPassword("anything", undefined), false);
    assert.equal(await verifyPassword("anything", "not-a-hash"), false);
});

test("existing password hashing and verification continue working", async () => {
    const stored = await hashPassword("correct-password");
    assert.ok(await verifyPassword("correct-password", stored));
    assert.equal(await verifyPassword("wrong-password", stored), false);
});

test("password login rejects a Google-only user even when the dummy password matches", async () => {
    process.env.DATABASE_URL ||= "postgresql://test:test@localhost/test";
    const { default: pool } = await import("../src/db/pool.js");
    mock.method(pool, "query", async (sql) => {
        assert.match(sql, /FROM users/);
        return {
            rows: [
                {
                    id: 1,
                    username: "googleonly",
                    email: "test@example.com",
                    passwordHash: null,
                    hasAvatar: false,
                },
            ],
        };
    });
    const { default: express } = await import("express");
    const { default: authRouter } = await import("../src/routes/auth.js");
    const app = express();
    app.use(express.json());
    app.use("/auth", authRouter);
    const server = app.listen(0, "127.0.0.1");
    try {
        await new Promise((resolve) => server.once("listening", resolve));
        const response = await fetch(
            `http://127.0.0.1:${server.address().port}/auth/login`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    login: "googleonly",
                    password: "timing-equalizer",
                }),
            },
        );
        assert.equal(response.status, 401);
        assert.equal((await response.json()).code, "INVALID_CREDENTIALS");
    } finally {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
        await pool.end();
    }
});
