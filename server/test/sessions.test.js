import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import {
    createSignedInUser,
    createUser,
    fakeGoogle,
    postGoogle,
    query,
    request,
    sessionCookie,
    setCookie,
    startApp,
    useTestApp,
} from "./helpers.js";

// Sessions: the session cookie set on sign-in, how requests are recognised
// as signed in (middleware/auth.js, GET /users/me), and logging out.

useTestApp();

const me = (cookie) => request("GET", "/api/users/me", { cookie });

test("a request with a valid session cookie is signed in as its user", async () => {
    const { user, cookie } = await createSignedInUser({ username: "Ana" });
    const result = await me(cookie);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.user, {
        id: user.id,
        username: "Ana",
        avatarUrl: null,
        hasPassword: false,
        googleEmail: user.googleEmail,
    });
});

test("a request without a session cookie is not signed in", async () => {
    const result = await me();
    assert.equal(result.status, 401);
    assert.equal(result.body.code, "NOT_AUTHENTICATED");
    assert.equal(setCookie(result, "session"), undefined);
});

test("an unknown session cookie is not signed in, and the browser is told to delete it", async () => {
    const result = await me("session=made-up-token");
    assert.equal(result.status, 401);
    assert.match(setCookie(result, "session"), /^session=;/);
});

test("an expired session is not signed in, and the browser is told to delete it", async () => {
    const { cookie } = await createSignedInUser();
    await query("UPDATE sessions SET expires_at = now() - interval '1 second'");
    const result = await me(cookie);
    assert.equal(result.status, 401);
    assert.match(setCookie(result, "session"), /^session=;/);
});

test("only a hash of the session token is stored", async () => {
    const { cookie } = await createSignedInUser();
    const token = cookie.slice("session=".length);
    const [{ token_hash }] = await query("SELECT token_hash FROM sessions");
    assert.notEqual(token_hash, token);
    assert.equal(
        token_hash,
        crypto.createHash("sha256").update(token).digest("hex"),
    );
});

test("the session cookie from signing in lasts 24 hours and can't be read by scripts", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const result = await postGoogle();
    const cookie = setCookie(result, "session");
    assert.match(cookie, /^session=[A-Za-z0-9_-]{43};/);
    assert.match(cookie, /; Path=\/api;/);
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /; SameSite=Lax/);
    // Plain HTTP (localhost): Secure would make the browser drop it.
    assert.doesNotMatch(cookie, /; Secure/);

    const expires = Date.parse(cookie.match(/; Expires=([^;]+)/)[1]);
    const hoursLeft = (expires - Date.now()) / 3_600_000;
    assert.ok(hoursLeft > 23.9 && hoursLeft <= 24, `${hoursLeft} hours`);
});

test("behind a trusted proxy that received HTTPS, the session cookie is Secure", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const app = await startApp({ trustProxyHops: 1 });
    try {
        const result = await postGoogle({
            app,
            headers: { "X-Forwarded-Proto": "https" },
        });
        assert.equal(result.status, 200);
        assert.match(setCookie(result, "session"), /; Secure/);
    } finally {
        await app.close();
    }
});

test("without a trusted proxy, a client can't fake HTTPS with a header", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const result = await postGoogle({
        headers: { "X-Forwarded-Proto": "https" },
    });
    assert.equal(result.status, 200);
    assert.doesNotMatch(setCookie(result, "session"), /; Secure/);
});

test("signing in deletes expired sessions", async () => {
    const other = await createUser();
    await sessionCookie(other.id);
    await query("UPDATE sessions SET expires_at = now() - interval '1 second'");
    fakeGoogle("new-sub", "new@example.com");
    await postGoogle();
    const sessions = await query(
        "SELECT expires_at > now() AS valid FROM sessions",
    );
    assert.deepEqual(sessions, [{ valid: true }]);
});

test("logging out ends the session, and the cookie stops working", async () => {
    const { cookie } = await createSignedInUser();
    const result = await request("POST", "/api/auth/logout", { cookie });
    assert.equal(result.status, 204);
    assert.match(setCookie(result, "session"), /^session=;/);
    assert.deepEqual(await query("SELECT * FROM sessions"), []);
    assert.equal((await me(cookie)).status, 401);
});

test("logging out on one device keeps the user signed in on others", async () => {
    const { user, cookie: laptop } = await createSignedInUser();
    const phone = await sessionCookie(user.id);
    await request("POST", "/api/auth/logout", { cookie: laptop });
    assert.equal((await me(laptop)).status, 401);
    assert.equal((await me(phone)).status, 200);
});

test("logging out without being signed in does nothing", async () => {
    const result = await request("POST", "/api/auth/logout");
    assert.equal(result.status, 204);
});
