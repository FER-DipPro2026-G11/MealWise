import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { createMealPlan } from "../../api/plans";
import ErrorMessage from "../../components/ErrorMessage";

const MAX_SEED = 2 ** 31 - 1;

// The meal plan for confirmed answers (toPayload in model.js): the meals of
// each day with their recipes, and what to buy. "Another plan" asks for a
// different one for the same answers.
export default function MealPlan({ criteria, onEdit }) {
    const { t } = useTranslation();
    const [seed, setSeed] = useState(undefined);
    const plan = useQuery({
        queryKey: ["mealPlan", criteria, seed ?? null],
        queryFn: () => createMealPlan(criteria, seed),
        staleTime: Infinity,
    });

    return (
        <div className="meal-plan">
            <p className="notice notice-info">{t("mealPlan.limitations")}</p>

            {plan.isPending && (
                <p className="notice notice-loading" role="status">
                    {t("mealPlan.loading")}
                </p>
            )}
            {plan.isError && <ErrorMessage error={plan.error} />}
            {plan.data && <PlanDays plan={plan.data} />}

            <div className="planner-actions">
                <button type="button" onClick={onEdit}>
                    {t("planner.editCriteria")}
                </button>
                <button
                    type="button"
                    className="button-primary"
                    disabled={plan.isFetching}
                    onClick={() =>
                        setSeed(Math.floor(Math.random() * MAX_SEED))
                    }
                >
                    {t("mealPlan.another")}
                </button>
            </div>
        </div>
    );
}

function PlanDays({ plan }) {
    const { t } = useTranslation();
    const recipes = new Map(plan.recipes.map((recipe) => [recipe.id, recipe]));
    const mealNames = {
        breakfast: t("planner.breakfast"),
        lunch: t("planner.lunch"),
        dinner: t("planner.dinner"),
    };
    const notices = {
        REPEATED_RECIPES: t("mealPlan.repeated"),
        NO_RECIPES_BREAKFAST: t("mealPlan.noBreakfast"),
        NO_RECIPES_LUNCH: t("mealPlan.noLunch"),
        NO_RECIPES_DINNER: t("mealPlan.noDinner"),
    };

    return (
        <>
            {plan.notices.map((code) => (
                <p key={code} className="notice notice-info" role="status">
                    {notices[code] ?? code}
                </p>
            ))}

            <ol className="meal-plan-days">
                {plan.days.map(({ day, meals }) => (
                    <li key={day}>
                        <h2>{t("mealPlan.day", { day })}</h2>
                        <ul>
                            {meals.map(({ type, recipeId }) => (
                                <li key={type} className="meal-plan-meal">
                                    <span className="meal-plan-type">
                                        {mealNames[type]}
                                    </span>
                                    {recipeId === null ? (
                                        <span className="muted">
                                            {t("mealPlan.noRecipe")}
                                        </span>
                                    ) : (
                                        <Recipe
                                            recipe={recipes.get(recipeId)}
                                        />
                                    )}
                                </li>
                            ))}
                        </ul>
                    </li>
                ))}
            </ol>

            <section className="meal-plan-shopping">
                <h2>{t("mealPlan.shoppingTitle")}</h2>
                <p className="muted">{t("mealPlan.shoppingNote")}</p>
                <ul>
                    {plan.shoppingList.map((item) => (
                        <li key={item.name}>
                            <span>{item.name}</span>
                            <span className="muted">
                                {t("mealPlan.recipeCount", {
                                    count: item.recipeCount,
                                })}
                                {item.atHome && ` · ${t("mealPlan.atHome")}`}
                            </span>
                        </li>
                    ))}
                </ul>
            </section>
        </>
    );
}

function Recipe({ recipe }) {
    const { t } = useTranslation();
    // Links in the data have no protocol: "www.cookbooks.com/...".
    const link = recipe.link?.replace(/^(?!https?:\/\/)/, "https://");

    return (
        <details className="meal-plan-recipe">
            <summary>{recipe.name}</summary>
            <h3>{t("mealPlan.ingredients")}</h3>
            <ul>
                {recipe.ingredients.map((line, index) => (
                    <li key={index}>{line}</li>
                ))}
            </ul>
            {recipe.steps.length > 0 && (
                <>
                    <h3>{t("mealPlan.steps")}</h3>
                    <ol>
                        {recipe.steps.map((step, index) => (
                            <li key={index}>{step}</li>
                        ))}
                    </ol>
                </>
            )}
            {link && (
                <a href={link} target="_blank" rel="noreferrer">
                    {t("mealPlan.source")}
                </a>
            )}
        </details>
    );
}
