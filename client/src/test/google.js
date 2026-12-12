import { act, waitFor } from "@testing-library/react";
import { expect, onTestFinished, vi } from "vitest";

// Stands in for Google's sign-in script (window.google.accounts.id), so no
// test loads anything from Google. setup.js removes it after each test.
//
// Returns { id, signIn }: id has the initialize/renderButton mocks, and
// signIn(credential) does what Google does when the user picks an account:
// calls the app's callback with a credential.
export function fakeGoogle() {
    const id = { initialize: vi.fn(), renderButton: vi.fn() };
    window.google = { accounts: { id } };

    // jsdom lays nothing out (every width is 0), and the app only draws
    // Google's button into a container that has a width.
    const clientWidth = Object.getOwnPropertyDescriptor(
        Element.prototype,
        "clientWidth",
    );
    Object.defineProperty(Element.prototype, "clientWidth", {
        configurable: true,
        get: () => 360,
    });
    onTestFinished(() => {
        Object.defineProperty(Element.prototype, "clientWidth", clientWidth);
    });

    async function signIn(credential = "google-credential") {
        await waitFor(() => expect(id.initialize).toHaveBeenCalled());
        // The latest setup: React's StrictMode sets things up twice in tests
        // and development, and cancels the first.
        const { callback } = id.initialize.mock.lastCall[0];
        await act(async () => callback({ credential }));
    }

    return { id, signIn };
}
