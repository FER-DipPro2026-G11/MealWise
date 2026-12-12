import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

// A fake API server for tests: answers the app's fetch("/api/...") calls
// the way the real server would. Tests add or replace answers with
// server.use(...); they're reset after each test. A request without an
// answer fails the test, so nothing reaches a real network.

export const server = setupServer(
    // Not signed in, unless a test says otherwise.
    http.get("/api/users/me", () => apiError(401, "NOT_AUTHENTICATED")),
    http.get("/api/auth/google/config", () =>
        HttpResponse.json({ clientId: "test-client", nonce: "test-nonce" }),
    ),
);

// An error response as the real server sends it.
export function apiError(status, code, params) {
    return HttpResponse.json(
        { code, message: `Test error ${code}`, ...(params && { params }) },
        { status },
    );
}

// Answers method + path with respond (an MSW resolver), and records each
// request. Returns the list of { body } received: body is the parsed JSON,
// or the raw Blob for other content.
export function handle(method, path, respond) {
    const requests = [];
    server.use(
        http[method](path, async (info) => {
            const type = info.request.headers.get("content-type") ?? "";
            const body = type.includes("json")
                ? await info.request.clone().json()
                : await info.request.clone().blob();
            requests.push({ body });
            return respond(info);
        }),
    );
    return requests;
}

export { http, HttpResponse };
