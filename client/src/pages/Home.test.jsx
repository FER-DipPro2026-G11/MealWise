import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import Home from "./Home";

test("signed out: an invitation to sign in, and no account", () => {
    renderApp(<Home />, { user: null });
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/login",
    );
    expect(
        screen.queryByRole("heading", { name: "Your account" }),
    ).not.toBeInTheDocument();
});

test("signed in: the account, and no invitation to sign in", () => {
    renderApp(<Home />, {
        user: testUser({ username: "ana", email: "ana@example.com" }),
    });
    expect(
        screen.getByRole("heading", { name: "Your account" }),
    ).toBeInTheDocument();
    expect(screen.getByText("ana")).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(
        screen.queryByRole("link", { name: "Sign in" }),
    ).not.toBeInTheDocument();
});

test("logging out goes back to the signed-out page", async () => {
    const requests = handle(
        "post",
        "/api/auth/logout",
        () => new HttpResponse(null, { status: 204 }),
    );
    const { actions } = renderApp(<Home />, { user: testUser() });
    await actions.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("link", { name: "Sign in" })).toBeVisible();
    expect(
        screen.queryByRole("heading", { name: "Your account" }),
    ).not.toBeInTheDocument();
    expect(requests).toHaveLength(1);
});

test("if logging out fails, the user stays signed in and is told why", async () => {
    handle("post", "/api/auth/logout", () => apiError(500, "SERVER_ERROR"));
    const { actions } = renderApp(<Home />, { user: testUser() });
    await actions.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "We could not complete your request.",
    );
    expect(
        screen.getByRole("heading", { name: "Your account" }),
    ).toBeInTheDocument();
});
