import { query } from "../db/pool.js";

export async function getRecipes() {
    const { rows } = await query(`
        SELECT r.id, r.name, r.prep_minutes, r.tags,
               r.calories, r.fat_pdv, r.protein_pdv, r.carbs_pdv,
               COALESCE(
                   array_agg(i.name ORDER BY i.name)
                   FILTER (WHERE i.name IS NOT NULL),
                   '{}'
               ) AS ingredients
        FROM recipes r
        LEFT JOIN recipe_ingredients ri ON ri.recipe_id = r.id
        LEFT JOIN ingredients i ON i.id = ri.ingredient_id
        GROUP BY r.id
        ORDER BY r.id
    `);

    return rows;
}

export async function getRecipeById(id) {
    const { rows } = await query(
        `SELECT r.id, r.name, r.prep_minutes, r.tags,
                r.calories, r.fat_pdv, r.sugar_pdv,
                r.sodium_pdv, r.protein_pdv,
                r.sat_fat_pdv, r.carbs_pdv,
                COALESCE(
                    (SELECT array_agg(i.name ORDER BY i.name)
                     FROM recipe_ingredients ri
                     JOIN ingredients i ON i.id = ri.ingredient_id
                     WHERE ri.recipe_id = r.id),
                    '{}'
                ) AS ingredients
         FROM recipes r
         WHERE r.id = $1`,
        [id],
    );

    if (!rows[0]) return null;

    const { rows: steps } = await query(
        `SELECT instruction
         FROM recipe_steps
         WHERE recipe_id = $1
         ORDER BY step_number`,
        [id],
    );

    return {
        ...rows[0],
        steps: steps.map((step) => step.instruction),
    };
}
