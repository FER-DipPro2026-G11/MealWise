import assert from "node:assert/strict";
import { test } from "node:test";
import {
    buildPlan,
    describeRecipe,
    readPlanRequest,
    seededRandom,
} from "../src/plans/mealPlan.js";

// Making a meal plan from the questionnaire's answers (plans/mealPlan.js),
// without the database. The recipes are like the RecipeNLG ones we have.

let nextId = 1;
function recipe(name, ingredients) {
    return describeRecipe({
        id: nextId++,
        name,
        link: null,
        ingredientNames: ingredients.map(([name]) => name),
        ingredientLines: ingredients.map(([name, line]) => line ?? name),
    });
}

const omelet = recipe("Ham Cheese Oven Omelet", [
    ["beef", "1 (3 oz.) pkg. smoked, sliced ham, torn into small pieces"],
    ["cheddar cheese", "1 c. Cheddar cheese"],
    ["eggs", "8 eggs"],
    ["milk", "1 c. milk"],
]);
const pancakes = recipe("Oatmeal Pancakes", [
    ["oats", "1 c. rolled oats"],
    ["flour", "1/2 c. flour"],
    ["buttermilk", "1 c. buttermilk"],
]);
const chickenSoup = recipe("Homemade Chicken Noodle Soup", [
    ["chicken", "Chicken, cooked and deboned"],
    ["noodles", "1 pkg. spaghetti noodles"],
    ["carrots", "2 carrots"],
    ["onion", "1 medium onion, chopped"],
]);
const beanSoup = recipe("Navy Bean Soup", [
    ["navy beans", "2 (16 oz.) cans navy beans"],
    ["carrots", "2 carrots, diced"],
    ["potatoes", "2 medium potatoes"],
    ["salt", "1 Tbsp. salt"],
]);
const lentilStew = recipe("Lentil Stew", [
    ["lentils", "1 c. lentils"],
    ["boiling water", "2 c. boiling water"],
    ["tomatoes", "1 can tomatoes"],
    ["onions", "2 onions"],
]);
const tunaCasserole = recipe("Tuna Noodle Casserole", [
    ["tuna", "1 can tuna"],
    ["noodles", "2 c. noodles"],
    ["cream of mushroom soup", "1 can cream of mushroom soup"],
]);
const meatSauce = recipe("Spaghetti With Meat Sauce", [
    ["ground beef", "1 lb. ground beef"],
    ["spaghetti", "1 lb. spaghetti"],
    ["tomato sauce", "1 can tomato sauce"],
]);
const cake = recipe("Tomato Soup Cake", [
    ["flour", "3 c. flour"],
    ["sugar", "1 1/2 c. sugar"],
    ["tomato soup", "1 can tomato soup"],
]);
const bbqSauce = recipe("Barbecue Sauce", [
    ["ketchup", "1 c. ketchup"],
    ["vinegar", "1/4 c. vinegar"],
    ["brown sugar", "2 Tbsp. brown sugar"],
]);
const pecanPie = recipe("Pecan Pie", [
    ["pecans", "1 c. pecans"],
    ["corn syrup", "1 c. corn syrup"],
    ["eggs", "3 eggs"],
]);
const potPie = recipe("Chicken Pot Pie", [
    ["chicken", "2 c. cooked chicken"],
    ["mixed vegetables", "1 pkg. frozen mixed vegetables"],
    ["pie crust", "2 pie crusts"],
]);
const jelloSalad = recipe("Cherry Fluff Salad", [
    ["cherry pie filling", "1 can cherry pie filling"],
    ["cool whip", "1 (8 oz.) container Cool Whip"],
    ["sweetened condensed milk", "1 can sweetened condensed milk"],
    ["marshmallows", "2 c. miniature marshmallows"],
]);

// Real recipes from our data that were sorted wrong at first.
const oatmealCookies = recipe("Oatmeal Cookies", [
    ["brown sugar", "1 c. packed brown sugar"],
    ["eggs", "2 eggs, beaten"],
    ["oatmeal", "3 c. quick oatmeal"],
]);
const oatmealBread = recipe("Oatmeal Bread", [
    ["flour", "4 c. flour"],
    ["boiling water", "2 c. boiling water"],
    ["oatmeal", "2 c. uncooked oatmeal"],
]);
const stuffing = recipe("Turkey Stuffing", [
    ["ground chuck", "1 lb. ground chuck"],
    ["bread croutons", "1 1/2 pkg. bread croutons"],
    ["eggs", "2 to 3 eggs"],
]);
const coffeeCake = recipe("Rhubarb Coffee-Cake", [
    ["rhubarb", "2 c. rhubarb"],
    ["butter", "1/2 c. butter"],
    ["sugar", "1 c. sugar"],
    ["flour", "2 c. flour"],
]);

