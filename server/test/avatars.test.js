import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { createSignedInUser, query, request, useTestApp } from "./helpers.js";

// Avatars: uploading (PUT /users/me/avatar), removing (DELETE) and showing
// them (GET /users/:id/avatar). How images are converted is tested in
// image.test.js.

useTestApp();

const png = () =>
    sharp({ create: { width: 64, height: 64, channels: 3, background: "red" } })
        .png()
        .toBuffer();

const upload = async (cookie, body) =>
    request("PUT", "/api/users/me/avatar", {
        cookie,
        body,
        headers: { "Content-Type": "image/png" },
    });

const storedAvatar = async (id) =>
    (await query("SELECT avatar FROM users WHERE id = $1", [id]))[0].avatar;

test("uploading an image sets the avatar, stored as a 512x512 WebP", async () => {
    const { user, cookie } = await createSignedInUser();
    const result = await upload(cookie, await png());
    assert.equal(result.status, 200);
    // A new ?v= each time, so the page loads the new picture.
    assert.match(
        result.body.user.avatarUrl,
        new RegExp(`^/api/users/${user.id}/avatar\\?v=\\d+$`),
    );

    const meta = await sharp(await storedAvatar(user.id)).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.width, 512);

    const me = await request("GET", "/api/users/me", { cookie });
    assert.equal(me.body.user.avatarUrl, `/api/users/${user.id}/avatar`);
});

test("the file's real format counts, not its Content-Type", async () => {
    const { cookie } = await createSignedInUser();
    const result = await request("PUT", "/api/users/me/avatar", {
        cookie,
        body: await png(),
        headers: { "Content-Type": "application/octet-stream" },
    });
    assert.equal(result.status, 200);
});

test("an upload that isn't an image is rejected", async () => {
    const { user, cookie } = await createSignedInUser();
    const result = await upload(cookie, Buffer.from("not an image"));
    assert.equal(result.status, 400);
    assert.equal(result.body.code, "INVALID_IMAGE");
    assert.equal(await storedAvatar(user.id), null);
});

test("an empty upload is rejected", async () => {
    const { cookie } = await createSignedInUser();
    const result = await upload(cookie, Buffer.alloc(0));
    assert.equal(result.status, 400);
    assert.equal(result.body.code, "INVALID_IMAGE");
});

test("an upload over 20 MB is rejected", async () => {
    const { cookie } = await createSignedInUser();
    const result = await upload(cookie, Buffer.alloc(20 * 1024 * 1024 + 1));
    assert.equal(result.status, 413);
    assert.equal(result.body.code, "IMAGE_TOO_LARGE");
    assert.deepEqual(result.body.params, { maxMb: 20 });
});

test("uploading requires being signed in", async () => {
    const result = await upload(undefined, await png());
    assert.equal(result.status, 401);
    assert.equal(result.body.code, "NOT_AUTHENTICATED");
});

test("any signed-in user can see an avatar, and the browser re-checks it each time", async () => {
    const owner = await createSignedInUser();
    await upload(owner.cookie, await png());
    const viewer = await createSignedInUser();

    const path = `/api/users/${owner.user.id}/avatar`;
    const result = await request("GET", path, { cookie: viewer.cookie });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("content-type"), "image/webp");
    assert.equal(result.headers.get("x-content-type-options"), "nosniff");
    assert.equal(result.headers.get("cache-control"), "private, no-cache");
    assert.deepEqual(result.body, await storedAvatar(owner.user.id));

    // Unchanged: 304, without sending the image again.
    const etag = result.headers.get("etag");
    assert.ok(etag);
    const again = await request("GET", path, {
        cookie: viewer.cookie,
        // Cache-Control as a browser sends it; without one, fetch adds
        // "no-cache", which asks for the image to be sent anyway.
        headers: { "If-None-Match": etag, "Cache-Control": "max-age=0" },
    });
    assert.equal(again.status, 304);
    assert.equal(again.body, null);
});

test("seeing an avatar requires being signed in", async () => {
    const owner = await createSignedInUser();
    await upload(owner.cookie, await png());
    const result = await request("GET", `/api/users/${owner.user.id}/avatar`);
    assert.equal(result.status, 401);
});

test("a user without an avatar, or one that doesn't exist, has none to show", async () => {
    const { user, cookie } = await createSignedInUser();
    for (const id of [user.id, 999999, "abc"]) {
        const result = await request("GET", `/api/users/${id}/avatar`, {
            cookie,
        });
        assert.equal(result.status, 404, String(id));
        assert.equal(result.body.code, "NOT_FOUND");
    }
});

test("removing the avatar deletes it", async () => {
    const { user, cookie } = await createSignedInUser();
    await upload(cookie, await png());
    const result = await request("DELETE", "/api/users/me/avatar", { cookie });
    assert.equal(result.status, 200);
    assert.equal(result.body.user.avatarUrl, null);
    assert.equal(await storedAvatar(user.id), null);
    const shown = await request("GET", `/api/users/${user.id}/avatar`, {
        cookie,
    });
    assert.equal(shown.status, 404);
});

test("removing the avatar requires being signed in", async () => {
    const result = await request("DELETE", "/api/users/me/avatar");
    assert.equal(result.status, 401);
});
