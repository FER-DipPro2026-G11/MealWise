import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { expect, test } from "vitest";
import { CURRENT_USER_KEY } from "../api/auth";
import RequireAuth from "../auth/RequireAuth";
import { fakeGoogle } from "../test/google";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import Login from "./Login";

const routes = (
    <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<p>Sign-up page</p>} />
        <Route element={<RequireAuth />}>
            <Route path="/planner" element={<p>Meal planner</p>} />
        </Route>
    </Routes>
);

async function signIn({ actions }, username, password) {
    await actions.type(screen.getByLabelText("Username"), username);
    await actions.type(screen.getByLabelText("Password"), password);
    await actions.click(screen.getByRole("button", { name: "Sign in" }));
}

test("a signed-out visitor can sign in with a password or with Google, or go sign up", async () => {
    const { actions } = renderApp(routes, { route: "/login", user: null });
    expect(
        screen.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute(
        "type",
        "password",
    );
    expect(
        screen.getByRole("heading", { name: "Or continue with Google" }),
    ).toBeInTheDocument();

    await actions.click(screen.getByRole("link", { name: "Create one" }));
    expect(screen.getByText("Sign-up page")).toBeInTheDocument();
});

test("the right username and password sign the user in", async () => {
    const requests = handle("post", "/api/auth/login", () =>
        HttpResponse.json({ user: testUser({ username: "ana" }) }),
    );
    const app = renderApp(routes, { route: "/login", user: null });
    await signIn(app, "  ana ", "correct horse");

    expect(await screen.findByText("Home page")).toBeInTheDocument();
    expect(requests).toEqual([
        { body: { username: "ana", password: "correct horse" } },
    ]);
    expect(app.queryClient.getQueryData(CURRENT_USER_KEY).username).toBe("ana");
});

test("a wrong username or password is explained, and the user stays here", async () => {
    handle("post", "/api/auth/login", () => apiError(401, "WRONG_CREDENTIALS"));
    const app = renderApp(routes, { route: "/login", user: null });
    await signIn(app, "ana", "wrong horse");

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Wrong username or password.",
    );
    expect(
        screen.getByRole("heading", { level: 1, name: "Sign in" }),
    ).toBeInTheDocument();
});

test("an already signed-in user is sent home", () => {
    renderApp(routes, { route: "/login", user: testUser() });
    expect(screen.getByText("Home page")).toBeInTheDocument();
});

test("after signing in with Google, the user lands on the page they wanted", async () => {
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

test("after signing in with a password, the user lands on the page they wanted", async () => {
    handle("post", "/api/auth/login", () =>
        HttpResponse.json({ user: testUser() }),
    );
    const app = renderApp(routes, { route: "/planner", user: null });
    await signIn(app, "ana", "correct horse");
    expect(await screen.findByText("Meal planner")).toBeInTheDocument();
});
