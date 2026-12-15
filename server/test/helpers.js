// Shared setup for tests that need the database or the app. Not a test
// file itself (only *.test.js files are run).
//
// The database is a real Postgres (PGlite, compiled to WebAssembly) running
// in memory inside the test process, so tests run the real SQL against the
// real schema.sql and never touch the database in .env. Google is faked
// (fakeGoogle). Every test file runs in its own process, so each gets its
// own database.

import { once } from "node:events";
import { after, afterEach, before, beforeEach, mock } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { OAuth2Client } from "google-auth-library";
import { newGoogleNonce } from "../src/utils/google.js";

export const ORIGIN = "http://localhost:5173";
export const NONCE = newGoogleNonce();

process.env.GOOGLE_CLIENT_ID = "our-client";
process.env.APP_ORIGIN = ORIGIN;

// citext is loaded only so the dump test can include an extension.
const pglite = await PGlite.create({ extensions: { citext, pg_trgm } });
// The app talks to Postgres over a socket (through pg's pool), so PGlite
// is served on a free port. Several connections, because pg replaces a
// connection after a query error and the pool may hold a few at once.
const dbServer = new PGLiteSocketServer({
    db: pglite,
    port: 0,
    maxConnections: 10,
});
await dbServer.start();
process.env.DATABASE_URL = `postgresql://postgres@${dbServer.getServerConn()}/postgres`;

// Only now, as pool.js reads DATABASE_URL when it's first imported. Test
// files get these through the exports below for the same reason.
const { default: pool } = await import("../src/db/pool.js");
const { resetDatabase } = await import("../src/db/setup.js");
const { createApp } = await import("../src/app.js");
const { USER_COLUMNS } = await import("../src/repositories/userRepository.js");
const { hashPassword } = await import("../src/utils/password.js");
const sessionRepository =
    await import("../src/repositories/sessionRepository.js");

// The app's connection pool, connected to the test database.
export { pool };

// Rows of a query on the test database.
export async function query(text, params) {
    return (await pool.query(text, params)).rows;
}

// Call once at the top of a test file that only needs the database: it's
// recreated from schema.sql before each test.
export function useTestDatabase() {
    beforeEach(() => resetDatabase());
    afterEach(() => mock.restoreAll());
    after(async () => {
        await pool.end();
        await dbServer.stop();
        await pglite.close();
    });
}

let defaultApp;

// Call once at the top of a test file that sends requests: the database as
// in useTestDatabase, plus the real app, started once for the whole file.
export function useTestApp() {
    useTestDatabase();
    before(async () => {
        defaultApp = await startApp();
    });
    after(() => defaultApp.close());
}

// Starts the app (createApp(options)) on a free port. Returns { request,
// close }; request works like the exported one below.
export async function startApp(options) {
    const server = createApp(options).listen(0, "127.0.0.1");
    await once(server, "listening");
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    return {
        request: (method, path, init) =>
            send(`${baseUrl}${path}`, method, init),
        async close() {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
        },
    };
}

// Sends a request to the app of useTestApp. init: { json } for a JSON body
// or { body } for anything else, plus { headers, cookie }. Returns
// { status, headers, body, setCookies }: body is parsed JSON, a Buffer for
// other content, or null if there is none.
export function request(method, path, init) {
    return defaultApp.request(method, path, init);
}

async function send(url, method, { json, body, headers = {}, cookie } = {}) {
    const init = { method, headers: { ...headers } };
    if (json !== undefined) {
        init.body = JSON.stringify(json);
        init.headers["Content-Type"] ??= "application/json";
    } else if (body !== undefined) {
        init.body = body;
    }
    if (cookie) init.headers.Cookie = cookie;

    const response = await fetch(url, init);
    const bytes = Buffer.from(await response.arrayBuffer());
    const type = response.headers.get("content-type") ?? "";
    let parsed = null;
    if (bytes.length > 0) {
        parsed = type.includes("json") ? JSON.parse(bytes) : bytes;
    }
    return {
        status: response.status,
        headers: response.headers,
        body: parsed,
        setCookies: response.headers.getSetCookie(),
    };
}

// The Set-Cookie header the response sent for this cookie name, or
// undefined. A cleared cookie has an empty value: "session=; ...".
export function setCookie(response, name) {
    return response.setCookies.find((c) => c.startsWith(`${name}=`));
}

let userCount = 0;

// Adds a user straight to the database. Fields: username, sub and
// googleEmail (of the linked Google account; sub: null for none) and
// password (none if left out). Any of the first three left out gets a
// unique value. Returns the user as req.user has it ({ id, username,
// googleEmail, hasPassword, hasAvatar }).
export async function createUser({ password, ...fields } = {}) {
    userCount += 1;
    const { username, sub, googleEmail } = {
        username: `test_user_${userCount}`,
        sub: `sub-${userCount}`,
        googleEmail:
            fields.sub === null ? null : `user${userCount}@example.com`,
        ...fields,
    };
    const passwordHash =
        password === undefined ? null : await hashPassword(password);
    const [user] = await query(
        `INSERT INTO users (username, google_sub, google_email, password_hash)
         VALUES ($1, $2, $3, $4) RETURNING ${USER_COLUMNS}`,
        [username, sub, googleEmail, passwordHash],
    );
    return user;
}

// A new user (see createUser) with a session: { user, cookie }, where
// cookie is the Cookie header that signs requests in as them.
export async function createSignedInUser(fields) {
    const user = await createUser(fields);
    return { user, cookie: await sessionCookie(user.id) };
}

// Creates a session for the user and returns its Cookie header.
export async function sessionCookie(userId) {
    const { token } = await sessionRepository.createSession(userId);
    return `session=${token}`;
}

// Google vouches for this account: any credential it's asked about is a
// valid ID token for it (with the nonce of postGoogle). Returns the mock,
// to check whether Google was asked.
export function fakeGoogle(sub, email) {
    return mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({
        getPayload: () => ({
            sub,
            email,
            email_verified: true,
            nonce: NONCE,
        }),
    }));
}

// A Google sign-in as the browser sends it: the credential from Google's
// button and the nonce from GET /auth/google/config, in the body and in
// its cookie. Each part can be replaced; origin or nonceCookie null leaves
// out that header or cookie. app: one from startApp instead of the
// default. path: /api/auth/google/link to link Google instead.
export function postGoogle({
    app = defaultApp,
    path = "/api/auth/google",
    origin = ORIGIN,
    nonceCookie = NONCE,
    cookie,
    json = {},
    headers = {},
} = {}) {
    const cookies = [];
    if (nonceCookie !== null) cookies.push(`google_auth_nonce=${nonceCookie}`);
    if (cookie) cookies.push(cookie);
    return app.request("POST", path, {
        json: { credential: "token", nonce: NONCE, ...json },
        headers: { ...(origin !== null && { Origin: origin }), ...headers },
        cookie: cookies.join("; "),
    });
}

// A request as the app's page sends it: JSON, from the app's origin
// (origin null leaves out the header). For signing in and up with a
// password, which only accept that.
export function requestFromApp(
    method,
    path,
    { app = defaultApp, origin = ORIGIN, headers = {}, ...init } = {},
) {
    return app.request(method, path, {
        ...init,
        headers: { ...(origin !== null && { Origin: origin }), ...headers },
    });
}
