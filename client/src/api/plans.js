import { api } from "./client";

// A meal plan for the questionnaire's answers (toPayload in
// features/planner/model.js). With a seed, another plan for the same
// answers; the server sends back the seed it used.
export function createMealPlan(criteria, seed) {
    return api("/plans", {
        method: "POST",
        body: seed === undefined ? criteria : { ...criteria, seed },
    });
}
