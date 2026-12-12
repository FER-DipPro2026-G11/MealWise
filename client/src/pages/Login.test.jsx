import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { expect, test } from "vitest";
import RequireAuth from "../auth/RequireAuth";
import { fakeGoogle } from "../test/google";
import { renderApp, testUser } from "../test/render";
import { handle, HttpResponse } from "../test/server";
import Login from "./Login";

const routes = (
    <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/login" element={<Login />} />
        <Route element={<RequireAuth />}>
            <Route path="/planner" element={<p>Meal planner</p>} />
        </Route>
    </Routes>
);

test("a signed-out visitor gets the sign-in page with Google sign-in", () => {
    renderApp(routes, { route: "/login", user: null });
    expect(
        screen.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
    expect(
        screen.getByRole("heading", { name: "Continue with Google" }),
    ).toBeInTheDocument();
});

test("an already signed-in user is sent home", () => {
    renderApp(routes, { route: "/login", user: testUser() });
    expect(screen.getByText("Home page")).toBeInTheDocument();
});

test("after signing in, the user lands on the page they wanted", async () => {
    handle("post", "/api/auth/google", () =>
        HttpResponse.json({ user: testUser() }),
    );
    const google = fakeGoogle();
    // Visiting a page that needs signing in leads here first.
    renderApp(routes, { route: "/planner", user: null });
    expect(
        screen.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();

    await google.signIn();
    expect(await screen.findByText("Meal planner")).toBeInTheDocument();
});
