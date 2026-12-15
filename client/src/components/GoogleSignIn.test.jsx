import { screen, waitFor } from "@testing-library/react";
import { delay } from "msw";
import { expect, test } from "vitest";
import { CURRENT_USER_KEY } from "../api/auth";
import i18n from "../i18n";
import { fakeGoogle } from "../test/google";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import GoogleSignIn from "./GoogleSignIn";

const renderSignIn = () =>
    renderApp(
        <GoogleSignIn title="Continue with Google" text="signin_with" />,
        {
            user: null,
        },
    );

test("Google is set up with our client ID and the server's nonce", async () => {
    const google = fakeGoogle();
    renderSignIn();
    await waitFor(() => expect(google.id.initialize).toHaveBeenCalled());
    expect(google.id.initialize.mock.lastCall[0]).toMatchObject({
        client_id: "test-client",
        nonce: "test-nonce",
        auto_select: false,
    });
    expect(google.id.renderButton).toHaveBeenCalled();
    expect(google.id.renderButton.mock.lastCall[1].text).toBe("signin_with");
    expect(
        screen.getByRole("heading", { name: "Continue with Google" }),
    ).toBeInTheDocument();
});

test("choosing a Google account sends its credential and signs the user in", async () => {
    const requests = handle("post", "/api/auth/google", async () => {
        await delay(50);
        return HttpResponse.json({ user: testUser({ username: "ana" }) });
    });
    const google = fakeGoogle();
    const { queryClient } = renderSignIn();

    await google.signIn("credential-from-google");
    expect(screen.getByRole("status")).toHaveTextContent(
        "Verifying your Google account...",
    );
    await waitFor(() =>
        expect(queryClient.getQueryData(CURRENT_USER_KEY)).toEqual(
            testUser({ username: "ana" }),
        ),
    );
    expect(requests).toEqual([
        { body: { credential: "credential-from-google", nonce: "test-nonce" } },
    ]);
});

test("a failed sign-in can be restarted, which gets a new nonce", async () => {
    handle("post", "/api/auth/google", () => apiError(403, "GOOGLE_RESTART"));
    const configs = handle("get", "/api/auth/google/config", () =>
        HttpResponse.json({ clientId: "test-client", nonce: "test-nonce" }),
    );
    const google = fakeGoogle();
    const { actions } = renderSignIn();

    await google.signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "This sign-in attempt expired or could not be confirmed.",
    );
    expect(configs).toHaveLength(1);

    await actions.click(
        screen.getByRole("button", { name: "Restart Google sign-in" }),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() => expect(configs).toHaveLength(2));
});

test("if sign-in can't be prepared, it says so and offers to try again", async () => {
    handle("get", "/api/auth/google/config", () =>
        apiError(400, "INVALID_REQUEST"),
    );
    fakeGoogle();
    renderSignIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Google sign-in is temporarily unavailable.",
    );
    expect(
        screen.getByRole("button", { name: "Restart Google sign-in" }),
    ).toBeInTheDocument();
});

test("Google's button is in the page's language", async () => {
    const google = fakeGoogle();
    renderSignIn();
    await waitFor(() =>
        expect(google.id.renderButton.mock.lastCall?.[1].locale).toBe("en"),
    );
    await i18n.changeLanguage("hr");
    await waitFor(() =>
        expect(google.id.renderButton.mock.lastCall[1].locale).toBe("hr"),
    );
});
