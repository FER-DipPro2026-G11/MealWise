import { expect, test } from "vitest";
import {
    budgetCents,
    ingredients,
    newCriteria,
    toPayload,
    validate,
} from "./model";
import { suggestions } from "./catalog";
import { loadDraft, saveDraft } from "./draft";

const valid = () => ({
    ...newCriteria(),
    meals: ["breakfast", "lunch", "dinner"],
    budget: "30,50",
    portions: "2",
});

test("no meals are selected by default and basic values are required", () => {
    expect(newCriteria().meals).toEqual([]);

    expect(
        validate({ ...valid(), days: "1.5", portions: "0", meals: [] }, 1),
    ).toEqual({ days: "days", portions: "portions", meals: "meals" });

    for (const budget of ["", "-1", "0", "NaN", "1e2", "1.234"]) {
        expect(validate({ ...valid(), budget }, 1)).toHaveProperty("budget");
    }

    expect(budgetCents("30,50")).toBe(3050);
});

test("English and Croatian names use the same ingredient ID", () => {
    expect(ingredients("Rice;riža; RIZA")).toEqual(["rice"]);

    expect(
        validate({ ...valid(), excluded: "riza", preferred: "rice" }, 2),
    ).toHaveProperty("ingredients", "conflict");

    expect(suggestions("ricce").map(([id]) => id)).toContain("rice");

    expect(validate({ ...valid(), preferred: "ricce" }, 2)).toHaveProperty(
        "ingredients",
        "ingredients",
    );
});

test("pantry validates ingredients, units, quantities and duplicates", () => {
    const pantry = [{ name: "rice", quantity: "0,2", unit: "kg" }];

    expect(validate({ ...valid(), pantry }, 2)).toEqual({});

    for (const row of [
        { name: "eggs", quantity: "1.5", unit: "piece" },
        { name: "rice", quantity: "2", unit: "invalid" },
        { name: "ricce", quantity: "2", unit: "g" },
    ]) {
        expect(validate({ ...valid(), pantry: [row] }, 2)).toHaveProperty(
            "pantry",
        );
    }

    expect(
        validate(
            {
                ...valid(),
                pantry: [
                    ...pantry,
                    { name: "riža", quantity: "1", unit: "kg" },
                ],
            },
            2,
        ),
    ).toHaveProperty("pantry", "duplicate");
});

test("payload uses stable IDs and an independent snapshot", () => {
    const criteria = {
        ...valid(),
        pantry: [{ id: 1, name: "riža", quantity: "200", unit: "g" }],
    };

    const payload = toPayload(criteria);

    expect(payload).toMatchObject({
        version: 2,
        budgetCents: 3050,
        pantry: [{ ingredientId: "rice", quantity: 200, unit: "g" }],
    });

    criteria.meals.pop();
    expect(payload.mealTypes).toHaveLength(3);
    expect(() => toPayload(newCriteria())).toThrow();
});

test("drafts are separate per account and damaged storage is handled", () => {
    saveDraft(1, valid());

    expect(loadDraft(1).budget).toBe("30,50");
    expect(loadDraft(2).budget).toBe("");

    localStorage.setItem(
        "mealwise:planner:v2:1",
        '{"version":2,"criteria":{"pantry":[null]}}',
    );

    expect(loadDraft(1)).toEqual(newCriteria());
});

test("an incomplete pantry row is retained in the draft", () => {
    saveDraft(3, {
        ...valid(),
        pantry: [{ id: 5, name: "", quantity: "", unit: "g" }],
    });

    expect(loadDraft(3).budget).toBe("30,50");
    expect(loadDraft(3).pantry).toEqual([
        { id: 0, name: "", quantity: "", unit: "g" },
    ]);
    expect(validate(loadDraft(3), 3)).toHaveProperty("pantry");
});

test("pantry rejects duplicate ingredients across languages and units", () => {
    const criteria = {
        ...valid(),
        pantry: [
            { name: "rice", quantity: "1", unit: "kg" },
            { name: "riža", quantity: "200", unit: "g" },
        ],
    };

    expect(validate(criteria, 3)).toHaveProperty("pantry", "duplicate");
    expect(() => toPayload(criteria)).toThrow("Invalid planning criteria");
});

test("pantry validates units for each ingredient", () => {
    for (const [name, unit] of [
        ["pasta", "l"],
        ["rice", "ml"],
        ["eggs", "g"],
        ["milk", "kg"],
    ]) {
        const criteria = {
            ...valid(),
            pantry: [{ name, quantity: "1", unit }],
        };

        expect(validate(criteria, 3)).toHaveProperty("pantry");
        expect(() => toPayload(criteria)).toThrow("Invalid planning criteria");
    }

    for (const [name, unit] of [
        ["riža", "kg"],
        ["pasta", "g"],
        ["milk", "l"],
        ["oliveOil", "ml"],
        ["eggs", "piece"],
        ["tomato", "piece"],
    ]) {
        expect(
            validate(
                {
                    ...valid(),
                    pantry: [{ name, quantity: "1", unit }],
                },
                3,
            ),
        ).toEqual({});
    }
});

test("an unfinished pantry row can be restored without a unit", () => {
    saveDraft(4, {
        ...valid(),
        pantry: [{ id: 1, name: "", quantity: "", unit: "" }],
    });

    expect(loadDraft(4).budget).toBe("30,50");
    expect(loadDraft(4).pantry[0].unit).toBe("");
});
