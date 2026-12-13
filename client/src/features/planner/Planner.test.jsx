import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderApp, testUser } from "../../test/render";
import Planner from "./Planner";

async function start() {
    const result = renderApp(<Planner />, { user: testUser() });
    const form = () => within(result.container.querySelector("form"));

    await result.actions.click(
        form().getByRole("radio", { name: "Lidl", exact: true }),
    );
    await result.actions.click(
        form().getByRole("button", { name: "Continue" }),
    );

    return { ...result, form };
}

test("validates budget, preserves answers and confirms without an API", async () => {
    const { actions, form } = await start();

    await actions.click(form().getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
        "Enter a shopping budget",
    );

    await actions.type(
        form().getByRole("textbox", { name: "Shopping budget (€)" }),
        "30,50",
    );

    await actions.click(form().getByRole("button", { name: "Continue" }));
    await actions.click(form().getByRole("button", { name: "Back" }));

    expect(
        form().getByRole("textbox", { name: "Shopping budget (€)" }),
    ).toHaveValue("30,50");

    await actions.click(form().getByRole("button", { name: "Continue" }));
    await actions.click(form().getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Review your criteria",
    );
    expect(form().getByText("Lidl")).toBeInTheDocument();

    await actions.click(
        form().getByRole("button", { name: "Confirm criteria" }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
        "after recipes and prices are connected",
    );

    await actions.click(screen.getByRole("button", { name: "Edit criteria" }));

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Review your criteria",
    );
});

test("blocks conflicting ingredients and invalid pantry quantities", async () => {
    const { actions, form } = await start();

    await actions.type(
        form().getByRole("textbox", { name: "Shopping budget (€)" }),
        "20",
    );
    await actions.click(form().getByRole("button", { name: "Continue" }));

    await actions.type(
        form().getByRole("textbox", {
            name: "Excluded ingredients and other allergens",
        }),
        "riža",
    );
    await actions.type(
        form().getByRole("textbox", {
            name: "Ingredients you would like to include",
        }),
        "Riža",
    );

    await actions.click(form().getByRole("button", { name: "Add ingredient" }));
    await actions.type(
        form().getByRole("textbox", { name: "Ingredient name" }),
        "Rice",
    );
    await actions.type(
        form().getByRole("textbox", { name: "Available quantity" }),
        "0",
    );

    await actions.click(form().getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
        "both preferred and excluded",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("quantity above 0");

    await actions.clear(
        form().getByRole("textbox", {
            name: "Ingredients you would like to include",
        }),
    );
    await actions.clear(
        form().getByRole("textbox", { name: "Available quantity" }),
    );
    await actions.type(
        form().getByRole("textbox", { name: "Available quantity" }),
        "200",
    );

    await actions.click(form().getByRole("button", { name: "Continue" }));
    expect(form().getByText("Rice — 200 g")).toBeInTheDocument();
});
