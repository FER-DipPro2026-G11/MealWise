import assert from "node:assert/strict";
import { test } from "node:test";
import { postGoogle, request, startApp, useTestApp } from "./helpers.js";

// middleware/rateLimit.js. In its own file (so its own process), because
// the limit's counter lives for the whole process: each test below uses
// addresses no other test uses.

useTestApp();

// One sign-in attempt; it fails (no nonce cookie), but every attempt counts.
const attempt = (options) => postGoogle({ nonceCookie: null, ...options });

test("after 100 sign-in attempts from one IP, more are refused for 15 minutes", async () => {
    for (let i = 0; i < 100; i += 1) {
        assert.equal((await attempt()).status, 403);
    }
    const blocked = await attempt();
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.code, "TOO_MANY_SIGN_IN_ATTEMPTS");
    assert.deepEqual(blocked.body.params, { minutes: 15 });

    // Without a trusted proxy, claiming another address doesn't help.
    const spoofed = await attempt({
        headers: { "X-Forwarded-For": "198.51.100.1" },
    });
    assert.equal(spoofed.status, 429);

    // Only signing in is limited.
    const config = await request("GET", "/api/auth/google/config");
    assert.equal(config.status, 200);
});

// Like on Render (TRUST_PROXY_HOPS=1): the proxy adds the address it got
// the request from to the end of X-Forwarded-For, and that one is used.
async function withProxiedApp(fn) {
    const app = await startApp({ trustProxyHops: 1 });
    try {
        await fn((forwardedFor) =>
            attempt({ app, headers: { "X-Forwarded-For": forwardedFor } }),
        );
    } finally {
        await app.close();
    }
}

test("behind a trusted proxy, each client has its own limit and can't dodge it", async () => {
    await withProxiedApp(async (attemptFrom) => {
        // The client puts made-up addresses first; the proxy's is last.
        for (let i = 0; i < 100; i += 1) {
            const result = await attemptFrom(`10.0.0.${i}, 203.0.113.7`);
            assert.equal(result.status, 403);
        }
        assert.equal((await attemptFrom("203.0.113.7")).status, 429);
        assert.equal((await attemptFrom("10.9.9.9, 203.0.113.7")).status, 429);
        // Other clients aren't affected.
        assert.equal((await attemptFrom("203.0.113.8")).status, 403);
    });
});

test("IPv6 clients are limited per /56 block, as one user usually has a whole block", async () => {
    await withProxiedApp(async (attemptFrom) => {
        // 2001:db8:0:100::/56 holds 2001:db8:0:100:: to 2001:db8:0:1ff:ffff:...
        for (let i = 0; i < 100; i += 1) {
            const address = `2001:db8:0:1${i.toString(16).padStart(2, "0")}::${i + 1}`;
            assert.equal((await attemptFrom(address)).status, 403);
        }
        assert.equal((await attemptFrom("2001:db8:0:1ff::abcd")).status, 429);
        // The next block is someone else.
        assert.equal((await attemptFrom("2001:db8:0:200::1")).status, 403);
    });
});
