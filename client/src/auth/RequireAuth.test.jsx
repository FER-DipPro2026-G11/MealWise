import { screen } from "@testing-library/react";
import { delay } from "msw";
import { Route, Routes } from "react-router";
import { expect, test } from "vitest";
import { renderApp, testUser } from "../test/render";
import { handle, HttpResponse } from "../test/server";
import RequireAuth from "./RequireAuth";

// A page that needs signing in, as App.jsx would add one.
const routes = (
    <Routes>
        <Route path="/login" element={<p>Sign-in page</p>} />
        <Route element={<RequireAuth />}>
            <Route path="/planner" element={<p>Meal planner</p>} />
        </Route>
    </Routes>
);

test("a signed-in user sees the page", () => {
    renderApp(routes, { route: "/planner", user: testUser() });
    expect(screen.getByText("Meal planner")).toBeInTheDocument();
});

test("a signed-out visitor is sent to sign in", () => {
    renderApp(routes, { route: "/planner", user: null });
    expect(screen.getByText("Sign-in page")).toBeInTheDocument();
    expect(screen.queryByText("Meal planner")).not.toBeInTheDocument();
});

test("on page load, it waits to hear who is signed in instead of sending them away", async () => {
    handle("get", "/api/users/me", async () => {
        await delay(50);
        return HttpResponse.json({ user: testUser() });
    });
    renderApp(routes, { route: "/planner" });

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(await screen.findByText("Meal planner")).toBeInTheDocument();
    expect(screen.queryByText("Sign-in page")).not.toBeInTheDocument();
});
