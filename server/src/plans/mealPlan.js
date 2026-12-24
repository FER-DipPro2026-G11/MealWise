import {
    ALLERGENS,
    AT_HOME,
    BREAKFAST,
    CATEGORIES,
    HONEY,
    INGREDIENTS,
    MAIN_PROTEIN,
    MEAT,
    NOT_A_MEAL,
    PIE,
    PROTEIN,
    SAVORY_PIE,
    SIDE,
    STAPLES,
    SWEET,
    matches,
} from "./foodGroups.js";

// A meal plan from the questionnaire's answers (client:
// features/planner/model.js, toPayload) and the recipes in the database.
//
// First version: the plan follows the diet, allergens, excluded and wanted
// ingredients, dish categories and what's at home. Budget, calories and
// portions aren't checked yet, as recipes have no prices or nutrition.

export const MEAL_TYPES = ["breakfast", "lunch", "dinner"];
const CHAINS = ["kaufland", "lidl", "konzum", "plodine", "spar"];
const DIETS = ["any", "vegetarian", "vegan"];
const PREFERENCES = ["glutenFree", "lactoseFree", "highProtein"];
const UNITS = ["g", "kg", "ml", "l", "piece"];
const MAX_SEED = 2 ** 31 - 1;

const isWhole = (value, min, max) =>
    Number.isInteger(value) && value >= min && value <= max;

// The values of list, if it's an array of at most max different values out
// of allowed; otherwise null.
function choices(list, allowed, max = allowed.length) {
    if (!Array.isArray(list) || list.length > max) return null;
    if (new Set(list).size !== list.length) return null;
    return list.every((value) => allowed.includes(value)) ? [...list] : null;
}

// The answers as sent by the questionnaire (version 2), checked; null if
// anything is missing or invalid. seed (optional) picks among plans that
// fit equally well, so the same answers can give another plan.
export function readPlanRequest(body) {
    if (body?.version !== 2) return null;

    const ingredientIds = Object.keys(INGREDIENTS);
    const request = {
        preferredChain: body.preferredChain,
        budgetCents: body.budgetCents,
        days: body.days,
        portionsPerMeal: body.portionsPerMeal,
        mealTypes: choices(body.mealTypes, MEAL_TYPES),
        dietaryPattern: body.dietaryPattern,
        allergens: choices(body.allergens, Object.keys(ALLERGENS)),
        preferredCategories: choices(
            body.preferredCategories,
            Object.keys(CATEGORIES),
        ),
        preferences: choices(body.preferences, PREFERENCES),
        excludedIngredientIds: choices(
            body.excludedIngredientIds,
            ingredientIds,
            20,
        ),
        preferredIngredientIds: choices(
            body.preferredIngredientIds,
            ingredientIds,
            20,
        ),
        pantry: Array.isArray(body.pantry) ? body.pantry : null,
        seed: body.seed ?? null,
    };

    const pantryValid =
        request.pantry?.length <= 30 &&
        request.pantry.every(
            (item) =>
                ingredientIds.includes(item?.ingredientId) &&
                UNITS.includes(item.unit) &&
                typeof item.quantity === "number" &&
                item.quantity > 0 &&
                item.quantity <= 1_000_000,
        );

    const valid =
        (request.preferredChain === null ||
            CHAINS.includes(request.preferredChain)) &&
        isWhole(request.budgetCents, 1, 99_999_999) &&
        isWhole(request.days, 1, 31) &&
        isWhole(request.portionsPerMeal, 1, 20) &&
        request.mealTypes?.length > 0 &&
        DIETS.includes(request.dietaryPattern) &&
        request.allergens &&
        request.preferredCategories &&
        request.preferences &&
        request.excludedIngredientIds &&
        request.preferredIngredientIds &&
        !request.excludedIngredientIds.some((id) =>
            request.preferredIngredientIds.includes(id),
        ) &&
        pantryValid &&
        (request.seed === null || isWhole(request.seed, 0, MAX_SEED));

    return valid ? request : null;
}

// Breakfast, a main dish (for lunch or dinner) or neither (desserts,
// drinks, sides...), from the recipe's name and ingredients. Desserts,
// breads and sides are checked first: "Oatmeal Cookies" aren't a breakfast.
function dishKind(name, text) {
    const isMeal = matches(MAIN_PROTEIN, text) || matches(ALLERGENS.eggs, name);
    if (
        matches(NOT_A_MEAL, name) ||
        (matches(SIDE, name) && !isMeal) ||
        (matches(PIE, name) && !matches(SAVORY_PIE, name))
    ) {
        return null;
    }
    if (matches(BREAKFAST, name)) return "breakfast";

    const sweetCount = SWEET.filter((sweet) => matches(sweet, text)).length;
    if (sweetCount >= 3 && !matches(PROTEIN, name) && !matches(MEAT, text)) {
        return null;
    }
    return "main";
}

// A recipe from the database ({ id, name, link, ingredientNames,
// ingredientLines }) with what the plan needs to know about it.
export function describeRecipe(recipe) {
    // Hyphens as spaces: "Coffee-Cake" is a coffee cake.
    const normalize = (value) => value.toLowerCase().replaceAll("-", " ");
    const name = normalize(recipe.name);
    const text = normalize(
        [
            recipe.name,
            ...recipe.ingredientNames,
            ...recipe.ingredientLines,
        ].join(" | "),
    );
    return { ...recipe, text, kind: dishKind(name, text) };
}

