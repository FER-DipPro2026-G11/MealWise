import express from "express";
import { getRecipes, getRecipeById } from "../repositories/recipeRepository.js";

const router = express.Router();

router.get("/", async (req, res) => {
    try {
        const recipes = await getRecipes();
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

export default router;
