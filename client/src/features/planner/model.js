import { ingredientId, allowedUnits } from "./catalog.js";

export function newCriteria() {
    return {
        preferredChain: "",
        budget: "",
        days: "3",
        portions: "1",
        meals: [],
        diet: "any",
        allergens: [],
        categories: [],
        preferences: [],
        excluded: "",
        preferred: "",
        pantry: [],
    };
}

export function ingredients(text) {
    return [
        ...new Set(
            text
                .split(/[,;\n]/)
                .map((item) =>
                    item
                        .normalize("NFC")
                        .trim()
                        .replace(/\s+/g, " ")
                        .toLocaleLowerCase("hr"),
                )
                .filter(Boolean)
                .map((name) => ingredientId(name) ?? name),
        ),
    ];
}

function decimal(text, places) {
    const value = String(text).trim().replace(",", ".");

    if (!new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`).test(value)) {
        return NaN;
    }

    return Number(value);
}

export function budgetCents(text) {
    return Math.round(decimal(text, 2) * 100);
}

function whole(text, max) {
    return (
        /^\d+$/.test(String(text)) && Number(text) >= 1 && Number(text) <= max
    );
}

export function validate(criteria, step) {
    const errors = {};

    const allowed = {
        preferredChain: ["", "kaufland", "lidl", "konzum", "plodine", "spar"],
        diet: ["any", "vegetarian", "vegan"],
        meals: ["breakfast", "lunch", "dinner"],
        allergens: [
            "gluten",
            "milk",
            "eggs",
            "fish",
            "peanuts",
            "nuts",
            "soy",
            "sesame",
            "shellfish",
        ],
        categories: ["meat", "fish", "pastaGrains", "vegetables", "eggsDairy"],
        preferences: ["glutenFree", "lactoseFree", "highProtein"],
    };

    if (
        step === 3 &&
        Object.entries(allowed).some(([key, options]) =>
            (Array.isArray(criteria[key])
                ? criteria[key]
                : [criteria[key]]
            ).some((value) => !options.includes(value)),
        )
    ) {
        errors.ingredients = "ingredients";
    }

    if (step === 1 || step === 3) {
        const cents = budgetCents(criteria.budget);

        if (!Number.isSafeInteger(cents) || cents < 1 || cents > 99999999) {
            errors.budget = "budget";
        }

        if (!whole(criteria.days, 31)) errors.days = "days";
        if (!whole(criteria.portions, 20)) errors.portions = "portions";
        if (!criteria.meals.length) errors.meals = "meals";
    }

    if (step === 2 || step === 3) {
        const incompatibleCategories = [
            "meat",
            "fish",
            ...(criteria.diet === "vegan" ? ["eggsDairy"] : []),
        ];

        if (
            criteria.diet !== "any" &&
            criteria.categories.some((value) =>
                incompatibleCategories.includes(value),
            )
        ) {
            errors.categories = "dietConflict";
        }

        const excluded = ingredients(criteria.excluded);
        const preferred = ingredients(criteria.preferred);

        if (excluded.some((name) => preferred.includes(name))) {
            errors.ingredients = "conflict";
        }

        if (
            [excluded, preferred].some(
                (list) =>
                    list.length > 20 ||
                    list.some((name) => !ingredientId(name)),
            )
        ) {
            errors.ingredients = "ingredients";
        }

        if (
            criteria.pantry.some((row) => {
                const quantity = decimal(row.quantity, 3);

                return (
                    !ingredientId(row.name) ||
                    !allowedUnits(row.name).includes(row.unit) ||
                    row.name.trim().length > 80 ||
                    !Number.isFinite(quantity) ||
                    quantity <= 0 ||
                    quantity > 1000000 ||
                    (row.unit === "piece" && !Number.isInteger(quantity))
                );
            })
        ) {
            errors.pantry = "pantry";
        }

        const pantryKeys = criteria.pantry
            .map((row) => ingredientId(row.name))
            .filter(Boolean);

        if (new Set(pantryKeys).size !== pantryKeys.length) {
            errors.pantry = "duplicate";
        }
    }

    return errors;
}

// A versioned boundary for the future API.
// No request or database write yet.
export function toPayload(criteria) {
    if (Object.keys(validate(criteria, 3)).length) {
        throw new Error("Invalid planning criteria");
    }

    return {
        version: 2,
        preferredChain: criteria.preferredChain || null,
        budgetCents: budgetCents(criteria.budget),
        days: Number(criteria.days),
        portionsPerMeal: Number(criteria.portions),
        mealTypes: [...criteria.meals],
        dietaryPattern: criteria.diet,
        allergens: [...criteria.allergens],
        preferredCategories: [...criteria.categories],
        preferences: [...criteria.preferences],
        excludedIngredientIds: ingredients(criteria.excluded),
        preferredIngredientIds: ingredients(criteria.preferred),
        pantry: criteria.pantry.map((row) => ({
            ingredientId: ingredientId(row.name),
            quantity: decimal(row.quantity, 3),
            unit: row.unit,
        })),
    };
}
