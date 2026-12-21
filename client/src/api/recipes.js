import { api } from "./client";

export function fetchRecipes({ limit, signal } = {}) {
    const params = new URLSearchParams(limit ? { limit } : {});
    return api(`/recipes?${params}`, { signal });
}

export function fetchRecipe(id, { signal } = {}) {
    return api(`/recipes/${id}`, { signal });
}

export async function fetchRecipeSteps(recipeId, { signal } = {}) {
    const res = await fetch(`/api/recipes/${recipeId}/steps`, { signal });

    if (!res.ok) {
        throw new Error("Could not load recipe steps.");
    }

    return res.json();
}
