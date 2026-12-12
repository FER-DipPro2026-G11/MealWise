import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderApp, testUser } from "../test/render";
import { apiError, handle, HttpResponse } from "../test/server";
import AvatarEditor from "./AvatarEditor";

const AVATAR_URL = "/api/users/1/avatar";

const picture = (size = 100) =>
    new File([new Uint8Array(size)], "me.png", { type: "image/png" });

// The file input is hidden behind the upload button, as in the browser.
const fileInput = (container) => container.querySelector('input[type="file"]');

test("without a picture: the username's first letter and an upload button", () => {
    renderApp(<AvatarEditor />, { user: testUser({ username: "ana" }) });
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
        screen.getByRole("button", { name: "Upload picture" }),
    ).toBeInTheDocument();
    expect(
        screen.queryByRole("button", { name: "Remove picture" }),
    ).not.toBeInTheDocument();
});

test("uploading a picture shows it, and offers to change or remove it", async () => {
    const requests = handle("put", "/api/users/me/avatar", () =>
        HttpResponse.json({
            user: testUser({ avatarUrl: `${AVATAR_URL}?v=2` }),
        }),
    );
    const { actions, container } = renderApp(<AvatarEditor />, {
        user: testUser(),
    });
    await actions.upload(fileInput(container), picture());

    const image = await screen.findByRole("img", { name: "Profile picture" });
    expect(image).toHaveAttribute("src", `${AVATAR_URL}?v=2`);
    expect(requests[0].body.type).toBe("image/png");
    expect(
        screen.getByRole("button", { name: "Change picture" }),
    ).toBeInTheDocument();
    expect(
        screen.getByRole("button", { name: "Remove picture" }),
    ).toBeInTheDocument();
});

test("a picture over 20 MB is refused without uploading it", async () => {
    const requests = handle("put", "/api/users/me/avatar", () =>
        HttpResponse.json({ user: testUser() }),
    );
    const { actions, container } = renderApp(<AvatarEditor />, {
        user: testUser(),
    });
    await actions.upload(fileInput(container), picture(20 * 1024 * 1024 + 1));

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "The image is too large. The maximum is 20 MB.",
    );
    expect(requests).toEqual([]);
});

test("a file the server can't use shows why", async () => {
    handle("put", "/api/users/me/avatar", () => apiError(400, "INVALID_IMAGE"));
    const { actions, container } = renderApp(<AvatarEditor />, {
        user: testUser(),
    });
    await actions.upload(fileInput(container), picture());

    expect(await screen.findByRole("alert")).toHaveTextContent(
        "This file isn't a supported image.",
    );
});

test("removing the picture goes back to the first letter", async () => {
    handle("delete", "/api/users/me/avatar", () =>
        HttpResponse.json({
            user: testUser({ username: "ana", avatarUrl: null }),
        }),
    );
    const { actions } = renderApp(<AvatarEditor />, {
        user: testUser({ username: "ana", avatarUrl: AVATAR_URL }),
    });
    expect(screen.getByRole("img", { name: "Profile picture" })).toBeVisible();
    await actions.click(screen.getByRole("button", { name: "Remove picture" }));

    expect(await screen.findByText("A")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
