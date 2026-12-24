import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import en from "../../i18n/locales/en.json";
import { renderApp, testUser } from "../../test/render";
import { handle, HttpResponse } from "../../test/server";
import { saveDraft } from "./draft";
import { newCriteria } from "./model";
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
    for (const meal of ["Breakfast", "Lunch", "Dinner"]) {
        await result.actions.click(
            form().getByRole("checkbox", { name: meal }),
        );
    }

    return { ...result, form };
}

// Moving between steps can take an animation: wait until it's done.
const waitForStep = (title) =>
    waitFor(() =>
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
            title,
        ),
    );

test("navigation validates required fields and edits return to review", async () => {
    const { actions, form } = await start();

    await actions.click(
        screen.getByRole("button", { name: "Review your criteria" }),
    );

    const summary = screen.getByRole("alert");
    expect(summary).toHaveTextContent(en.planner.errorBudget);
    // The page moves focus to the errors a frame later. Typing before that
    // would lose the keys typed after it.
    await waitFor(() => expect(summary).toHaveFocus());

    await actions.type(
        form().getByRole("textbox", { name: "Shopping budget (€)" }),
        "30,50",
    );

    expect(form().getByRole("checkbox", { name: "Breakfast" })).toBeChecked();

    await actions.click(
        screen.getByRole("button", { name: "Review your criteria" }),
    );

    await waitForStep("Review your criteria");

    await actions.click(form().getAllByRole("button", { name: "Edit" })[0]);
    await waitForStep("Preferred shop");

    await actions.click(
        form().getByRole("radio", { name: "Spar", exact: true }),
    );

    await actions.click(
        form().getByRole("button", { name: "Save and return to review" }),
    );

    await waitForStep("Review your criteria");
    expect(form().getByText("Spar")).toBeInTheDocument();

    const plans = handle("post", "/api/plans", () =>
        HttpResponse.json({
            seed: 1,
            days: [],
            recipes: [],
            shoppingList: [],
            notices: [],
        }),
    );
    await actions.click(
        form().getByRole("button", { name: "Confirm criteria" }),
    );

    // The confirmed answers go to the server, which makes the meal plan.
    await waitFor(() => expect(plans).toHaveLength(1));
    expect(plans[0].body.preferredChain).toBe("spar");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Your meal plan",
    );
});

test("preferred and excluded pickers hide opposite choices", async () => {
    const { actions, form } = await start();

    await actions.type(
        form().getByRole("textbox", { name: "Shopping budget (€)" }),
        "20",
    );
    await actions.click(form().getByRole("button", { name: "Continue" }));

    const excluded = within(
        form().getByRole("group", {
            name: "Excluded ingredients and other allergens",
        }),
    );
    const preferred = within(
        form().getByRole("group", {
            name: "Ingredients you would like to include",
        }),
    );

    await actions.type(excluded.getByRole("searchbox"), "riza");
    await actions.click(
        excluded.getByRole("button", { name: "Rice", exact: true }),
    );

    await actions.type(preferred.getByRole("searchbox"), "rice");

    expect(
        preferred.queryByRole("button", { name: "Rice", exact: true }),
    ).not.toBeInTheDocument();

    await actions.click(
        excluded.getByRole("button", { name: "Rice · Remove" }),
    );
    await actions.click(
        preferred.getByRole("button", { name: "Rice", exact: true }),
    );

    expect(
        excluded.queryByRole("button", { name: "Rice", exact: true }),
    ).not.toBeInTheDocument();

    await actions.click(
        preferred.getByRole("button", { name: "Rice · Remove" }),
    );

    expect(
        excluded.getByRole("button", { name: "Rice", exact: true }),
    ).toBeInTheDocument();
});

test("answers restore after remounting the page", async () => {
    const first = await start();

    await first.actions.type(
        first.form().getByRole("textbox", { name: "Shopping budget (€)" }),
        "42",
    );

    first.unmount();

    const next = renderApp(<Planner />, { user: testUser() });

    await next.actions.click(
        screen.getByRole("button", { name: "Budget and portions" }),
    );

    expect(
        screen.getByRole("textbox", { name: "Shopping budget (€)" }),
    ).toHaveValue("42");
});

