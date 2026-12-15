import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { CURRENT_USER_KEY } from "../api/auth";
import { fakeGoogle } from "../test/google";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import SignInMethods from "./SignInMethods";

const passwordOnly = testUser({ hasPassword: true, googleEmail: null });
const googleOnly = testUser({
    hasPassword: false,
    googleEmail: "ana@gmail.com",
});
const both = testUser({ hasPassword: true, googleEmail: "ana@gmail.com" });

const renderMethods = (user) => renderApp(<SignInMethods />, { user });

// The section for Google or the password.
const part = (name) =>
    screen.getByRole("heading", { level: 3, name }).parentElement;

// --- Google --------------------------------------------------------------

test("a user without Google can link it with Google's button", async () => {
    const requests = handle("post", "/api/auth/google/link", () =>
        HttpResponse.json({ user: both }),
    );
    const google = fakeGoogle();
    const { queryClient } = renderMethods(passwordOnly);
    expect(
        within(part("Google")).getByText("No Google account linked."),
    ).toBeInTheDocument();
    expect(
        screen.getByRole("heading", { name: "Link a Google account" }),
    ).toBeInTheDocument();

    await google.signIn("credential-from-google");
    expect(
        await screen.findByText(/Linked to ana@gmail.com/),
    ).toBeInTheDocument();
    expect(requests).toEqual([
        { body: { credential: "credential-from-google", nonce: "test-nonce" } },
    ]);
    expect(queryClient.getQueryData(CURRENT_USER_KEY)).toEqual(both);
});

test("a Google account that has its own user can't be linked, and it says why", async () => {
    handle("post", "/api/auth/google/link", () =>
        apiError(409, "GOOGLE_ACCOUNT_IN_USE"),
    );
    const google = fakeGoogle();
    renderMethods(passwordOnly);
    await google.signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "This Google account already has its own MealWise account",
    );
});

test("a user with a password can unlink Google, giving the password", async () => {
    const requests = handle("delete", "/api/auth/google/link", () =>
        HttpResponse.json({ user: passwordOnly }),
    );
    const { actions } = renderMethods(both);
    await actions.click(screen.getByRole("button", { name: "Unlink Google" }));
    await actions.type(screen.getByLabelText("Current password"), "secret123");
    await actions.click(screen.getByRole("button", { name: "Unlink" }));

    expect(
        await screen.findByText("No Google account linked."),
    ).toBeInTheDocument();
    expect(requests).toEqual([{ body: { currentPassword: "secret123" } }]);
});

test("a wrong password doesn't unlink Google, and it says so", async () => {
    handle("delete", "/api/auth/google/link", () =>
        apiError(403, "WRONG_PASSWORD"),
    );
    const { actions } = renderMethods(both);
    await actions.click(screen.getByRole("button", { name: "Unlink Google" }));
    await actions.type(screen.getByLabelText("Current password"), "nope");
    await actions.click(screen.getByRole("button", { name: "Unlink" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "The current password is wrong.",
    );
    expect(screen.getByText(/Linked to ana@gmail.com/)).toBeInTheDocument();
});

test("a user without a password is told to set one before unlinking Google", () => {
    renderMethods(googleOnly);
    expect(
        screen.queryByRole("button", { name: "Unlink Google" }),
    ).not.toBeInTheDocument();
    expect(
        screen.getByText(/To unlink Google, first set a password/),
    ).toBeInTheDocument();
});

// --- Password ------------------------------------------------------------

test("a Google user sets a password without giving a current one", async () => {
    const requests = handle("put", "/api/auth/password", () =>
        HttpResponse.json({ user: both }),
    );
    const { actions } = renderMethods(googleOnly);
    expect(screen.getByText("No password set.")).toBeInTheDocument();
    await actions.click(screen.getByRole("button", { name: "Set a password" }));
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
    await actions.type(screen.getByLabelText("New password"), "new password");
    await actions.type(
        screen.getByLabelText("Repeat password"),
        "new password",
    );
    await actions.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
        "Password set.",
    );
    expect(requests).toEqual([{ body: { newPassword: "new password" } }]);
});

test("changing the password needs the current one, and says other devices are signed out", async () => {
    const requests = handle("put", "/api/auth/password", () =>
        HttpResponse.json({ user: both }),
    );
    const { actions } = renderMethods(both);
    await actions.click(
        screen.getByRole("button", { name: "Change password" }),
    );
    await actions.type(screen.getByLabelText("Current password"), "old one!");
    await actions.type(screen.getByLabelText("New password"), "new password");
    await actions.type(
        screen.getByLabelText("Repeat password"),
        "new password",
    );
    await actions.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
        "signed out on other devices",
    );
    expect(requests).toEqual([
        { body: { currentPassword: "old one!", newPassword: "new password" } },
    ]);
});

test("a new password that's too short or not repeated right isn't sent", async () => {
    const requests = handle("put", "/api/auth/password", () =>
        HttpResponse.json({ user: both }),
    );
    const { actions } = renderMethods(googleOnly);
    await actions.click(screen.getByRole("button", { name: "Set a password" }));
    await actions.type(screen.getByLabelText("New password"), "short");
    await actions.type(screen.getByLabelText("Repeat password"), "short");
    await actions.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("8-128 characters");

    await actions.type(screen.getByLabelText("New password"), " and long");
    await actions.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
        "The passwords don't match.",
    );
    expect(requests).toEqual([]);
});

test("a user with Google can remove the password, giving it", async () => {
    const requests = handle("delete", "/api/auth/password", () =>
        HttpResponse.json({ user: googleOnly }),
    );
    const { actions } = renderMethods(both);
    await actions.click(
        screen.getByRole("button", { name: "Remove password" }),
    );
    await actions.type(screen.getByLabelText("Current password"), "secret123");
    await actions.click(screen.getByRole("button", { name: "Remove" }));

    expect(await screen.findByText("No password set.")).toBeInTheDocument();
    expect(requests).toEqual([{ body: { currentPassword: "secret123" } }]);
});

test("a user without Google is told to link it before removing the password", () => {
    renderMethods(passwordOnly);
    expect(
        screen.queryByRole("button", { name: "Remove password" }),
    ).not.toBeInTheDocument();
    expect(
        screen.getByText(/To remove the password, first link a Google account/),
    ).toBeInTheDocument();
});
