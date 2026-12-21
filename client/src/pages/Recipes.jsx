import { useEffect, useMemo, useState } from "react";
import { fetchRecipes, fetchRecipeSteps } from "../api/recipes";

const PAGE_SIZE = 13;

const COLUMNS = [{ key: "name", label: "Recipe", align: "left" }];

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function Highlight({ text, query }) {
    if (!query) return text;

    const parts = String(text).split(
        new RegExp(`(${escapeRegExp(query)})`, "ig"),
    );

    return parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
            <mark
                key={i}
                className="bg-amber-200 text-stone-900 rounded-sm px-0.5"
            >
                {part}
            </mark>
        ) : (
            part
        ),
    );
}

function RecipeStepsModal({ recipe, onClose }) {
    const [steps, setSteps] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!recipe) return;

        const controller = new AbortController();

        async function loadSteps() {
            try {
                setLoading(true);
                setError("");
                setSteps([]);

                const data = await fetchRecipeSteps(recipe.id, {
                    signal: controller.signal,
                });

                setSteps(Array.isArray(data) ? data : []);
            } catch (err) {
                if (err.name === "AbortError") return;
                setError(err.message || "Could not load steps.");
            } finally {
                setLoading(false);
            }
        }

        loadSteps();

        return () => controller.abort();
    }, [recipe]);

    useEffect(() => {
        if (!recipe) return;
        const handleKeyDown = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [recipe, onClose]);

    if (!recipe) return null;

    const ingredientDetails = Array.isArray(recipe.ingredient_details)
        ? recipe.ingredient_details
        : [];
    const fallbackIngredients = Array.isArray(recipe.ingredients)
        ? recipe.ingredients
        : [];

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="recipe-modal-title"
            onClick={onClose}
        >
            <div
                className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-lg border border-stone-200 bg-white p-6 shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
                    <div>
                        <h2
                            id="recipe-modal-title"
                            className="font-serif text-2xl text-stone-900"
                        >
                            {recipe.name}
                        </h2>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close steps modal"
                        className="rounded border border-stone-300 px-2.5 py-1 text-sm text-stone-700 hover:bg-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                        Close
                    </button>
                </div>

                {(ingredientDetails.length > 0 ||
                    fallbackIngredients.length > 0) && (
                    <div className="mt-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                            Ingredients
                        </h3>

                        {ingredientDetails.length > 0 ? (
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-800">
                                {ingredientDetails.map((item, i) => (
                                    <li key={`${recipe.id}-ing-${i}`}>
                                        {item.raw_ingredient || item.name}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="mt-1.5 text-sm text-stone-700">
                                {fallbackIngredients.join(", ")}
                            </p>
                        )}
                    </div>
                )}

                <div className="mt-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                        Steps
                    </h3>

                    {loading && (
                        <p className="mt-2 text-sm text-stone-500">
                            Loading steps...
                        </p>
                    )}

                    {!loading && error && (
                        <p className="mt-2 text-sm text-red-700">{error}</p>
                    )}

                    {!loading && !error && steps.length > 0 && (
                        <ol className="mt-2 list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-stone-800">
                            {steps.map((step, i) => (
                                <li key={`${recipe.id}-step-${i}`}>{step}</li>
                            ))}
                        </ol>
                    )}

                    {!loading && !error && steps.length === 0 && (
                        <p className="mt-2 text-sm text-stone-500">
                            No steps available for this recipe yet.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function Recipes() {
    const [rows, setRows] = useState([]);
    const [status, setStatus] = useState("loading");
    const [error, setError] = useState("");
    const [selectedRecipe, setSelectedRecipe] = useState(null);

    const [query, setQuery] = useState("");
    const [sortDir, setSortDir] = useState("asc");
    const [page, setPage] = useState(1);

    useEffect(() => {
        const controller = new AbortController();

        async function loadRecipes() {
            try {
                setStatus("loading");
                setError("");

                const data = await fetchRecipes({
                    signal: controller.signal,
                });

                if (!Array.isArray(data)) {
                    throw new Error(
                        "The API did not return a valid list of recipes.",
                    );
                }

                setRows(data);
                setStatus("ready");
            } catch (err) {
                if (err.name === "AbortError") return;

                setError(err.message || "Unknown error.");
                setStatus("error");
            }
        }

        loadRecipes();

        return () => controller.abort();
    }, []);

    const q = query.trim().toLowerCase();

    const sorted = useMemo(() => {
        const filtered = rows.filter((recipe) => {
            if (!q) return true;

            const detailsMatch = (recipe.ingredient_details || []).some(
                (item) =>
                    `${item?.raw_ingredient || ""} ${item?.name || ""}`
                        .toLowerCase()
                        .includes(q),
            );

            return (
                (recipe.name || "").toLowerCase().includes(q) ||
                (recipe.ingredients || []).some((ingredient) =>
                    ingredient.toLowerCase().includes(q),
                ) ||
                detailsMatch
            );
        });

        const dir = sortDir === "asc" ? 1 : -1;

        return [...filtered].sort((a, b) => {
            const av = a.name || "";
            const bv = b.name || "";
            return av.localeCompare(bv) * dir;
        });
    }, [rows, q, sortDir]);

    const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const current = Math.min(page, pages);

    const visible = sorted.slice(
        (current - 1) * PAGE_SIZE,
        current * PAGE_SIZE,
    );

    function changeSort() {
        setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
        setPage(1);
    }

    function resetFilters() {
        setQuery("");
        setPage(1);
    }

    const pager = (
        <div className="flex items-center gap-3 text-sm text-stone-600">
            <button
                type="button"
                onClick={() => setPage(current - 1)}
                disabled={current <= 1}
                className="px-3 py-1.5 rounded border border-stone-300 bg-white hover:bg-stone-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
                Previous
            </button>

            <span className="tabular-nums">
                Page {current} of {pages}
            </span>

            <button
                type="button"
                onClick={() => setPage(current + 1)}
                disabled={current >= pages}
                className="px-3 py-1.5 rounded border border-stone-300 bg-white hover:bg-stone-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
                Next
            </button>
        </div>
    );

    return (
        <div className="min-h-screen bg-stone-50 text-stone-800">
            <div className="max-w-6xl mx-auto p-4 md:p-8">
                <header className="mb-5">
                    <h1 className="font-serif text-3xl text-stone-900">
                        Recipes
                    </h1>

                    <p className="mt-1 text-sm text-stone-600">
                        {status === "ready"
                            ? `${sorted.length} of ${rows.length} recipes`
                            : status === "loading"
                              ? "Loading recipes"
                              : "Recipes could not be loaded"}
                    </p>
                </header>

                <div className="flex flex-col gap-3 mb-5">
                    <label className="block">
                        <span className="sr-only">
                            Search by name or ingredient
                        </span>

                        <input
                            type="search"
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setPage(1);
                            }}
                            placeholder="Search by name or ingredient, e.g. potato"
                            className="w-full md:w-96 px-3 py-2 rounded border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                    </label>
                </div>

                {status === "error" && (
                    <div className="mb-5 p-4 rounded border border-red-300 bg-red-50 text-sm text-red-900">
                        Recipes could not be loaded. {error}
                    </div>
                )}

                <div className="overflow-x-auto rounded border border-stone-200 bg-white">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-stone-300 bg-stone-100">
                                {COLUMNS.map((col) => (
                                    <th
                                        key={col.key}
                                        scope="col"
                                        aria-sort={
                                            sortDir === "asc"
                                                ? "ascending"
                                                : "descending"
                                        }
                                        className="px-3 py-2 font-medium text-left"
                                    >
                                        <button
                                            type="button"
                                            onClick={changeSort}
                                            className="inline-flex items-center gap-1 hover:text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-600 rounded"
                                        >
                                            {col.label}

                                            <span
                                                className="text-xs text-stone-500"
                                                aria-hidden="true"
                                            >
                                                {sortDir === "asc" ? "↑" : "↓"}
                                            </span>
                                        </button>
                                    </th>
                                ))}

                                <th
                                    scope="col"
                                    className="px-3 py-2 font-medium text-left"
                                >
                                    Ingredients
                                </th>
                            </tr>
                        </thead>

                        <tbody>
                            {status === "loading" && (
                                <tr>
                                    <td
                                        colSpan={COLUMNS.length + 1}
                                        className="px-3 py-8 text-center text-stone-500"
                                    >
                                        Loading recipes...
                                    </td>
                                </tr>
                            )}

                            {status === "ready" && visible.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={COLUMNS.length + 1}
                                        className="px-3 py-8 text-center text-stone-600"
                                    >
                                        No recipes match this search. Try
                                        another ingredient.{" "}
                                        <button
                                            type="button"
                                            onClick={resetFilters}
                                            className="underline text-emerald-800 hover:text-emerald-950"
                                        >
                                            Clear search
                                        </button>
                                    </td>
                                </tr>
                            )}

                            {status === "ready" &&
                                visible.map((recipe) => {
                                    const ingredients =
                                        recipe.ingredients || [];
                                    const shown = ingredients.slice(0, 8);
                                    const extra =
                                        ingredients.length - shown.length;

                                    return (
                                        <tr
                                            key={recipe.id}
                                            onClick={() =>
                                                setSelectedRecipe(recipe)
                                            }
                                            className="border-b border-stone-200 last:border-b-0 align-top cursor-pointer hover:bg-stone-50"
                                        >
                                            <td className="px-3 py-3 min-w-56">
                                                <div className="font-serif text-base text-stone-900">
                                                    <Highlight
                                                        text={recipe.name}
                                                        query={q}
                                                    />
                                                </div>
                                            </td>

                                            <td className="px-3 py-3 text-xs leading-relaxed text-stone-600 min-w-64">
                                                {shown.map((name, i) => (
                                                    <span
                                                        key={`${recipe.id}-${name}-${i}`}
                                                    >
                                                        <Highlight
                                                            text={name}
                                                            query={q}
                                                        />
                                                        {i < shown.length - 1
                                                            ? ", "
                                                            : ""}
                                                    </span>
                                                ))}

                                                {extra > 0 && (
                                                    <span className="text-stone-400">
                                                        {" "}
                                                        and {extra} more
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                        </tbody>
                    </table>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    {pager}
                </div>

                <p className="mt-4 text-xs text-stone-500">
                    Dataset imported from RecipeNLG. Click any recipe row to
                    view exact ingredient measurements and preparation steps.
                </p>
            </div>

            <RecipeStepsModal
                recipe={selectedRecipe}
                onClose={() => setSelectedRecipe(null)}
            />
        </div>
    );
}
