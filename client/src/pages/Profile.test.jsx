import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { expect, test } from "vitest";
import RequireAuth from "../auth/RequireAuth";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import Profile from "./Profile";

const routes = (
    <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/login" element={<p>Sign-in page</p>} />
        <Route element={<RequireAuth />}>
            <Route path="/profile" element={<Profile />} />
        </Route>
    </Routes>
);

const renderProfile = (user) => renderApp(routes, { route: "/profile", user });

test("the profile shows the account, the ways to sign in and deleting it", () => {
    renderProfile(testUser({ username: "ana", googleEmail: "ana@gmail.com" }));
    expect(
        screen.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeInTheDocument();
    expect(screen.getByText("ana")).toBeInTheDocument();
    expect(
        screen.getByRole("heading", { name: "Ways to sign in" }),
    ).toBeInTheDocument();
    expect(
        screen.getByRole("heading", { level: 2, name: "Delete account" }),
    ).toBeInTheDocument();
});

test("a signed-out visitor is sent to sign in", () => {
    renderProfile(null);
    expect(screen.getByText("Sign-in page")).toBeInTheDocument();
});

test("logging out goes to the home page", async () => {
    const requests = handle(
        "post",
        "/api/auth/logout",
        () => new HttpResponse(null, { status: 204 }),
    );
    const { actions } = renderProfile(testUser());
    await actions.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByText("Home page")).toBeInTheDocument();
    expect(requests).toHaveLength(1);
});

test("if logging out fails, the user stays signed in and is told why", async () => {
    handle("post", "/api/auth/logout", () => apiError(500, "SERVER_ERROR"));
    const { actions } = renderProfile(testUser());
    await actions.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "We could not complete your request.",
    );
    expect(
        screen.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeInTheDocument();
});
