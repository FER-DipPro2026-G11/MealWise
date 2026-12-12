import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { CURRENT_USER_KEY } from "../api/auth";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import UsernameEditor from "./UsernameEditor";

const renderEditor = () =>
    renderApp(<UsernameEditor />, {
        user: testUser({ username: "user123456789" }),
    });

// The server accepts any new name.
const acceptRenames = () =>
    handle("patch", "/api/users/me", async ({ request }) => {
        const { username } = await request.json();
        return HttpResponse.json({ user: testUser({ username }) });
    });

async function rename({ actions }, username) {
    await actions.click(
        screen.getByRole("button", { name: "Change username" }),
    );
    const input = screen.getByLabelText("Username");
    await actions.clear(input);
    await actions.type(input, username);
    await actions.click(screen.getByRole("button", { name: "Save" }));
}

test("shows the username, with a button to change it", () => {
    renderEditor();
    expect(screen.getByText("user123456789")).toBeInTheDocument();
    expect(
        screen.getByRole("button", { name: "Change username" }),
    ).toBeInTheDocument();
});

test("the field starts with the current name and explains the rules", async () => {
    const { actions } = renderEditor();
    await actions.click(
        screen.getByRole("button", { name: "Change username" }),
    );
    const input = screen.getByLabelText("Username");
    expect(input).toHaveValue("user123456789");
    expect(input).toHaveAccessibleDescription(/3-30 characters/);
});

test("saving a new name shows it everywhere", async () => {
    const requests = acceptRenames();
    const app = renderEditor();
    await rename(app, "Ana_č");

    expect(await screen.findByText("Ana_č")).toBeInTheDocument();
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
    expect(requests).toEqual([{ body: { username: "Ana_č" } }]);
    // The signed-in user, which the whole app shows, has the new name.
    expect(app.queryClient.getQueryData(CURRENT_USER_KEY).username).toBe(
        "Ana_č",
    );
});

test("a taken name shows an error and keeps the field open to try another", async () => {
    handle("patch", "/api/users/me", () => apiError(409, "USERNAME_TAKEN"));
    const app = renderEditor();
    await rename(app, "Ivo");

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "This username is already taken.",
    );
    expect(screen.getByLabelText("Username")).toHaveValue("Ivo");

    // Starting over doesn't show the old error.
    await app.actions.click(screen.getByRole("button", { name: "Cancel" }));
    await app.actions.click(
        screen.getByRole("button", { name: "Change username" }),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("cancelling keeps the old name and saves nothing", async () => {
    const requests = acceptRenames();
    const { actions } = renderEditor();
    await actions.click(
        screen.getByRole("button", { name: "Change username" }),
    );
    await actions.type(screen.getByLabelText("Username"), "_changed");
    await actions.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByText("user123456789")).toBeInTheDocument();
    expect(requests).toEqual([]);
});

test("saving the same name just closes the field", async () => {
    const requests = acceptRenames();
    const app = renderEditor();
    await rename(app, "user123456789");

    expect(screen.getByText("user123456789")).toBeInTheDocument();
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
    expect(requests).toEqual([]);
});

test("spaces around the name are removed before it's checked and saved", async () => {
    const requests = acceptRenames();
    const app = renderEditor();
    await rename(app, "  Ana_č ");

    expect(await screen.findByText("Ana_č")).toBeInTheDocument();
    expect(requests).toEqual([{ body: { username: "Ana_č" } }]);
});

test("the same name with spaces around it just closes the field", async () => {
    const requests = acceptRenames();
    const app = renderEditor();
    await rename(app, " user123456789  ");

    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
    expect(requests).toEqual([]);
});

test("č typed as c plus a separate caron is sent as one letter", async () => {
    const requests = acceptRenames();
    const app = renderEditor();
    await rename(app, "Anč");

    await screen.findByText("Anč");
    expect(requests).toEqual([{ body: { username: "Anč" } }]);
});

test("a name that breaks the rules gets the rules explained, and isn't sent", async () => {
    const requests = acceptRenames();
    const app = renderEditor();
    for (const name of [
        "ab",
        "x".repeat(31),
        "a@b",
        "has space",
        "Ана",
        "  ",
    ]) {
        await rename(app, name);
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Username must be 3-30 characters long and contain only letters",
        );
        expect(screen.getByLabelText("Username")).toBeInvalid();
        await app.actions.click(screen.getByRole("button", { name: "Cancel" }));
    }
    expect(requests).toEqual([]);
});

test("fixing a rejected name clears the error and saves it", async () => {
    const requests = acceptRenames();
    const app = renderEditor();
    await rename(app, "a@b");
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    const input = screen.getByLabelText("Username");
    await app.actions.clear(input);
    await app.actions.type(input, "Ana");
    await app.actions.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Ana")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(requests).toEqual([{ body: { username: "Ana" } }]);
});
