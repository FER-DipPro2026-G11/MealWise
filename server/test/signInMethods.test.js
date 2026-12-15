import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyPassword } from "../src/utils/password.js";
import {
    createSignedInUser,
    createUser,
    fakeGoogle,
    postGoogle,
    query,
    request,
    sessionCookie,
    setCookie,
    useTestApp,
} from "./helpers.js";

// A signed-in user's ways to sign in: linking and unlinking Google
// (/auth/google/link), setting, changing and removing the password
// (/auth/password), and deleting the account (DELETE /users/me).

useTestApp();

const linkGoogle = (cookie, options) =>
    postGoogle({ path: "/api/auth/google/link", cookie, ...options });
const unlinkGoogle = (cookie, json = {}) =>
    request("DELETE", "/api/auth/google/link", { cookie, json });
const setPassword = (cookie, json) =>
    request("PUT", "/api/auth/password", { cookie, json });
const removePassword = (cookie, json = {}) =>
    request("DELETE", "/api/auth/password", { cookie, json });
const deleteAccount = (cookie, json = {}) =>
    request("DELETE", "/api/users/me", { cookie, json });
const me = (cookie) => request("GET", "/api/users/me", { cookie });

const storedUser = async (id) =>
    (
        await query(
            "SELECT google_sub, google_email, password_hash FROM users WHERE id = $1",
            [id],
        )
    )[0];

// --- Linking Google ----------------------------------------------------------

test("a password user can link a Google account, then sign in with it", async () => {
    const { user, cookie } = await createSignedInUser({
        sub: null,
        password: "12345678",
    });
    fakeGoogle("google-sub", "ana@example.com");
    const result = await linkGoogle(cookie);
    assert.equal(result.status, 200);
    assert.equal(result.body.user.googleEmail, "ana@example.com");
    assert.equal(result.body.user.hasPassword, true);
    assert.match(
        setCookie(result, "google_auth_nonce"),
        /^google_auth_nonce=;/,
    );
    assert.equal((await storedUser(user.id)).google_sub, "google-sub");

    const signIn = await postGoogle();
    assert.equal(signIn.status, 200);
    assert.equal(signIn.body.user.id, user.id);
});

test("a Google account that has its own user can't be linked", async () => {
    await createUser({ sub: "taken-sub" });
    const { user, cookie } = await createSignedInUser({
        sub: null,
        password: "12345678",
    });
    fakeGoogle("taken-sub", "taken@example.com");
    const result = await linkGoogle(cookie);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "GOOGLE_ACCOUNT_IN_USE");
    assert.equal((await storedUser(user.id)).google_sub, null);
});

test("a user with a Google account linked can't link another", async () => {
    const { user, cookie } = await createSignedInUser({ sub: "first-sub" });
    fakeGoogle("second-sub", "second@example.com");
    const result = await linkGoogle(cookie);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "GOOGLE_ALREADY_LINKED");
    assert.equal((await storedUser(user.id)).google_sub, "first-sub");
});

test("linking Google needs a signed-in user and a valid Google sign-in", async () => {
    const verifier = fakeGoogle("google-sub", "ana@example.com");
    const signedOut = await linkGoogle(undefined);
    assert.equal(signedOut.status, 401);
    assert.equal(signedOut.body.code, "NOT_AUTHENTICATED");

    const { cookie } = await createSignedInUser({
        sub: null,
        password: "12345678",
    });
    const otherOrigin = await linkGoogle(cookie, {
        origin: "https://evil.example",
    });
    assert.equal(otherOrigin.status, 403);
    assert.equal(otherOrigin.body.code, "GOOGLE_RESTART");
    assert.equal(verifier.mock.callCount(), 0);
});

// --- Unlinking Google ----------------------------------------------------------

test("a user with a password can unlink Google, giving the password", async () => {
    const { user, cookie } = await createSignedInUser({ password: "12345678" });
    const wrong = await unlinkGoogle(cookie, { currentPassword: "87654321" });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.body.code, "WRONG_PASSWORD");
    assert.ok((await storedUser(user.id)).google_sub);

    const result = await unlinkGoogle(cookie, { currentPassword: "12345678" });
    assert.equal(result.status, 200);
    assert.equal(result.body.user.googleEmail, null);
    assert.deepEqual(
        { ...(await storedUser(user.id)), password_hash: undefined },
        { google_sub: null, google_email: null, password_hash: undefined },
    );
});

test("a user without a password can't unlink Google, their only way to sign in", async () => {
    const { user, cookie } = await createSignedInUser();
    const result = await unlinkGoogle(cookie);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "LAST_SIGN_IN_METHOD");
    assert.ok((await storedUser(user.id)).google_sub);
});

test("the database itself refuses a user without any way to sign in", async () => {
    const user = await createUser();
    await assert.rejects(
        query(
            "UPDATE users SET google_sub = NULL, google_email = NULL WHERE id = $1",
            [user.id],
        ),
        { code: "23514" },
    );
});

