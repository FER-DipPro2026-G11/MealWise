import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderApp, testUser } from "../test/render";
import Home from "./Home";

test("signed out: invitations to sign in or create an account", () => {
    renderApp(<Home />, { user: null });
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/login",
    );
    expect(
        screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/register");
    expect(
        screen.queryByRole("link", { name: "Plan my meals" }),
    ).not.toBeInTheDocument();
});

test("signed in: a way to plan meals, and no invitation to sign in", () => {
    renderApp(<Home />, { user: testUser() });
    expect(screen.getByRole("link", { name: "Plan my meals" })).toHaveAttribute(
        "href",
        "/plan",
    );
    expect(
        screen.queryByRole("link", { name: "Sign in" }),
    ).not.toBeInTheDocument();
});
