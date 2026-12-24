import { query } from "../db/pool.js";

export async function getRecipes({
    search = "",
    ingredient = "",
    tag = "",
} = {}) {
    const conditions = [];
    const params = [];

    if (search.trim()) {
        params.push(`%${search.trim()}%`);
        conditions.push(`r.name ILIKE $${params.length}`);
    }

    if (tag.trim()) {
        params.push(tag.trim());
        conditions.push(`$${params.length} = ANY(r.tags)`);
    }

    if (ingredient.trim()) {
        params.push(`%${ingredient.trim().toLowerCase()}%`);
        conditions.push(`
            EXISTS (
                SELECT 1
                FROM recipe_ingredients ri_f
                JOIN ingredients i_f ON i_f.id = ri_f.ingredient_id
                WHERE ri_f.recipe_id = r.id
                  AND (i_f.name ILIKE $${params.length} OR ri_f.raw_ingredient ILIKE $${params.length})
            )
        `);
    }

    const whereSql = conditions.length
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    const { rows } = await query(
        `
        SELECT r.id,
               r.name,
               r.tags,
               r.source,
               r.link,
               COALESCE(
                   array_agg(DISTINCT i.name) FILTER (WHERE i.name IS NOT NULL),
                   '{}'
               ) AS ingredients,
               COALESCE(
                   json_agg(
                       DISTINCT jsonb_build_object(
                           'name', i.name,
                           'raw_ingredient', ri.raw_ingredient
                       )
                   ) FILTER (WHERE i.id IS NOT NULL),
                   '[]'::json
               ) AS ingredient_details
        FROM recipes r
        LEFT JOIN recipe_ingredients ri ON ri.recipe_id = r.id
        LEFT JOIN ingredients i ON i.id = ri.ingredient_id
        ${whereSql}
        GROUP BY r.id
        ORDER BY r.id ASC
        `,
        params,
    );

    return rows;
}

export async function getRecipeById(id) {
    const recipeId = Number(id);
    if (!Number.isInteger(recipeId) || recipeId <= 0) return null;

    const { rows } = await query(
        `
        SELECT r.id,
               r.name,
               r.tags,
               r.source,
               r.link,
               COALESCE(
                   (SELECT array_agg(DISTINCT i.name ORDER BY i.name)
                    FROM recipe_ingredients ri
                    JOIN ingredients i ON i.id = ri.ingredient_id
                    WHERE ri.recipe_id = r.id),
                   '{}'
               ) AS ingredients,
               COALESCE(
                   (SELECT json_agg(
                        json_build_object(
                            'name', i.name,
                            'raw_ingredient', ri.raw_ingredient
                        )
                        ORDER BY i.name
                    )
                    FROM recipe_ingredients ri
                    JOIN ingredients i ON i.id = ri.ingredient_id
                    WHERE ri.recipe_id = r.id),
                   '[]'::json
               ) AS ingredient_details
        FROM recipes r
        WHERE r.id = $1
        `,
        [recipeId],
    );

    if (!rows[0]) return null;

    const steps = await getRecipeSteps(recipeId);
    return { ...rows[0], steps };
}

export async function getRecipeSteps(recipeId) {
    const { rows } = await query(
        `
        SELECT step_number, instruction
        FROM recipe_steps
        WHERE recipe_id = $1
        ORDER BY step_number ASC
        `,
        [recipeId],
    );

    return rows.map((row) => row.instruction);
}

// Every recipe with its ingredients, for making meal plans:
// [{ id, name, link, ingredientNames, ingredientLines }].
export async function getRecipesForPlanning() {
    const { rows } = await query(`
        SELECT r.id,
               r.name,
               r.link,
               COALESCE(
                   array_agg(i.name) FILTER (WHERE i.name IS NOT NULL),
                   '{}'
               ) AS "ingredientNames",
               COALESCE(
                   array_agg(ri.raw_ingredient)
                       FILTER (WHERE ri.raw_ingredient IS NOT NULL),
                   '{}'
               ) AS "ingredientLines"
        FROM recipes r
        LEFT JOIN recipe_ingredients ri ON ri.recipe_id = r.id
        LEFT JOIN ingredients i ON i.id = ri.ingredient_id
        GROUP BY r.id
        ORDER BY r.id
    `);
    return rows;
}

// The steps of these recipes: Map of recipe id -> [instruction, ...].
export async function getStepsForRecipes(recipeIds) {
    const { rows } = await query(
        `
        SELECT recipe_id, instruction
        FROM recipe_steps
        WHERE recipe_id = ANY($1)
        ORDER BY recipe_id, step_number
        `,
        [recipeIds],
    );
    const steps = new Map(recipeIds.map((id) => [id, []]));
    for (const row of rows) steps.get(row.recipe_id).push(row.instruction);
    return steps;
}
