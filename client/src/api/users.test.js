import { expect, test } from "vitest";
import { handle, HttpResponse } from "../test/server";
import { uploadAvatar } from "./users";

test("a picture over 20 MB is refused before it's uploaded", async () => {
    const requests = handle("put", "/api/users/me/avatar", () =>
        HttpResponse.json({ user: {} }),
    );
    const tooBig = new File([new Uint8Array(20 * 1024 * 1024 + 1)], "big.png");
    // The same error the server would send.
    await expect(uploadAvatar(tooBig)).rejects.toMatchObject({
        status: 413,
        code: "IMAGE_TOO_LARGE",
        params: { maxMb: 20 },
    });
    expect(requests).toEqual([]);
});

test("a picture of exactly 20 MB is uploaded", async () => {
    const requests = handle("put", "/api/users/me/avatar", () =>
        HttpResponse.json({ user: { id: 1 } }),
    );
    const largest = new File([new Uint8Array(20 * 1024 * 1024)], "ok.png");
    expect(await uploadAvatar(largest)).toEqual({ id: 1 });
    expect(requests).toHaveLength(1);
});
