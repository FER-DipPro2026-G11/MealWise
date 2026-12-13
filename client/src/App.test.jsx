import { screen } from "@testing-library/react";
import { delay } from "msw";
import { expect, test } from "vitest";
import App from "./App";
import { renderApp, testUser } from "./test/render";
import { handle, http, HttpResponse, server } from "./test/server";

// The whole app as it starts: it first asks the server who is signed in.

test("on start, it shows it's connecting, then the page for whoever is signed in", async () => {
    handle("get", "/api/users/me", async () => {
        await delay(50);
        return HttpResponse.json({ user: testUser({ username: "ana" }) });
    });
    renderApp(<App />);

    expect(screen.getByRole("status")).toHaveTextContent(
        "Connecting to MealWise...",
    );
    expect(
        await screen.findByRole("heading", { name: "Your account" }),
    ).toBeInTheDocument();
    expect(screen.getByText("ana")).toBeInTheDocument();
});

test("if the server can't be reached, it says so and can try again", async () => {
    server.use(http.get("/api/users/me", () => HttpResponse.error()));
    const { actions } = renderApp(<App />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "We could not connect to MealWise.",
    );
    // The server is back.
    handle("get", "/api/users/me", () =>
        HttpResponse.json({ user: testUser() }),
    );
    await actions.click(screen.getByRole("button", { name: "Try again" }));

    expect(
        await screen.findByRole("heading", { name: "Your account" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("an unknown address shows a not-found page with a way home", async () => {
    const { actions } = renderApp(<App />, {
        route: "/no-such-page",
        user: null,
    });
    expect(
        screen.getByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();

    await actions.click(screen.getByRole("link", { name: "Back to home" }));
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
});

test("a skip link leads keyboard users straight to the content", () => {
    renderApp(<App />, { user: null });
    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(skip).toHaveAttribute("href", "#main-content");
    expect(document.getElementById("main-content").tagName).toBe("MAIN");
});
