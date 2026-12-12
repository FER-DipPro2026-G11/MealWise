import { expect, test } from "vitest";
import { api, ApiError } from "./client";
import { apiError, handle, HttpResponse, server, http } from "../test/server";

// api(): the wrapper around fetch for all calls to the server.

test("sends JSON and returns the JSON answer", async () => {
    const requests = handle("post", "/api/things", () =>
        HttpResponse.json({ ok: true }),
    );
    const result = await api("/things", { method: "POST", body: { a: 1 } });
    expect(result).toEqual({ ok: true });
    expect(requests).toEqual([{ body: { a: 1 } }]);
});

test("sends a file as it is, with its own type", async () => {
    const requests = handle("put", "/api/file", () =>
        HttpResponse.json({ ok: true }),
    );
    const file = new File(["picture"], "a.png", { type: "image/png" });
    await api("/file", { method: "PUT", body: file });
    expect(requests[0].body.type).toBe("image/png");
    expect(await requests[0].body.text()).toBe("picture");
});

test("an empty answer (204) is null", async () => {
    server.use(
        http.post("/api/empty", () => new HttpResponse(null, { status: 204 })),
    );
    expect(await api("/empty", { method: "POST" })).toBeNull();
});

test("a server error becomes an ApiError with its code and values", async () => {
    server.use(
        http.get("/api/limited", () =>
            apiError(429, "TOO_MANY_SIGN_IN_ATTEMPTS", { minutes: 7 }),
        ),
    );
    const error = await api("/limited").catch((err) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
        status: 429,
        code: "TOO_MANY_SIGN_IN_ATTEMPTS",
        params: { minutes: 7 },
    });
});

test("an error page without a code (e.g. from a proxy) still gets one", async () => {
    server.use(
        http.get("/api/proxy-down", () =>
            HttpResponse.text("<h1>Bad Gateway</h1>", { status: 502 }),
        ),
        http.get("/api/odd", () =>
            HttpResponse.text("teapot", { status: 418 }),
        ),
    );
    await expect(api("/proxy-down")).rejects.toMatchObject({
        status: 502,
        code: "SERVER_ERROR",
    });
    await expect(api("/odd")).rejects.toMatchObject({
        status: 418,
        code: "UNKNOWN",
    });
});

test("no connection to the server is a NETWORK_ERROR with status 0", async () => {
    server.use(http.get("/api/unreachable", () => HttpResponse.error()));
    await expect(api("/unreachable")).rejects.toMatchObject({
        status: 0,
        code: "NETWORK_ERROR",
    });
});
