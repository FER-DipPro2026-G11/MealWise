import assert from "node:assert/strict";
import { mock, test } from "node:test";
import {
    createSignedInUser,
    createUser,
    pool,
    query,
    request,
    useTestApp,
} from "./helpers.js";

// PATCH /users/me: changing the username.

useTestApp();

const patchUsername = (cookie, username) =>
    request("PATCH", "/api/users/me", { cookie, json: { username } });

const storedUsername = async (id) =>
    (await query("SELECT username FROM users WHERE id = $1", [id]))[0].username;

test("a signed-in user can change their username", async () => {
    const { user, cookie } = await createSignedInUser();
    const result = await patchUsername(cookie, "  Ana_č  ");
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.user, {
        id: user.id,
        username: "Ana_č",
        avatarUrl: null,
        hasPassword: false,
        googleEmail: user.googleEmail,
    });
    assert.equal(await storedUsername(user.id), "Ana_č");
});

test("the username is stored in one form however č is typed", async () => {
    const { user, cookie } = await createSignedInUser();
    // "c" followed by a separate combining caron, which looks like "č".
    await patchUsername(cookie, "Anč");
    assert.equal(await storedUsername(user.id), "Anč");
});

test("changing only the case of one's own username works", async () => {
    const { user, cookie } = await createSignedInUser({ username: "ana" });
    const result = await patchUsername(cookie, "Ana");
    assert.equal(result.status, 200);
    assert.equal(await storedUsername(user.id), "Ana");
});

test("invalid usernames are rejected", async () => {
    const { user, cookie } = await createSignedInUser();
    for (const username of [
        "ab",
        "x".repeat(31),
        "a@b",
        "has space",
        "Ана", // Cyrillic letters that look Latin
        "",
        123,
    ]) {
        const result = await patchUsername(cookie, username);
        assert.equal(result.status, 400, username);
        assert.equal(result.body.code, "INVALID_USERNAME");
        assert.deepEqual(result.body.params, { min: 3, max: 30 });
    }
    assert.equal(await storedUsername(user.id), user.username);
});

test("another user's username is taken, whatever its case", async () => {
    await createUser({ username: "Ivo" });
    const { user, cookie } = await createSignedInUser();
    const result = await patchUsername(cookie, "iVO");
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "USERNAME_TAKEN");
    assert.equal(await storedUsername(user.id), user.username);
});

test("changing the username requires being signed in", async () => {
    const result = await patchUsername(undefined, "Ana");
    assert.equal(result.status, 401);
    assert.equal(result.body.code, "NOT_AUTHENTICATED");
});

test('a database failure while renaming is a server error, not "taken"', async () => {
    const { user, cookie } = await createSignedInUser();
    mock.method(console, "error", () => {});
    const realQuery = pool.query;
    mock.method(pool, "query", function (text, params) {
        if (/^UPDATE users SET username/.test(text)) {
            const err = new Error("deadlock detected");
            err.code = "40P01";
            return Promise.reject(err);
        }
        return realQuery.call(this, text, params);
    });
    const result = await patchUsername(cookie, "Ana");
    assert.equal(result.status, 500);
    assert.equal(result.body.code, "SERVER_ERROR");
    mock.restoreAll();
    assert.equal(await storedUsername(user.id), user.username);
});
