import { expect, test } from "vitest";
import {
    budgetCents,
    ingredients,
    newCriteria,
    toPayload,
    validate,
} from "./model";

const valid = () => ({
    ...newCriteria(),
    budget: "30,50",
    portions: "2",
});

test("uses integer cents and rejects invalid budgets", () => {
    expect(budgetCents("30,50")).toBe(3050);
    expect(budgetCents("0.29")).toBe(29);

    for (const budget of ["", "-1", "0", "NaN", "1e2", "1.234"]) {
        expect(validate({ ...valid(), budget }, 1)).toHaveProperty("budget");
    }
});

test("requires whole days/portions and at least one meal", () => {
    expect(
        validate({ ...valid(), days: "1.5", portions: "0", meals: [] }, 1),
    ).toEqual({
        days: "days",
        portions: "portions",
        meals: "meals",
    });
});

test("normalizes lists and catches contradictory ingredients", () => {
    expect(ingredients(" Riža; RIŽA\nJaja ")).toEqual(["riža", "jaja"]);

    expect(
        validate({ ...valid(), preferred: "Riža", excluded: " riža " }, 2),
    ).toHaveProperty("ingredients", "conflict");
});

test("validates pantry quantities and duplicate entries", () => {
    const pantry = [{ name: "Riža", quantity: "0,2", unit: "kg" }];

    expect(validate({ ...valid(), pantry }, 2)).toEqual({});

    expect(
        validate(
            {
                ...valid(),
                pantry: [{ name: "Jaja", quantity: "1.5", unit: "piece" }],
            },
            2,
        ),
    ).toHaveProperty("pantry");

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

test("produces an independent normalized payload", () => {
    const criteria = {
        ...valid(),
        preferredChain: "lidl",
        pantry: [{ id: 1, name: " Riža ", quantity: "200", unit: "g" }],
    };

    const payload = toPayload(criteria);

    expect(payload).toMatchObject({
        version: 1,
        preferredChain: "lidl",
        budgetCents: 3050,
        days: 3,
        portionsPerMeal: 2,
        mealTypes: ["lunch", "dinner"],
        pantry: [{ name: "Riža", quantity: 200, unit: "g" }],
    });

    expect(payload.pantry[0]).not.toHaveProperty("id");

    criteria.meals.push("breakfast");
    expect(payload.mealTypes).toEqual(["lunch", "dinner"]);
    expect(() => toPayload(newCriteria())).toThrow();
});
