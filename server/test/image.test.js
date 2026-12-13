import assert from "node:assert/strict";
import zlib from "node:zlib";
import { test } from "node:test";
import sharp from "sharp";
import { ImageError, toAvatarWebp } from "../src/utils/image.js";

// utils/image.js: turning uploads into 512x512 WebP avatars, and rejecting
// anything else.

const solid = (width, height, background, channels = 3) =>
    sharp({ create: { width, height, channels, background } });

// The [r, g, b, a] of one pixel of an image.
async function pixel(image, x, y) {
    const { data, info } = await sharp(image)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * 4;
    return [...data.subarray(i, i + 4)];
}

const isRed = ([r, g, b]) => r > 200 && g < 60 && b < 60;
const isBlue = ([r, g, b]) => b > 200 && r < 60 && g < 60;

// A PNG claiming the given size, but with almost no pixel data (sharp
// needs at least one data chunk to read the header).
function pngHeader(width, height) {
    const chunk = (type, data) => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(zlib.crc32(body));
        return Buffer.concat([length, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bits per channel
    ihdr[9] = 2; // RGB
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", ihdr),
        chunk("IDAT", zlib.deflateSync(Buffer.alloc(10))),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

async function assertRejected(input, code) {
    await assert.rejects(
        toAvatarWebp(input),
        (err) => err instanceof ImageError && err.code === code,
    );
}

test("JPEG, PNG, WebP, GIF and AVIF all become a 512x512 WebP", async () => {
    for (const format of ["jpeg", "png", "webp", "gif", "avif"]) {
        const input = await solid(300, 200, "red")[format]().toBuffer();
        const meta = await sharp(await toAvatarWebp(input)).metadata();
        assert.equal(meta.format, "webp", format);
        assert.equal(meta.width, 512, format);
        assert.equal(meta.height, 512, format);
    }
});

test("a non-square image is cropped to its centre", async () => {
    // Red, then blue in the middle third, then red again.
    const input = await solid(300, 100, "red")
        .composite([
            {
                input: await solid(100, 100, "blue").png().toBuffer(),
                left: 100,
                top: 0,
            },
        ])
        .png()
        .toBuffer();
    const output = await toAvatarWebp(input);
    assert.ok(isBlue(await pixel(output, 10, 256)));
    assert.ok(isBlue(await pixel(output, 501, 256)));
});

test("a phone photo is turned upright by its EXIF orientation, and its metadata removed", async () => {
    // Stored sideways: left half red, right half blue, with EXIF saying
    // "turn 90° clockwise". Upright, red is on top and blue at the bottom.
    const input = await solid(200, 100, "red")
        .composite([
            {
                input: await solid(100, 100, "blue").png().toBuffer(),
                left: 100,
                top: 0,
            },
        ])
        .jpeg()
        .withMetadata({ orientation: 6 })
        .toBuffer();
    assert.equal((await sharp(input).metadata()).orientation, 6);

    const output = await toAvatarWebp(input);
    // Top right red and bottom left blue: true only if it was turned.
    assert.ok(isRed(await pixel(output, 400, 100)));
    assert.ok(isBlue(await pixel(output, 100, 400)));

    const meta = await sharp(output).metadata();
    assert.equal(meta.exif, undefined);
    assert.equal(meta.orientation, undefined);
});

test("transparency is kept", async () => {
    const input = await solid(100, 100, { r: 0, g: 0, b: 0, alpha: 0 }, 4)
        .png()
        .toBuffer();
    const output = await toAvatarWebp(input);
    assert.equal((await sharp(output).metadata()).hasAlpha, true);
    assert.equal((await pixel(output, 256, 256))[3], 0);
});

test("other formats are rejected before they're read", async () => {
    const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
    );
    await assertRejected(svg, "INVALID_IMAGE");
    const tiff = await solid(10, 10, "red").tiff().toBuffer();
    await assertRejected(tiff, "INVALID_IMAGE");
});

test("files that aren't images, or are broken, are rejected", async () => {
    await assertRejected(Buffer.from("not an image"), "INVALID_IMAGE");
    const png = await solid(100, 100, "red").png().toBuffer();
    await assertRejected(png.subarray(0, 60), "INVALID_IMAGE");
    // A valid header, but most of the pixel data is missing.
    await assertRejected(pngHeader(100, 100), "INVALID_IMAGE");
});

test("an image over 50 megapixels is rejected from its header alone", async () => {
    // 60 megapixels if it were real; it has almost no pixel data, so this
    // also shows nothing was decoded.
    await assert.rejects(
        toAvatarWebp(pngHeader(10000, 6000)),
        (err) =>
            err.code === "IMAGE_DIMENSIONS_TOO_LARGE" &&
            err.params.maxMegapixels === 50,
    );
});
