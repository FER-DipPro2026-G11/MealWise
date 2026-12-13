export function newCriteria() {
    return {
        preferredChain: "",
        budget: "",
        days: "3",
        portions: "1",
        meals: ["lunch", "dinner"],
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
                .filter(Boolean),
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
                    list.length > 20 || list.some((name) => name.length > 80),
            )
        ) {
            errors.ingredients = "ingredients";
        }

        if (
            criteria.pantry.some((row) => {
                const quantity = decimal(row.quantity, 3);

                return (
                    !row.name.trim() ||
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

        const pantryKeys = criteria.pantry.map(
            (row) => `${ingredients(row.name)[0]}:${row.unit}`,
        );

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
        version: 1,
        preferredChain: criteria.preferredChain || null,
        budgetCents: budgetCents(criteria.budget),
        days: Number(criteria.days),
        portionsPerMeal: Number(criteria.portions),
        mealTypes: [...criteria.meals],
        dietaryPattern: criteria.diet,
        allergens: [...criteria.allergens],
        preferredCategories: [...criteria.categories],
        preferences: [...criteria.preferences],
        excludedIngredients: ingredients(criteria.excluded),
        preferredIngredients: ingredients(criteria.preferred),
        pantry: criteria.pantry.map((row) => ({
            name: row.name.normalize("NFC").trim(),
            quantity: decimal(row.quantity, 3),
            unit: row.unit,
        })),
    };
}
