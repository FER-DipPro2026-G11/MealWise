import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import {
    cleanPassword,
    hashPassword,
    isValidPassword,
    verifyNoPassword,
    verifyPassword,
} from "../src/utils/password.js";

// utils/password.js: hashing and checking passwords (argon2id).

test("a hash is argon2id in PHC format, with the salt and parameters in it", async () => {
    const hash = await hashPassword("correct horse");
    assert.match(
        hash,
        /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
});

test("the same password gets a different salt, so a different hash, every time", async () => {
    const [first, second] = await Promise.all([
        hashPassword("correct horse"),
        hashPassword("correct horse"),
    ]);
    assert.notEqual(first, second);
    assert.notEqual(first.split("$")[4], second.split("$")[4]);
});

test("only the password that was hashed matches", async () => {
    const hash = await hashPassword("correct horse");
    assert.equal(await verifyPassword("correct horse", hash), true);
    assert.equal(await verifyPassword("Correct horse", hash), false);
    assert.equal(await verifyPassword("correct horse ", hash), false);
    assert.equal(await verifyPassword("", hash), false);
});

test("a hash made with other parameters still matches, as they're read from it", async () => {
    // As if the parameters had been raised since: 64 MiB, 3 passes, 4 threads.
    const salt = Buffer.from("somesaltsomesalt");
    const key = crypto.argon2Sync("argon2id", {
        message: "password",
        nonce: salt,
        memory: 65536,
        passes: 3,
        parallelism: 4,
        tagLength: 32,
    });
    const b64 = (buffer) => buffer.toString("base64").replace(/=+$/, "");
    const hash = `$argon2id$v=19$m=65536,t=3,p=4$${b64(salt)}$${b64(key)}`;
    assert.equal(await verifyPassword("password", hash), true);
    assert.equal(await verifyPassword("passwort", hash), false);
});

test("a missing or malformed hash matches nothing", async () => {
    for (const hash of [
        null,
        undefined,
        "",
        "plain text",
        "$argon2i$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2hoYXNo",
        "$argon2id$v=19$m=1,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2hoYXNo", // too little memory
    ]) {
        assert.equal(await verifyPassword("password", hash), false, hash);
    }
});

test("checking against no password never matches", async () => {
    assert.equal(await verifyNoPassword("anything"), false);
});

test("passwords are 8 to 128 characters, spaces included", () => {
    assert.equal(isValidPassword("1234567"), false);
    assert.equal(isValidPassword("12345678"), true);
    assert.equal(isValidPassword("       a"), true);
    assert.equal(isValidPassword("x".repeat(128)), true);
    assert.equal(isValidPassword("x".repeat(129)), false);
});

test("passwords aren't trimmed, but č is one form however it's typed", () => {
    assert.equal(cleanPassword("  pass  "), "  pass  ");
    assert.equal(cleanPassword("č"), "č");
    assert.equal(cleanPassword(undefined), "");
    assert.equal(cleanPassword(12345678), "");
});