// The groups a recipe may not contain, for these answers.
function avoidedGroups(request) {
    const avoided = [
        ...request.allergens.map((allergen) => ALLERGENS[allergen]),
        ...request.excludedIngredientIds.map((id) => INGREDIENTS[id]),
    ];
    if (request.preferences.includes("glutenFree")) {
        avoided.push(ALLERGENS.gluten);
    }
    if (request.preferences.includes("lactoseFree")) {
        avoided.push(ALLERGENS.milk);
    }
    if (request.dietaryPattern !== "any") {
        avoided.push(MEAT, ALLERGENS.fish, ALLERGENS.shellfish);
    }
    if (request.dietaryPattern === "vegan") {
        avoided.push(ALLERGENS.milk, ALLERGENS.eggs, HONEY);
    }
    return avoided;
}

// How well a recipe fits what the user wants: wanted ingredients count
// most, then wanted categories, then using what's at home. Main dishes with
// meat, fish, eggs or legumes get a point over side dishes like creamed corn.
function score(recipe, request) {
    const hasProtein = matches(PROTEIN, recipe.text);
    let points = recipe.kind === "main" && hasProtein ? 1 : 0;
    for (const id of request.preferredIngredientIds) {
        if (matches(INGREDIENTS[id], recipe.text)) points += 3;
    }
    for (const category of request.preferredCategories) {
        if (CATEGORIES[category](recipe.text)) points += 2;
    }
    for (const item of request.pantry) {
        if (matches(AT_HOME[item.ingredientId], recipe.text)) points += 1;
    }
    if (request.preferences.includes("highProtein") && hasProtein) {
        points += 2;
    }
    return points;
}

// A random number generator (mulberry32): the same seed gives the same
// numbers, so a plan can be made again.
export function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
}

// "green onions" -> "green onion", "tomatoes" -> "tomato": one shopping
// list item for both forms.
function singular(name) {
    return name.replace(/(o|ch|sh|x)es$/, "$1").replace(/([^s])s$/, "$1");
}

// What to buy for these recipes (a recipe twice in the plan counts twice):
// [{ name, recipeCount, atHome }], most needed first. Only ingredient
// names: recipe amounts are free text in US units, so they aren't added up.
function shoppingList(recipes, pantry) {
    const pantryGroups = pantry.map((item) => AT_HOME[item.ingredientId]);
    const items = new Map();
    for (const recipe of recipes) {
        const names = new Set(
            recipe.ingredientNames.map((name) => name.trim().toLowerCase()),
        );
        for (const name of names) {
            // Names starting with a number are whole lines the import
            // couldn't split ("1/2 tsp. salt").
            if (!name || /^\d/.test(name) || STAPLES.has(name)) continue;
            if (name.endsWith(" water")) continue; // "boiling water"
            const key = singular(name);
            const item = items.get(key) ?? {
                name,
                recipeCount: 0,
                atHome: pantryGroups.some((group) => matches(group, name)),
            };
            item.recipeCount += 1;
            items.set(key, item);
        }
    }
    return [...items.values()].sort(
        (a, b) => b.recipeCount - a.recipeCount || a.name.localeCompare(b.name),
    );
}

// The plan: { days: [{ day, meals: [{ type, recipeId }] }], recipes,
// shoppingList, notices }. recipes are described ones (describeRecipe);
// random from seededRandom. recipeId is null where no recipe fits. Each
// recipe is used once, unless there are too few (notice REPEATED_RECIPES).
export function buildPlan(recipes, request, random) {
    const avoided = avoidedGroups(request);
    const pools = { breakfast: [], main: [] };
    for (const recipe of recipes) {
        if (!pools[recipe.kind]) continue;
        if (avoided.some((group) => matches(group, recipe.text))) continue;
        pools[recipe.kind].push({ recipe, points: score(recipe, request) });
    }
    // Best fitting first; equally good ones in random order.
    for (const pool of Object.values(pools)) {
        shuffle(pool, random).sort((a, b) => b.points - a.points);
    }

    const next = { breakfast: 0, main: 0 };
    const notices = [];
    const chosen = [];
    function pick(kind) {
        const pool = pools[kind];
        if (!pool.length) return null;
        if (
            next[kind] === pool.length &&
            !notices.includes("REPEATED_RECIPES")
        ) {
            notices.push("REPEATED_RECIPES");
        }
        const { recipe } = pool[next[kind]++ % pool.length];
        chosen.push(recipe);
        return recipe.id;
    }

    const days = Array.from({ length: request.days }, (_, index) => ({
        day: index + 1,
        meals: MEAL_TYPES.filter((type) =>
            request.mealTypes.includes(type),
        ).map((type) => ({
            type,
            recipeId: pick(type === "breakfast" ? "breakfast" : "main"),
        })),
    }));

    for (const type of request.mealTypes) {
        const kind = type === "breakfast" ? "breakfast" : "main";
        if (!pools[kind].length)
            notices.push(`NO_RECIPES_${type.toUpperCase()}`);
    }

    const unique = [...new Map(chosen.map((r) => [r.id, r])).values()];
    return {
        days,
        recipes: unique,
        shoppingList: shoppingList(chosen, request.pantry),
        notices,
    };
}
