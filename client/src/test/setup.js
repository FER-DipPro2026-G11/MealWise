// Runs before every test file (vite.config.js: test.setupFiles).

import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import i18n from "../i18n";
import { server } from "./server";

// jsdom doesn't have these browser features; the app uses them for the
// theme (matchMedia) and Google's button (ResizeObserver). The system
// theme is dark in tests.
window.matchMedia = (query) => ({
    matches: query === "(prefers-color-scheme: dark)",
    media: query,
    addEventListener() {},
    removeEventListener() {},
});
window.ResizeObserver = class {
    observe() {}
    disconnect() {}
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));

// Tests check English text, whatever the machine's language is.
beforeEach(() => i18n.changeLanguage("en"));

afterEach(() => {
    cleanup(); // remove what the test rendered
    server.resetHandlers();
    localStorage.clear();
    delete window.google;
});

afterAll(() => server.close());
