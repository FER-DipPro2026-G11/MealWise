import { randomInt } from "node:crypto";
import express from "express";
import { requireAuth } from "../middleware/auth.js";
import {
    buildPlan,
    describeRecipe,
    readPlanRequest,
    seededRandom,
} from "../plans/mealPlan.js";
import {
    getRecipesForPlanning,
    getStepsForRecipes,
} from "../repositories/recipeRepository.js";
import { sendError } from "../utils/apiError.js";

const router = express.Router();

// Body: the questionnaire's answers (see readPlanRequest), optionally with
// a seed for another plan for the same answers. Responds with { seed, days,
// recipes, shoppingList, notices }; recipes have their ingredient lines and
// steps. Nothing is saved.
router.post("/", requireAuth, async (req, res) => {
    const request = readPlanRequest(req.body);
    if (!request) {
        return sendError(
            res,
            400,
            "INVALID_PLAN_REQUEST",
            "Invalid meal plan criteria",
        );
    }

    const seed = request.seed ?? randomInt(2 ** 31 - 1);
    const recipes = (await getRecipesForPlanning()).map(describeRecipe);
    const plan = buildPlan(recipes, request, seededRandom(seed));
    const steps = await getStepsForRecipes(plan.recipes.map((r) => r.id));

    res.json({
        seed,
        days: plan.days,
        recipes: plan.recipes.map((recipe) => ({
            id: recipe.id,
            name: recipe.name,
            link: recipe.link,
            ingredients: recipe.ingredientLines,
            steps: steps.get(recipe.id),
        })),
        shoppingList: plan.shoppingList,
        notices: plan.notices,
    });
});

export default router;
