import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { expect, test } from "vitest";
import { CURRENT_USER_KEY } from "../api/auth";
import { fakeGoogle } from "../test/google";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import Register from "./Register";

const routes = (
    <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/login" element={<p>Sign-in page</p>} />
        <Route path="/register" element={<Register />} />
    </Routes>
);

const renderRegister = () =>
    renderApp(routes, { route: "/register", user: null });

async function fillIn({ actions }, { username, password, repeat = password }) {
    await actions.type(screen.getByLabelText("Username"), username);
    await actions.type(screen.getByLabelText("Password"), password);
    await actions.type(screen.getByLabelText("Repeat password"), repeat);
    await actions.click(screen.getByRole("button", { name: "Create account" }));
}

test("the page explains the rules and that a password can't be recovered", () => {
    renderRegister();
    expect(
        screen.getByRole("heading", { level: 1, name: "Create an account" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toHaveAccessibleDescription(
        /3-30 characters/,
    );
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(
        "8-128 characters",
    );
    expect(
        screen.getByText(/a forgotten password can't be reset/),
    ).toBeInTheDocument();
    expect(
        screen.getByRole("heading", { name: "Or sign up with Google" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/login",
    );
});

test("creating an account signs the user in", async () => {
    const requests = handle("post", "/api/auth/register", () =>
        HttpResponse.json(
            { user: testUser({ username: "Ana_č" }) },
            {
                status: 201,
            },
        ),
    );
    const app = renderRegister();
    await fillIn(app, { username: " Ana_č ", password: "correct horse" });

    expect(await screen.findByText("Home page")).toBeInTheDocument();
    expect(requests).toEqual([
        { body: { username: "Ana_č", password: "correct horse" } },
    ]);
    expect(app.queryClient.getQueryData(CURRENT_USER_KEY).username).toBe(
        "Ana_č",
    );
});

for (const [description, fields, message] of [
    [
        "an invalid username",
        { username: "a b", password: "correct horse" },
        "Username must be 3-30 characters",
    ],
    [
        "a short password",
        { username: "ana", password: "short" },
        "The password must be 8-128 characters long.",
    ],
    [
        "passwords that don't match",
        { username: "ana", password: "correct horse", repeat: "correct house" },
        "The passwords don't match.",
    ],
]) {
    test(`${description} is caught before sending`, async () => {
        const requests = handle("post", "/api/auth/register", () =>
            HttpResponse.json({ user: testUser() }),
        );
        const app = renderRegister();
        await fillIn(app, fields);
        expect(screen.getByRole("alert")).toHaveTextContent(message);
        expect(requests).toEqual([]);
    });
}

test("a taken username is explained", async () => {
    handle("post", "/api/auth/register", () => apiError(409, "USERNAME_TAKEN"));
    const app = renderRegister();
    await fillIn(app, { username: "ana", password: "correct horse" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "This username is already taken.",
    );
    expect(screen.getByLabelText("Username")).toHaveAttribute(
        "aria-invalid",
        "true",
    );
});

test("signing up with Google works here too", async () => {
    handle("post", "/api/auth/google", () =>
        HttpResponse.json({ user: testUser() }),
    );
    const google = fakeGoogle();
    renderRegister();
    await google.signIn();
    expect(await screen.findByText("Home page")).toBeInTheDocument();
    expect(google.id.renderButton.mock.lastCall[1].text).toBe("signup_with");
});
