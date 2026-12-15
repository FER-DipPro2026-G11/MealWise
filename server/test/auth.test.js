import assert from "node:assert/strict";
import crypto from "node:crypto";
import { mock, test } from "node:test";
import { OAuth2Client } from "google-auth-library";
import { validGoogleNonce } from "../src/utils/google.js";
import {
    createSignedInUser,
    createUser,
    fakeGoogle,
    postGoogle,
    query,
    request,
    setCookie,
    useTestApp,
} from "./helpers.js";

// Google sign-in: GET /auth/google/config and POST /auth/google (which
// signs in, and signs up the first time).

useTestApp();

// --- Config -------------------------------------------------------------

test("config gives the client ID and a fresh nonce, also set as a strict cookie", async () => {
    const result = await request("GET", "/api/auth/google/config");
    assert.equal(result.status, 200);
    assert.equal(result.body.clientId, "our-client");
    assert.ok(validGoogleNonce(result.body.nonce));
    assert.equal(result.headers.get("cache-control"), "no-store");

    const cookie = setCookie(result, "google_auth_nonce");
    assert.ok(cookie.startsWith(`google_auth_nonce=${result.body.nonce};`));
    assert.match(cookie, /; Max-Age=600;/);
    assert.match(cookie, /; Path=\/api\/auth\/google;/);
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /; SameSite=Strict/);

    const second = await request("GET", "/api/auth/google/config");
    assert.notEqual(second.body.nonce, result.body.nonce);
});

// --- Signing in and up ---------------------------------------------------

test("a new Google account gets a user with a random username and is signed in", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const result = await postGoogle();
    assert.equal(result.status, 200);
    assert.match(result.body.user.username, /^user\d{9}$/);
    assert.equal(result.body.user.googleEmail, "new@example.com");
    assert.equal(result.body.user.hasPassword, false);
    assert.equal(result.body.user.avatarUrl, null);

    const users = await query("SELECT google_sub, username FROM users");
    assert.deepEqual(users, [
        { google_sub: "new-sub", username: result.body.user.username },
    ]);
    // Signed in: the session cookie works.
    const me = await request("GET", "/api/users/me", {
        cookie: setCookie(result, "session").split(";")[0],
    });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, result.body.user.id);
});

test("a taken random username is replaced by another one", async () => {
    await createUser({ username: "user000000001" });
    fakeGoogle("new-sub", "new@example.com");
    let next = 1;
    mock.method(crypto, "randomInt", () => next++);
    const result = await postGoogle();
    assert.equal(result.status, 200);
    assert.equal(result.body.user.username, "user000000002");
});

test("a Google account linked to a password user signs in as that user", async () => {
    const existing = await createUser({
        sub: "linked-sub",
        password: "secret123",
    });
    fakeGoogle("linked-sub", "linked@example.com");
    const result = await postGoogle();
    assert.equal(result.status, 200);
    assert.equal(result.body.user.id, existing.id);
    assert.equal(result.body.user.hasPassword, true);
});

test("a returning Google account signs in as its user and gets its email updated", async () => {
    const existing = await createUser({
        sub: "known-sub",
        username: "Ivo",
        googleEmail: "old@example.com",
    });
    fakeGoogle("known-sub", "changed@example.com");
    const result = await postGoogle();
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.user, {
        id: existing.id,
        username: "Ivo",
        avatarUrl: null,
        hasPassword: false,
        googleEmail: "changed@example.com",
    });
    assert.ok(setCookie(result, "session"));
    const [row] = await query("SELECT google_email FROM users WHERE id = $1", [
        existing.id,
    ]);
    assert.equal(row.google_email, "changed@example.com");
});

test("two simultaneous first sign-ins of one Google account create one user", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const [first, second] = await Promise.all([postGoogle(), postGoogle()]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.body.user.id, second.body.user.id);
    const [{ count }] = await query("SELECT count(*)::int FROM users");
    assert.equal(count, 1);
});

test("a successful sign-in clears the nonce cookie, so it can't be used again", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const result = await postGoogle();
    assert.match(
        setCookie(result, "google_auth_nonce"),
        /^google_auth_nonce=;/,
    );
});

test("signing in while already signed in is refused", async () => {
    const { cookie } = await createSignedInUser();
    fakeGoogle("other-sub", "other@example.com");
    const result = await postGoogle({ cookie });
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "ALREADY_SIGNED_IN");
    const [{ count }] = await query("SELECT count(*)::int FROM users");
    assert.equal(count, 1);
});

// --- Requests refused before Google is asked -----------------------------

const expiredNonce = `${Date.now() - 11 * 60 * 1000}.${"a".repeat(43)}`;

for (const [description, options] of [
    ["from another origin", { origin: "https://evil.example" }],
    ["without an Origin header", { origin: null }],
    ["without the nonce cookie", { nonceCookie: null }],
    [
        "with a nonce that doesn't match the cookie",
        { json: { nonce: `${Date.now()}.${"b".repeat(43)}` } },
    ],
    [
        "with an expired nonce",
        { nonceCookie: expiredNonce, json: { nonce: expiredNonce } },
    ],
    ["that isn't JSON", { headers: { "Content-Type": "text/plain" } }],
]) {
    test(`a sign-in ${description} must be restarted`, async () => {
        const verifier = fakeGoogle("new-sub", "new@example.com");
        const result = await postGoogle(options);
        assert.equal(result.status, 403);
        assert.equal(result.body.code, "GOOGLE_RESTART");
        assert.equal(verifier.mock.callCount(), 0);
        assert.equal(setCookie(result, "session"), undefined);
    });
}

for (const [description, credential] of [
    ["missing", undefined],
    ["not a string", 123],
    ["too long", "x".repeat(16001)],
]) {
    test(`a credential that is ${description} is rejected`, async () => {
        const verifier = fakeGoogle("new-sub", "new@example.com");
        const result = await postGoogle({ json: { credential } });
        assert.equal(result.status, 401);
        assert.equal(result.body.code, "GOOGLE_INVALID_TOKEN");
        assert.equal(verifier.mock.callCount(), 0);
    });
}

test("a credential Google doesn't accept is rejected", async () => {
    mock.method(OAuth2Client.prototype, "verifyIdToken", async () => {
        throw new Error("Wrong signature");
    });
    const result = await postGoogle();
    assert.equal(result.status, 401);
    assert.equal(result.body.code, "GOOGLE_INVALID_TOKEN");
    assert.equal(setCookie(result, "session"), undefined);
    const [{ count }] = await query("SELECT count(*)::int FROM users");
    assert.equal(count, 0);
});