// More kinds of dishes from our data, by name and main ingredients.
const kinds = {
    breakfast: [
        ["Oatmeal Pecan Coffee Cake", ["oats", "brown sugar", "pecans"]],
        ["Breakfast Casserole", ["sausage", "eggs", "bread"]],
    ],
    main: [
        ["Chicken In Wine", ["chicken", "white wine", "mushrooms"]],
        ["Salsa Chicken", ["chicken breasts", "salsa"]],
        ["Chinese Chicken Salad", ["chicken breasts", "lettuce"]],
        ["Egg Salad", ["eggs", "mayonnaise", "celery"]],
        ["Three Bean Salad", ["kidney beans", "green beans", "vinegar"]],
        ["Chicken And Dumplings", ["chicken", "flour", "milk"]],
        ["Fish And Chips", ["cod", "potatoes", "flour"]],
        ["Barbecued Spareribs", ["spareribs", "ketchup"]],
        ["Cabbage Rolls", ["hamburger", "cabbage", "rice"]],
    ],
    other: [
        ["Crisp Oatmeal Cookies", ["oats", "brown sugar", "eggs"]],
        ["Oatmeal Pie(Cheap Pecan Pie)", ["oatmeal", "eggs", "syrup"]],
        ["Wholesome Oatmeal Biscuits", ["oats", "eggs", "flour"]],
        ["Oatmeal Bread", ["oatmeal", "flour", "nut meats"]],
        ["Broccoli Salad", ["broccoli", "raisins", "mayonnaise"]],
        ["24 Hour Salad", ["lettuce", "bacon bits", "peas"]],
        ["Strawberry Salad", ["strawberry jell-o", "bananas"]],
        ["Punch Bowl Fruit Salad", ["bananas", "grapes", "apples"]],
        ["Cornbread Dressing", ["cornbread", "eggs", "celery"]],
        ["Mulled Wine", ["red wine", "cinnamon", "oranges"]],
        ["Shortbread", ["butter", "flour", "sugar"]],
        ["Peanut Butter Balls", ["peanut butter", "powdered sugar"]],
        ["Guacamole", ["avocados", "lemon juice"]],
        ["Deviled Eggs", ["eggs", "mayonnaise", "mustard"]],
        ["Taco Salad Chip Dip", ["ground beef", "cream cheese"]],
        ["Pickled Beets", ["beets", "vinegar", "sugar"]],
    ],
};

const recipes = [
    omelet,
    pancakes,
    chickenSoup,
    beanSoup,
    lentilStew,
    tunaCasserole,
    meatSauce,
    cake,
    bbqSauce,
    pecanPie,
    potPie,
    jelloSalad,
    oatmealCookies,
    oatmealBread,
    stuffing,
    coffeeCake,
];

// Answers as the questionnaire sends them, with any field replaced.
function answers(fields) {
    return {
        version: 2,
        preferredChain: null,
        budgetCents: 5000,
        days: 2,
        portionsPerMeal: 1,
        mealTypes: ["lunch", "dinner"],
        dietaryPattern: "any",
        allergens: [],
        preferredCategories: [],
        preferences: [],
        excludedIngredientIds: [],
        preferredIngredientIds: [],
        pantry: [],
        ...fields,
    };
}

function plan(fields, seed = 1) {
    const request = readPlanRequest(answers(fields));
    assert.ok(request, "the answers should be valid");
    return buildPlan(recipes, request, seededRandom(seed));
}

const planned = (result) =>
    result.days.flatMap((day) =>
        day.meals.map(
            (meal) => recipes.find((r) => r.id === meal.recipeId)?.name,
        ),
    );

test("recipes are sorted into breakfasts, main dishes and the rest", () => {
    for (const breakfast of [omelet, pancakes, coffeeCake]) {
        assert.equal(breakfast.kind, "breakfast", breakfast.name);
    }
    for (const main of [
        chickenSoup,
        beanSoup,
        lentilStew,
        tunaCasserole,
        meatSauce,
        potPie,
    ]) {
        assert.equal(main.kind, "main", main.name);
    }
    for (const other of [
        cake,
        bbqSauce,
        pecanPie,
        jelloSalad,
        oatmealCookies,
        oatmealBread,
        stuffing,
    ]) {
        assert.equal(other.kind, null, other.name);
    }
});

test("more dishes from our data are sorted right", () => {
    for (const [kind, dishes] of Object.entries(kinds)) {
        for (const [name, ingredients] of dishes) {
            const dish = recipe(
                name,
                ingredients.map((ingredient) => [ingredient]),
            );
            assert.equal(dish.kind ?? "other", kind, name);
        }
    }
});

test("a celery rib or nut meats aren't meat", () => {
    const soup = recipe("Celery Soup", [
        ["celery", "1 rib celery"],
        ["nut meats", "1/2 c. nut meats"],
    ]);
    const request = readPlanRequest(
        answers({
            days: 1,
            mealTypes: ["lunch"],
            dietaryPattern: "vegetarian",
        }),
    );
    const result = buildPlan([soup], request, seededRandom(1));
    assert.equal(result.days[0].meals[0].recipeId, soup.id);
});

