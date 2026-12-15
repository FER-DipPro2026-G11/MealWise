import { screen } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { expect, test } from "vitest";
import { CURRENT_USER_KEY } from "../api/auth";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import DeleteAccount from "./DeleteAccount";

const routes = (
    <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/profile" element={<DeleteAccount />} />
    </Routes>
);

const renderDelete = (user) =>
    renderApp(routes, { route: "/profile", user: testUser(user) });

const deleted = () => new HttpResponse(null, { status: 204 });

async function confirm({ actions }, username, password) {
    await actions.click(screen.getByRole("button", { name: "Delete account" }));
    await actions.type(screen.getByLabelText(/type your username/), username);
    if (password !== undefined) {
        await actions.type(screen.getByLabelText("Current password"), password);
    }
    await actions.click(
        screen.getByRole("button", { name: "Delete my account for good" }),
    );
}

test("deleting needs the username typed and the password, then signs out and goes home", async () => {
    const requests = handle("delete", "/api/users/me", deleted);
    const app = renderDelete({ username: "ana", hasPassword: true });
    await confirm(app, "ana", "secret123");

    expect(await screen.findByText("Home page")).toBeInTheDocument();
    expect(requests).toEqual([{ body: { currentPassword: "secret123" } }]);
    expect(app.queryClient.getQueryData(CURRENT_USER_KEY)).toBeNull();
});

test("a user without a password only types their username", async () => {
    const requests = handle("delete", "/api/users/me", deleted);
    const app = renderDelete({ username: "ana", hasPassword: false });
    await confirm(app, "ana");

    expect(await screen.findByText("Home page")).toBeInTheDocument();
    expect(requests).toEqual([{ body: {} }]);
});

test("a username that isn't theirs deletes nothing", async () => {
    const requests = handle("delete", "/api/users/me", deleted);
    const app = renderDelete({ username: "ana", hasPassword: false });
    await confirm(app, "ivo");

    expect(screen.getByRole("alert")).toHaveTextContent(
        "That's not your username.",
    );
    expect(requests).toEqual([]);
});

test("a wrong password deletes nothing, and it says so", async () => {
    handle("delete", "/api/users/me", () => apiError(403, "WRONG_PASSWORD"));
    const app = renderDelete({ username: "ana", hasPassword: true });
    await confirm(app, "ana", "nope");

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "The current password is wrong.",
    );
    expect(app.queryClient.getQueryData(CURRENT_USER_KEY)).not.toBeNull();
});
