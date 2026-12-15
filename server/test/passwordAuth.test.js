import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyPassword } from "../src/utils/password.js";
import {
    createSignedInUser,
    createUser,
    query,
    request,
    requestFromApp,
    setCookie,
    useTestApp,
} from "./helpers.js";

// Signing up (POST /auth/register) and in (POST /auth/login) with a
// username and password.

useTestApp();

const register = (json, options) =>
    requestFromApp("POST", "/api/auth/register", { json, ...options });
const login = (json, options) =>
    requestFromApp("POST", "/api/auth/login", { json, ...options });

const sessionFrom = (result) => setCookie(result, "session")?.split(";")[0];
const me = (cookie) => request("GET", "/api/users/me", { cookie });

// --- Registering -----------------------------------------------------------

test("registering creates a user without Google, with a hashed password, and signs them in", async () => {
    const result = await register({
        username: "  Ana_č ",
        password: "correct horse",
    });
    assert.equal(result.status, 201);
    assert.deepEqual(result.body.user, {
        id: result.body.user.id,
        username: "Ana_č",
        avatarUrl: null,
        hasPassword: true,
        googleEmail: null,
    });

    const [row] = await query(
        "SELECT username, password_hash, google_sub, google_email FROM users",
    );
    assert.equal(row.username, "Ana_č");
    assert.equal(row.google_sub, null);
    assert.equal(row.google_email, null);
    assert.match(row.password_hash, /^\$argon2id\$/);
    assert.ok(await verifyPassword("correct horse", row.password_hash));

    const signedIn = await me(sessionFrom(result));
    assert.equal(signedIn.body.user.id, result.body.user.id);
});

test("a username taken in any case can't be registered", async () => {
    await createUser({ username: "Ivo" });
    const result = await register({ username: "iVO", password: "12345678" });
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "USERNAME_TAKEN");
    assert.equal(setCookie(result, "session"), undefined);
});

test("invalid usernames and passwords are rejected", async () => {
    for (const [json, code, params] of [
        [{ username: "ab", password: "12345678" }, "INVALID_USERNAME"],
        [{ username: "a b c", password: "12345678" }, "INVALID_USERNAME"],
        [{ password: "12345678" }, "INVALID_USERNAME"],
        [
            { username: "ana", password: "1234567" },
            "INVALID_PASSWORD",
            { min: 8, max: 128 },
        ],
        [
            { username: "ana", password: "x".repeat(129) },
            "INVALID_PASSWORD",
            { min: 8, max: 128 },
        ],
        [{ username: "ana", password: 12345678 }, "INVALID_PASSWORD"],
    ]) {
        const result = await register(json);
        assert.equal(result.status, 400, JSON.stringify(json));
        assert.equal(result.body.code, code);
        if (params) assert.deepEqual(result.body.params, params);
    }
    assert.deepEqual(await query("SELECT * FROM users"), []);
});

test("registering while signed in is refused", async () => {
    const { cookie } = await createSignedInUser();
    const result = await register(
        { username: "ana", password: "12345678" },
        { cookie },
    );
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "ALREADY_SIGNED_IN");
});

for (const [description, options] of [
    ["from another origin", { origin: "https://evil.example" }],
    ["without an Origin header", { origin: null }],
]) {
    test(`registering and signing in ${description} are refused`, async () => {
        await createUser({ username: "ana", password: "12345678" });
        const json = { username: "ana", password: "12345678" };
        for (const result of [
            await register({ ...json, username: "ivo" }, options),
            await login(json, options),
        ]) {
            assert.equal(result.status, 403);
            assert.equal(result.body.code, "INVALID_ORIGIN");
            assert.equal(setCookie(result, "session"), undefined);
        }
    });
}

test("registering and signing in only take JSON", async () => {
    const body = "username=ana&password=12345678";
    const headers = { "Content-Type": "application/x-www-form-urlencoded" };
    for (const path of ["/api/auth/register", "/api/auth/login"]) {
        const result = await requestFromApp("POST", path, { body, headers });
        assert.equal(result.status, 403);
        assert.equal(result.body.code, "INVALID_ORIGIN");
    }
});

// --- Signing in --------------------------------------------------------------

test("the right username (in any case) and password sign the user in", async () => {
    const user = await createUser({
        username: "Ana",
        sub: null,
        password: "correct horse",
    });
    const result = await login({
        username: " aNA ",
        password: "correct horse",
    });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.user, {
        id: user.id,
        username: "Ana",
        avatarUrl: null,
        hasPassword: true,
        googleEmail: null,
    });
    assert.equal((await me(sessionFrom(result))).body.user.id, user.id);
});

test("a Google user who set a password can sign in with it too", async () => {
    const user = await createUser({ username: "Ana", password: "12345678" });
    const result = await login({ username: "Ana", password: "12345678" });
    assert.equal(result.status, 200);
    assert.equal(result.body.user.googleEmail, user.googleEmail);
});

test("a wrong password, an unknown username and a user without a password all get the same answer", async () => {
    await createUser({ username: "Ana", password: "correct horse" });
    await createUser({ username: "Ivo" }); // Google only
    for (const json of [
        { username: "Ana", password: "wrong horse" },
        { username: "Ana", password: "correct horse " },
        { username: "Nobody", password: "correct horse" },
        { username: "Ivo", password: "correct horse" },
        { username: "Ana", password: "x".repeat(10000) },
        { username: "Ana" },
        {},
    ]) {
        const result = await login(json);
        assert.equal(result.status, 401, JSON.stringify(json));
        assert.equal(result.body.code, "WRONG_CREDENTIALS");
        assert.equal(setCookie(result, "session"), undefined);
    }
});

test("signing in while signed in is refused", async () => {
    await createUser({ username: "Ana", password: "12345678" });
    const { cookie } = await createSignedInUser();
    const result = await login(
        { username: "Ana", password: "12345678" },
        { cookie },
    );
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "ALREADY_SIGNED_IN");
});

test("after 10 wrong passwords for a username, signing in as them is refused for 15 minutes", async () => {
    await createUser({ username: "Target", password: "correct horse" });
    await createUser({ username: "Other", password: "correct horse" });
    for (let i = 0; i < 10; i += 1) {
        const result = await login({
            username: "target",
            password: `guess${i}xx`,
        });
        assert.equal(result.status, 401);
    }
    // Any case of the username is the same user.
    const blocked = await login({
        username: "TARGET",
        password: "correct horse",
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.code, "TOO_MANY_SIGN_IN_ATTEMPTS");
    assert.deepEqual(blocked.body.params, { minutes: 15 });

    // Other users aren't affected, and their successes don't count.
    for (let i = 0; i < 12; i += 1) {
        const result = await login({
            username: "Other",
            password: "correct horse",
        });
        assert.equal(result.status, 200);
    }
});
