import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createSignedInUser, query, request, useTestApp } from "./helpers.js";

// POST /api/plans: a meal plan from the questionnaire's answers and the
// recipes in the database. Which recipe goes where is tested in
// mealPlan.test.js.

useTestApp();

// Adds a recipe with its ingredients ([name, line]) and steps; returns its id.
async function addRecipe(name, ingredients, steps = []) {
    const [{ id }] = await query(
        "INSERT INTO recipes (name, source, link) VALUES ($1, 'Gathered', $2) RETURNING id",
        [name, `www.cookbooks.com/Recipe-Details.aspx?id=${name.length}`],
    );
    for (const [ingredient, line] of ingredients) {
        const [{ id: ingredientId }] = await query(
            `INSERT INTO ingredients (name) VALUES ($1)
             ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
             RETURNING id`,
            [ingredient],
        );
        await query(
            "INSERT INTO recipe_ingredients (recipe_id, ingredient_id, raw_ingredient) VALUES ($1, $2, $3)",
            [id, ingredientId, line],
        );
    }
    for (const [index, instruction] of steps.entries()) {
        await query(
            "INSERT INTO recipe_steps (recipe_id, step_number, instruction) VALUES ($1, $2, $3)",
            [id, index + 1, instruction],
        );
    }
    return id;
}

const answers = {
    version: 2,
    preferredChain: "lidl",
    budgetCents: 5000,
    days: 1,
    portionsPerMeal: 2,
    mealTypes: ["breakfast", "dinner"],
    dietaryPattern: "vegetarian",
    allergens: [],
    preferredCategories: [],
    preferences: [],
    excludedIngredientIds: [],
    preferredIngredientIds: [],
    pantry: [{ ingredientId: "eggs", quantity: 6, unit: "piece" }],
};

let ids;
beforeEach(async () => {
    ids = {
        omelet: await addRecipe(
            "Cheese Omelet",
            [
                ["eggs", "3 eggs"],
                ["cheese", "1/2 c. grated cheese"],
            ],
            ["Beat the eggs.", "Fry with the cheese."],
        ),
        soup: await addRecipe(
            "Lentil Soup",
            [
                ["lentils", "1 c. lentils"],
                ["onions", "2 onions, chopped"],
            ],
            ["Boil everything for 30 minutes."],
        ),
        chicken: await addRecipe("Baked Chicken", [
            ["chicken", "1 whole chicken"],
        ]),
        cookies: await addRecipe("Sugar Cookies", [
            ["sugar", "1 c. sugar"],
            ["flour", "2 c. flour"],
        ]),
    };
});

test("a signed-in user gets a plan with recipes and a shopping list", async () => {
    const { cookie } = await createSignedInUser();
    const result = await request("POST", "/api/plans", {
        cookie,
        json: answers,
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));

    const { seed, days, recipes, shoppingList, notices } = result.body;
    assert.ok(Number.isInteger(seed));
    assert.deepEqual(days, [
        {
            day: 1,
            meals: [
                { type: "breakfast", recipeId: ids.omelet },
                { type: "dinner", recipeId: ids.soup },
            ],
        },
    ]);
    const omelet = recipes.find((recipe) => recipe.id === ids.omelet);
    assert.equal(omelet.name, "Cheese Omelet");
    assert.deepEqual(
        new Set(omelet.ingredients),
        new Set(["3 eggs", "1/2 c. grated cheese"]),
    );
    assert.deepEqual(omelet.steps, ["Beat the eggs.", "Fry with the cheese."]);
    assert.equal(recipes.length, 2);
    assert.deepEqual(
        shoppingList.find((item) => item.name === "eggs"),
        { name: "eggs", recipeCount: 1, atHome: true },
    );
    assert.deepEqual(notices, []);
});

test("the same seed gives the same plan", async () => {
    const { cookie } = await createSignedInUser();
    const send = () =>
        request("POST", "/api/plans", {
            cookie,
            json: { ...answers, dietaryPattern: "any", seed: 42 },
        });
    const first = await send();
    assert.equal(first.body.seed, 42);
    assert.deepEqual((await send()).body, first.body);
});

test("invalid answers are refused", async () => {
    const { cookie } = await createSignedInUser();
    const result = await request("POST", "/api/plans", {
        cookie,
        json: { ...answers, days: 0 },
    });
    assert.equal(result.status, 400);
    assert.equal(result.body.code, "INVALID_PLAN_REQUEST");
});

test("only signed-in users can make plans", async () => {
    const result = await request("POST", "/api/plans", { json: answers });
    assert.equal(result.status, 401);
    assert.equal(result.body.code, "NOT_AUTHENTICATED");
});
