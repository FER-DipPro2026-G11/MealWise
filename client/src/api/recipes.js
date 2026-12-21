import { api } from "./client";

export function fetchRecipes({ limit, signal } = {}) {
    const params = new URLSearchParams(limit ? { limit } : {});
    return api(`/recipes?${params}`, { signal });
}

export function fetchRecipe(id, { signal } = {}) {
    return api(`/recipes/${id}`, { signal });
}