test("ingredients used in another pantry row are hidden until released", async () => {
    const { actions, form } = await start();

    await actions.type(
        form().getByRole("textbox", { name: "Shopping budget (€)" }),
        "30",
    );
    await actions.click(form().getByRole("button", { name: "Continue" }));

    await actions.click(form().getByRole("button", { name: "Add ingredient" }));

    const first = within(
        form().getByRole("group", {
            name: "Ingredient 1",
            exact: true,
        }),
    );

    await actions.click(
        first.getByRole("button", { name: "Rice", exact: true }),
    );

    await actions.click(form().getByRole("button", { name: "Add ingredient" }));

    const second = within(
        form().getByRole("group", {
            name: "Ingredient 2",
            exact: true,
        }),
    );

    expect(
        second.queryByRole("button", { name: "Rice", exact: true }),
    ).not.toBeInTheDocument();

    await actions.type(second.getByRole("searchbox"), "riza");

    expect(
        second.queryByRole("button", { name: "Rice", exact: true }),
    ).not.toBeInTheDocument();

    await actions.click(first.getByRole("button", { name: "Rice · Remove" }));

    expect(
        second.getByRole("button", { name: "Rice", exact: true }),
    ).toBeInTheDocument();

    await actions.click(
        second.getByRole("button", { name: "Rice", exact: true }),
    );

    expect(
        first.queryByRole("button", { name: "Rice", exact: true }),
    ).not.toBeInTheDocument();

    await actions.click(
        form().getByRole("button", { name: "Remove ingredient 2" }),
    );

    expect(
        first.getByRole("button", { name: "Rice", exact: true }),
    ).toBeInTheDocument();
});

test("a conflicting saved draft is still rejected", async () => {
    const account = testUser();

    saveDraft(account.id, {
        ...newCriteria(),
        budget: "30",
        excluded: "rice",
        preferred: "riža",
    });

    const { actions } = renderApp(<Planner />, { user: account });

    await actions.click(
        screen.getByRole("button", { name: "Review your criteria" }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
        "both preferred and excluded",
    );
});

test("pantry units follow the ingredient and changes clear quantities", async () => {
    const { actions, form } = await start();

    await actions.type(
        form().getByRole("textbox", { name: "Shopping budget (€)" }),
        "30",
    );
    await actions.click(form().getByRole("button", { name: "Continue" }));
    await actions.click(form().getByRole("button", { name: "Add ingredient" }));

    const stock = within(
        form().getByRole("group", {
            name: "Ingredient 1",
            exact: true,
        }),
    );

    const quantity = stock.getByRole("textbox", {
        name: "Available quantity",
    });
    const unit = stock.getByRole("combobox", { name: "Unit" });

    expect(unit).toBeDisabled();
    expect(quantity).toBeDisabled();

    await actions.click(
        stock.getByRole("button", { name: "Milk", exact: true }),
    );

    expect([...unit.options].map((option) => option.value)).toEqual([
        "ml",
        "l",
    ]);

    await actions.type(quantity, "200");
    await actions.selectOptions(unit, "l");
    expect(quantity).toHaveValue("");

    await actions.type(quantity, "1");
    await actions.click(
        stock.getByRole("button", { name: "Pasta", exact: true }),
    );

    expect([...unit.options].map((option) => option.value)).toEqual([
        "g",
        "kg",
    ]);
    expect(unit).toHaveValue("g");
    expect(quantity).toHaveValue("");

    await actions.click(
        stock.getByRole("button", { name: "Eggs", exact: true }),
    );

    expect([...unit.options].map((option) => option.value)).toEqual(["piece"]);
});

test("an old draft with litres of pasta needs correction", async () => {
    const account = testUser();

    saveDraft(account.id, {
        ...newCriteria(),
        budget: "30",
        meals: ["breakfast", "lunch", "dinner"],
        pantry: [{ id: 1, name: "pasta", quantity: "1", unit: "l" }],
    });

    const { actions } = renderApp(<Planner />, { user: account });

    await actions.click(
        screen.getByRole("button", { name: "Food preferences" }),
    );

    const stock = within(
        screen.getByRole("group", {
            name: "Ingredient 1",
            exact: true,
        }),
    );
    const unit = stock.getByRole("combobox", { name: "Unit" });

    expect(unit).toHaveValue("l");
    expect(stock.getByRole("option", { name: /not suitable/ })).toBeDisabled();

    await actions.click(
        screen.getByRole("button", { name: "Review your criteria" }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent("suitable unit");

    await actions.selectOptions(unit, "g");

    expect(
        stock.getByRole("textbox", { name: "Available quantity" }),
    ).toHaveValue("");
});
