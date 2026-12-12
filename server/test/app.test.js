import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { readPort, readTrustProxyHops } from "../src/config.js";
import { createSignedInUser, pool, request, useTestApp } from "./helpers.js";

// app.js (what every request goes through) and config.js (settings from
// environment variables).

useTestApp();

test("malformed JSON gets a JSON error, not an HTML page", async () => {
    const error = mock.method(console, "error", () => {});
    const result = await request("POST", "/api/auth/logout", {
        body: "{ not json",
        headers: { "Content-Type": "application/json" },
    });
    assert.equal(result.status, 400);
    assert.equal(result.body.code, "INVALID_REQUEST");
    assert.equal(error.mock.callCount(), 1); // logged for the developer
});

test("an unknown API route gets a JSON 404", async () => {
    for (const [method, path] of [
        ["GET", "/api/nothing-here"],
        ["POST", "/api/users/me"],
    ]) {
        const result = await request(method, path);
        assert.equal(result.status, 404, `${method} ${path}`);
        assert.equal(result.body.code, "NOT_FOUND");
    }
});

test("an unexpected error gets a JSON 500 that doesn't reveal what went wrong", async () => {
    const { cookie } = await createSignedInUser();
    const error = mock.method(console, "error", () => {});
    mock.method(pool, "query", async () => {
        throw new Error("connect ECONNREFUSED 10.0.0.5:5432");
    });
    const result = await request("GET", "/api/users/me", { cookie });
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, {
        code: "SERVER_ERROR",
        message: "Internal server error",
    });
    // The details are only in the server's log.
    assert.match(String(error.mock.calls[0].arguments[0]), /10\.0\.0\.5/);
});

test("PORT defaults to 3000 and must be a valid port number", () => {
    assert.equal(readPort(undefined), 3000);
    assert.equal(readPort(" "), 3000);
    assert.equal(readPort("8080"), 8080);
    assert.equal(readPort("0"), 0);
    for (const value of ["abc", "-1", "65536", "80.5"]) {
        assert.throws(() => readPort(value), /PORT/, value);
    }
});

test("TRUST_PROXY_HOPS defaults to 0 and must be a whole number", () => {
    assert.equal(readTrustProxyHops(undefined), 0);
    assert.equal(readTrustProxyHops(""), 0);
    assert.equal(readTrustProxyHops("1"), 1);
    for (const value of ["abc", "-1", "1.5", "true"]) {
        assert.throws(() => readTrustProxyHops(value), /TRUST_PROXY_HOPS/);
    }
});