test("every chosen meal gets a recipe of its kind, each used once", () => {
    const result = plan({ days: 2, mealTypes: ["breakfast", "dinner"] });
    assert.deepEqual(
        result.days.map((day) => day.meals.map((meal) => meal.type)),
        [
            ["breakfast", "dinner"],
            ["breakfast", "dinner"],
        ],
    );
    const names = planned(result);
    const breakfasts = [omelet.name, pancakes.name, coffeeCake.name];
    assert.ok(breakfasts.includes(names[0]) && breakfasts.includes(names[2]));
    assert.equal(new Set(names).size, 4);
    assert.deepEqual(result.notices, []);
});

test("a vegetarian plan has no meat or fish, even if only the line says so", () => {
    const names = planned(
        plan({
            days: 3,
            mealTypes: ["breakfast", "lunch", "dinner"],
            dietaryPattern: "vegetarian",
        }),
    );
    // The omelet's ingredient is named "beef" but its line says ham.
    for (const meat of [
        omelet,
        chickenSoup,
        tunaCasserole,
        meatSauce,
        potPie,
    ]) {
        assert.ok(!names.includes(meat.name), meat.name);
    }
    assert.ok(names.includes(beanSoup.name));
    assert.ok(names.includes(lentilStew.name));
});

test("allergens and excluded ingredients are left out", () => {
    const names = planned(
        plan({
            days: 2,
            allergens: ["gluten"],
            excludedIngredientIds: ["carrot"],
        }),
    );
    assert.deepEqual(new Set(names), new Set([lentilStew.name]));
});

test("wanted ingredients come first", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
        const names = planned(
            plan({ days: 1, preferredIngredientIds: ["lentils"] }, seed),
        );
        assert.equal(names[0], lentilStew.name);
    }
});

test("too few recipes are repeated, with a notice", () => {
    const result = plan({ days: 3, allergens: ["gluten"] });
    assert.deepEqual(
        new Set(planned(result)),
        new Set([beanSoup.name, lentilStew.name]),
    );
    assert.deepEqual(result.notices, ["REPEATED_RECIPES"]);
});

test("a meal without any fitting recipe stays empty, with a notice", () => {
    const result = plan({
        days: 1,
        mealTypes: ["breakfast", "lunch"],
        dietaryPattern: "vegan",
    });
    assert.equal(result.days[0].meals[0].recipeId, null);
    assert.deepEqual(result.notices, ["NO_RECIPES_BREAKFAST"]);
});

test("the same seed gives the same plan", () => {
    const fields = { days: 3 };
    assert.deepEqual(plan(fields, 7), plan(fields, 7));
});

test("the shopping list has each ingredient once, and marks what's at home", () => {
    const result = plan({
        days: 1,
        mealTypes: ["lunch", "dinner"],
        allergens: ["gluten", "milk"],
        pantry: [{ ingredientId: "carrot", quantity: 2, unit: "piece" }],
    });
    // Bean soup and lentil stew: carrots from one, onions from the other;
    // salt and water are left out.
    const list = Object.fromEntries(
        result.shoppingList.map((item) => [item.name, item]),
    );
    assert.equal(list.salt, undefined);
    assert.equal(list["boiling water"], undefined);
    assert.deepEqual(list.carrots, {
        name: "carrots",
        recipeCount: 1,
        atHome: true,
    });
    assert.equal(list.lentils.atHome, false);
});

test("egg roll wrappers and chicken broth aren't eggs and chicken at home", () => {
    const eggRolls = recipe("Egg Rolls", [
        ["egg roll", "egg roll skins"],
        ["chicken broth", "1 can chicken broth"],
        ["eggs", "2 eggs"],
        ["chicken", "2 c. cooked chicken"],
    ]);
    const request = readPlanRequest(
        answers({
            days: 1,
            mealTypes: ["lunch"],
            pantry: [
                { ingredientId: "eggs", quantity: 6, unit: "piece" },
                { ingredientId: "chicken", quantity: 500, unit: "g" },
            ],
        }),
    );
    const { shoppingList } = buildPlan([eggRolls], request, seededRandom(1));
    const atHome = Object.fromEntries(
        shoppingList.map((item) => [item.name, item.atHome]),
    );
    assert.deepEqual(atHome, {
        "egg roll": false,
        "chicken broth": false,
        eggs: true,
        chicken: true,
    });
});

test("invalid answers are rejected", () => {
    const invalid = [
        { version: 1 },
        { days: 0 },
        { days: 32 },
        { days: "3" },
        { mealTypes: [] },
        { mealTypes: ["brunch"] },
        { mealTypes: ["lunch", "lunch"] },
        { dietaryPattern: "keto" },
        { allergens: ["cats"] },
        { budgetCents: 0 },
        { preferredChain: "tommy" },
        { excludedIngredientIds: ["rice"], preferredIngredientIds: ["rice"] },
        { pantry: [{ ingredientId: "rice", quantity: -1, unit: "g" }] },
        { pantry: [{ ingredientId: "caviar", quantity: 1, unit: "g" }] },
        { seed: -1 },
    ];
    for (const fields of invalid) {
        assert.equal(
            readPlanRequest(answers(fields)),
            null,
            JSON.stringify(fields),
        );
    }
    assert.equal(readPlanRequest(null), null);
    assert.ok(readPlanRequest(answers({ preferredChain: "lidl", seed: 5 })));
});
