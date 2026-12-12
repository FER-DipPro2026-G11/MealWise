import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import {
    newGoogleNonce,
    validGoogleNonce,
    sameNonce,
    verifyGoogleCredential,
} from "../src/utils/google.js";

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

// --- Routes: POST /auth/google, PATCH /users/me ------------------------

const ORIGIN = "http://localhost:5173";
const NONCE = newGoogleNonce();
process.env.GOOGLE_CLIENT_ID = "our-client";
process.env.APP_ORIGIN = ORIGIN;
process.env.DATABASE_URL ||= "postgresql://test:test@localhost/test";

let server;
let pool;
// The logged-in user for the next request (normally set from the session
// cookie by loadUser).
let currentUser = null;

before(async () => {
    ({ default: pool } = await import("../src/db/pool.js"));
    const { default: express } = await import("express");
    const { default: cookieParser } = await import("cookie-parser");
    const { default: authRouter } = await import("../src/routes/auth.js");
    const { default: usersRouter } = await import("../src/routes/users.js");
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use((req, res, next) => {
        req.user = currentUser;
        next();
    });
    app.use("/auth", authRouter);
    app.use("/users", usersRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
});

afterEach(() => {
    currentUser = null;
});

after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
});

// Google vouches for this account.
function fakeGoogle(sub, email) {
    mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({
        getPayload: () => ({ sub, email, email_verified: true, nonce: NONCE }),
    }));
}

// Just enough of the users and sessions tables for these routes.
function fakeDatabase(users = []) {
    const db = { users, sessions: 0 };
    const publicRow = ({ id, username, email }) => ({
        id,
        username,
        email,
        hasAvatar: false,
    });
    const usernameTaken = (username, exceptId) =>
        db.users.some(
            (u) =>
                u.id !== exceptId &&
                u.username.toLowerCase() === username.toLowerCase(),
        );
    const duplicate = () =>
        Object.assign(new Error("duplicate"), {
            code: "23505",
            constraint: "users_username_lower_idx",
        });
    mock.method(pool, "query", async (sql, params) => {
        if (/^UPDATE users SET email/.test(sql)) {
            const [sub, email] = params;
            const user = db.users.find((u) => u.sub === sub);
            if (user) user.email = email;
            return { rows: user ? [publicRow(user)] : [] };
        }
        if (/^UPDATE users SET username/.test(sql)) {
            const [id, username] = params;
            if (usernameTaken(username, id)) throw duplicate();
            const user = db.users.find((u) => u.id === id);
            user.username = username;
            return { rows: [publicRow(user)] };
        }
        if (/^INSERT INTO users/.test(sql)) {
            const [sub, username, email] = params;
            if (db.users.some((u) => u.sub === sub)) return { rows: [] };
            if (usernameTaken(username)) throw duplicate();
            const user = { id: db.users.length + 1, sub, username, email };
            db.users.push(user);
            return { rows: [publicRow(user)] };
        }
        if (/^INSERT INTO sessions/.test(sql)) db.sessions += 1;
        return { rows: [] };
    });
    return db;
}

async function request(method, path, body, headers = {}) {
    const response = await fetch(
        `http://127.0.0.1:${server.address().port}${path}`,
        {
            method,
            headers: { "Content-Type": "application/json", ...headers },
            body: JSON.stringify(body),
        },
    );
    return {
        status: response.status,
        body: await response.json(),
        // A non-empty session cookie (logging out sets an empty one).
        hasSession: response.headers
            .getSetCookie()
            .some((cookie) => /^session=[^;]/.test(cookie)),
    };
}

function postGoogle({ origin = ORIGIN } = {}) {
    return request(
        "POST",
        "/auth/google",
        { credential: "token", nonce: NONCE },
        { Origin: origin, Cookie: `google_auth_nonce=${NONCE}` },
    );
}

const patchUsername = (username) => request("PATCH", "/users/me", { username });

test("a new Google account gets a user with a random username and is signed in", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const db = fakeDatabase();
    const result = await postGoogle();
    assert.equal(result.status, 200);
    assert.match(result.body.user.username, /^user\d{9}$/);
    assert.equal(result.body.user.email, "new@example.com");
    assert.equal(result.hasSession, true);
    assert.equal(db.users.length, 1);
    assert.equal(db.sessions, 1);
});

test("a taken random username is replaced by another one", async () => {
    fakeGoogle("new-sub", "new@example.com");
    const db = fakeDatabase([
        { id: 1, sub: "other", username: "user000000001", email: "o@x.com" },
    ]);
    let next = 1;
    mock.method(crypto, "randomInt", () => next++);
    const result = await postGoogle();
    assert.equal(result.status, 200);
    assert.equal(result.body.user.username, "user000000002");
    assert.equal(db.users.length, 2);
});

test("a returning Google account signs in and gets its email updated", async () => {
    fakeGoogle("known-sub", "changed@example.com");
    const db = fakeDatabase([
        { id: 7, sub: "known-sub", username: "Ivo", email: "old@example.com" },
    ]);
    const result = await postGoogle();
    assert.equal(result.status, 200);
    assert.equal(result.body.user.id, 7);
    assert.equal(result.body.user.username, "Ivo");
    assert.equal(result.body.user.email, "changed@example.com");
    assert.equal(result.hasSession, true);
    assert.equal(db.users.length, 1);
});

test("a sign-in from another origin is refused before Google is asked", async () => {
    fakeDatabase();
    const verifier = mock.method(OAuth2Client.prototype, "verifyIdToken");
    const result = await postGoogle({ origin: "https://evil.example" });
    assert.equal(result.status, 403);
    assert.equal(result.body.code, "GOOGLE_RESTART");
    assert.equal(verifier.mock.callCount(), 0);
});

test("a logged-in user can change their username", async () => {
    const db = fakeDatabase([
        { id: 1, sub: "a", username: "user123456789", email: "a@x.com" },
    ]);
    currentUser = { id: 1, username: "user123456789", hasAvatar: false };
    const result = await patchUsername("  Ana_č  ");
    assert.equal(result.status, 200);
    assert.equal(result.body.user.username, "Ana_č");
    assert.equal(db.users[0].username, "Ana_č");
});

test("changing only the case of one's own username works", async () => {
    fakeDatabase([{ id: 1, sub: "a", username: "ana", email: "a@x.com" }]);
    currentUser = { id: 1, username: "ana", hasAvatar: false };
    const result = await patchUsername("Ana");
    assert.equal(result.status, 200);
    assert.equal(result.body.user.username, "Ana");
});

test("invalid and taken usernames are rejected", async () => {
    const db = fakeDatabase([
        { id: 1, sub: "a", username: "user123456789", email: "a@x.com" },
        { id: 2, sub: "b", username: "Ivo", email: "b@x.com" },
    ]);
    currentUser = { id: 1, username: "user123456789", hasAvatar: false };

    for (const username of ["ab", "a@b", "x".repeat(31), ""]) {
        const invalid = await patchUsername(username);
        assert.equal(invalid.status, 400, username);
        assert.equal(invalid.body.code, "INVALID_USERNAME");
        assert.deepEqual(invalid.body.params, { min: 3, max: 30 });
    }

    const taken = await patchUsername("ivo");
    assert.equal(taken.status, 409);
    assert.equal(taken.body.code, "USERNAME_TAKEN");
    assert.equal(db.users[0].username, "user123456789");
});

test("changing the username requires being logged in", async () => {
    fakeDatabase();
    const result = await patchUsername("Ana");
    assert.equal(result.status, 401);
    assert.equal(result.body.code, "NOT_AUTHENTICATED");
});