// --- Setting and changing the password -----------------------------------------

test("a Google user can set a password without giving one, then sign in with it", async () => {
    const { user, cookie } = await createSignedInUser({ username: "Ana" });
    const result = await setPassword(cookie, { newPassword: "new password" });
    assert.equal(result.status, 200);
    assert.equal(result.body.user.hasPassword, true);
    assert.ok(
        await verifyPassword(
            "new password",
            (await storedUser(user.id)).password_hash,
        ),
    );
});

test("changing the password needs the current one, and signs out other sessions", async () => {
    const { user, cookie } = await createSignedInUser({
        password: "old password",
    });
    const phone = await sessionCookie(user.id);

    for (const currentPassword of [undefined, "wrong password"]) {
        const result = await setPassword(cookie, {
            currentPassword,
            newPassword: "new password",
        });
        assert.equal(result.status, 403);
        assert.equal(result.body.code, "WRONG_PASSWORD");
    }
    assert.equal((await me(phone)).status, 200);

    const result = await setPassword(cookie, {
        currentPassword: "old password",
        newPassword: "new password",
    });
    assert.equal(result.status, 200);
    const { password_hash } = await storedUser(user.id);
    assert.ok(await verifyPassword("new password", password_hash));
    assert.equal((await me(cookie)).status, 200);
    assert.equal((await me(phone)).status, 401);
});

test("an invalid new password is rejected", async () => {
    const { user, cookie } = await createSignedInUser();
    const result = await setPassword(cookie, { newPassword: "short" });
    assert.equal(result.status, 400);
    assert.equal(result.body.code, "INVALID_PASSWORD");
    assert.equal((await storedUser(user.id)).password_hash, null);
});

test("after 10 wrong passwords, a signed-in user can't try more for 15 minutes", async () => {
    const { cookie } = await createSignedInUser({ password: "right password" });
    for (let i = 0; i < 10; i += 1) {
        const result = await removePassword(cookie, {
            currentPassword: `guess ${i}`,
        });
        assert.equal(result.status, 403);
    }
    const blocked = await removePassword(cookie, {
        currentPassword: "right password",
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.code, "TOO_MANY_PASSWORD_ATTEMPTS");
});

// --- Removing the password -----------------------------------------------------

test("a user with Google linked can remove their password, giving it", async () => {
    const { user, cookie } = await createSignedInUser({ password: "12345678" });
    const wrong = await removePassword(cookie, { currentPassword: "nope" });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.body.code, "WRONG_PASSWORD");

    const result = await removePassword(cookie, {
        currentPassword: "12345678",
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.user.hasPassword, false);
    assert.equal((await storedUser(user.id)).password_hash, null);
});

test("a user without Google can't remove their password, their only way to sign in", async () => {
    const { user, cookie } = await createSignedInUser({
        sub: null,
        password: "12345678",
    });
    const result = await removePassword(cookie, {
        currentPassword: "12345678",
    });
    assert.equal(result.status, 409);
    assert.equal(result.body.code, "LAST_SIGN_IN_METHOD");
    assert.ok((await storedUser(user.id)).password_hash);
});

// --- Deleting the account ------------------------------------------------------

test("deleting the account needs the password, and removes the user and all their sessions", async () => {
    const other = await createUser();
    const { user, cookie } = await createSignedInUser({ password: "12345678" });
    const phone = await sessionCookie(user.id);

    const wrong = await deleteAccount(cookie, { currentPassword: "nope" });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.body.code, "WRONG_PASSWORD");

    const result = await deleteAccount(cookie, { currentPassword: "12345678" });
    assert.equal(result.status, 204);
    assert.match(setCookie(result, "session"), /^session=;/);
    assert.deepEqual(await query("SELECT id FROM users"), [{ id: other.id }]);
    assert.equal((await me(phone)).status, 401);
});

test("a Google user without a password can delete their account, and sign up again with Google", async () => {
    const { cookie } = await createSignedInUser({ sub: "google-sub" });
    const result = await deleteAccount(cookie);
    assert.equal(result.status, 204);
    assert.deepEqual(await query("SELECT id FROM users"), []);

    fakeGoogle("google-sub", "ana@example.com");
    const again = await postGoogle();
    assert.equal(again.status, 200);
    assert.equal(again.body.user.hasPassword, false);
});

test("changing sign-in methods and deleting the account need a signed-in user", async () => {
    for (const result of [
        await unlinkGoogle(undefined),
        await setPassword(undefined, { newPassword: "12345678" }),
        await removePassword(undefined),
        await deleteAccount(undefined),
    ]) {
        assert.equal(result.status, 401);
        assert.equal(result.body.code, "NOT_AUTHENTICATED");
    }
});
