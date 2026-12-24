import { screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { renderApp, testUser } from "../../test/render";
import { apiError, handle, HttpResponse } from "../../test/server";
import MealPlan from "./MealPlan";

const criteria = { version: 2, days: 1, mealTypes: ["breakfast", "dinner"] };

const plan = {
    seed: 11,
    days: [
        {
            day: 1,
            meals: [
                { type: "breakfast", recipeId: null },
                { type: "dinner", recipeId: 5 },
            ],
        },
    ],
    recipes: [
        {
            id: 5,
            name: "Lentil Soup",
            link: "www.cookbooks.com/Recipe-Details.aspx?id=5",
            ingredients: ["1 c. lentils", "2 onions"],
            steps: ["Boil everything."],
        },
    ],
    shoppingList: [
        { name: "lentils", recipeCount: 1, atHome: false },
        { name: "onions", recipeCount: 2, atHome: true },
    ],
    notices: ["NO_RECIPES_BREAKFAST"],
};

function show(onEdit = () => {}) {
    return renderApp(<MealPlan criteria={criteria} onEdit={onEdit} />, {
        user: testUser(),
    });
}

test("the plan shows each day's meals, their recipes and what to buy", async () => {
    const requests = handle("post", "/api/plans", () =>
        HttpResponse.json(plan),
    );
    const { actions } = show();

    const recipe = await screen.findByText("Lentil Soup");
    expect(requests[0].body).toEqual(criteria);
    expect(screen.getByRole("heading", { name: "Day 1" })).toBeVisible();
    expect(
        screen.getByText("No recipe fits your criteria."),
    ).toBeInTheDocument();
    expect(
        screen.getByText("No breakfast recipe fits your criteria."),
    ).toBeInTheDocument();

    await actions.click(recipe);
    expect(screen.getByText("1 c. lentils")).toBeVisible();
    expect(screen.getByText("Boil everything.")).toBeVisible();
    expect(
        screen.getByRole("link", { name: "Original recipe" }),
    ).toHaveAttribute(
        "href",
        "https://www.cookbooks.com/Recipe-Details.aspx?id=5",
    );

    const shopping = within(
        screen.getByRole("heading", { name: "Shopping list" }).parentElement,
    );
    expect(shopping.getByText("Recipes: 1")).toBeInTheDocument();
    expect(
        shopping.getByText("Recipes: 2 · you have it at home"),
    ).toBeInTheDocument();
});

test("another plan is asked for with a new seed", async () => {
    const requests = handle("post", "/api/plans", () =>
        HttpResponse.json(plan),
    );
    const { actions } = show();
    await screen.findByText("Lentil Soup");

    await actions.click(screen.getByRole("button", { name: "Another plan" }));
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1].body).toEqual({
        ...criteria,
        seed: expect.any(Number),
    });
});

test("invalid criteria show the server's error, and can be edited", async () => {
    handle("post", "/api/plans", () => apiError(400, "INVALID_PLAN_REQUEST"));
    const onEdit = vi.fn();
    const { actions } = show(onEdit);

    expect(
        await screen.findByText(
            "The meal plan criteria aren't valid. Check your answers and try again.",
        ),
    ).toBeInTheDocument();
    await actions.click(screen.getByRole("button", { name: "Edit criteria" }));
    expect(onEdit).toHaveBeenCalled();
});
