import express from "express";
import {
    getRecipes,
    getRecipeById,
    getRecipeSteps,
} from "../repositories/recipeRepository.js";

const router = express.Router();

router.get("/", async (req, res) => {
    try {
        const { search = "", ingredient = "", tag = "" } = req.query;
        const recipes = await getRecipes({
            search: String(search),
            ingredient: String(ingredient),
            tag: String(tag),
        });
        res.json(recipes);
    } catch (error) {
        console.error("GET RECIPES ERROR:", error);
        res.status(500).json({
            code: "SERVER_ERROR",
            message: "Recipes could not be loaded",
        });
    }
});

router.get("/:id", async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                code: "INVALID_ID",
                message: "Invalid recipe ID",
            });
        }

        const recipe = await getRecipeById(id);

        if (!recipe) {
            return res.status(404).json({
                code: "NOT_FOUND",
                message: "Recipe not found",
            });
        }

        res.json(recipe);
    } catch (error) {
        console.error("GET RECIPE ERROR:", error);
        res.status(500).json({
            code: "SERVER_ERROR",
            message: "Recipe could not be loaded",
        });
    }
});

router.get("/:id/steps", async (req, res) => {
    try {
        const recipeId = Number(req.params.id);

        if (!Number.isInteger(recipeId) || recipeId <= 0) {
            return res.status(400).json({
                code: "INVALID_ID",
                message: "Invalid recipe ID",
            });
        }

        const steps = await getRecipeSteps(recipeId);
        res.json(steps);
    } catch (error) {
        console.error("GET RECIPE STEPS ERROR:", error);
        res.status(500).json({
            code: "SERVER_ERROR",
            message: "Recipe steps could not be loaded",
        });
    }
});

export default router;
