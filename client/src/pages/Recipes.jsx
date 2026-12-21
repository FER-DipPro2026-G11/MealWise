import { useEffect, useMemo, useState } from "react";
import { fetchRecipes } from "../api/recipes";

const PAGE_SIZE = 8;

const NOISE_TAGS = new Set([
    "time-to-make",
    "course",
    "preparation",
    "dietary",
    "main-ingredient",
    "cuisine",
    "occasion",
    "equipment",
    "taste-mood",
    "number-of-servings",
]);

const COLUMNS = [
    { key: "name", label: "Recipe", align: "left" },
    { key: "prep_minutes", label: "Min", align: "right" },
    { key: "calories", label: "Kcal", align: "right" },
    { key: "fat_pdv", label: "Fat", align: "left", pdv: true },
    { key: "protein_pdv", label: "Protein", align: "left", pdv: true },
    { key: "carbs_pdv", label: "Carbs", align: "left", pdv: true },
];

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

function PdvCell({ value }) {
    if (value == null) return <span className="text-stone-400">–</span>;

    const width = Math.min(100, Math.max(0, value));

    return (
        <div className="w-24">
            <div className="text-xs tabular-nums text-stone-700">
                {Math.round(value)}%
            </div>
            <div
                className="h-1 mt-1 rounded-full bg-stone-200"
                aria-hidden="true"
            >
                <div
                    className="h-1 rounded-full bg-emerald-700"
                    style={{ width: `${width}%` }}
                />
            </div>
        </div>
    );
}

export default function Recipes() {
    const [rows, setRows] = useState([]);
    const [status, setStatus] = useState("loading");
    const [error, setError] = useState("");

    const [query, setQuery] = useState("");
    const [tag, setTag] = useState("");
    const [sortKey, setSortKey] = useState("name");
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

    const topTags = useMemo(() => {
        const counts = new Map();

        rows.forEach((recipe) =>
            (recipe.tags || []).forEach((t) => {
                if (!NOISE_TAGS.has(t)) {
                    counts.set(t, (counts.get(t) || 0) + 1);
                }
            }),
        );

        return [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, 12);
    }, [rows]);

    const q = query.trim().toLowerCase();

    const sorted = useMemo(() => {
        const filtered = rows.filter((recipe) => {
            if (tag && !(recipe.tags || []).includes(tag)) return false;

            if (!q) return true;

            return (
                (recipe.name || "").toLowerCase().includes(q) ||
                (recipe.ingredients || []).some((ingredient) =>
                    ingredient.toLowerCase().includes(q),
                )
            );
        });

        const dir = sortDir === "asc" ? 1 : -1;

        return [...filtered].sort((a, b) => {
            const av = a[sortKey];
            const bv = b[sortKey];

            if (av == null && bv == null) return 0;
            if (av == null) return 1;
            if (bv == null) return -1;

            if (typeof av === "string") {
                return av.localeCompare(bv) * dir;
            }

            return (av - bv) * dir;
        });
    }, [rows, q, tag, sortKey, sortDir]);

    const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const current = Math.min(page, pages);

    const visible = sorted.slice(
        (current - 1) * PAGE_SIZE,
        current * PAGE_SIZE,
    );

    function changeSort(key) {
        if (key === sortKey) {
            setSortDir(sortDir === "asc" ? "desc" : "asc");
        } else {
            setSortKey(key);
            setSortDir(key === "name" ? "asc" : "desc");
        }

        setPage(1);
    }

    function resetFilters() {
        setQuery("");
        setTag("");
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

                    {topTags.length > 0 && (
                        <div
                            className="flex flex-wrap gap-2"
                            role="group"
                            aria-label="Filter by tag"
                        >
                            {topTags.map(([name, count]) => {
                                const active = name === tag;

                                return (
                                    <button
                                        key={name}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => {
                                            setTag(active ? "" : name);
                                            setPage(1);
                                        }}
                                        className={
                                            "px-3 py-1 rounded-full text-sm border focus:outline-none focus:ring-2 focus:ring-emerald-600 " +
                                            (active
                                                ? "bg-emerald-800 border-emerald-800 text-white"
                                                : "bg-white border-stone-300 text-stone-700 hover:bg-stone-100")
                                        }
                                    >
                                        {name}{" "}
                                        <span className="opacity-60 tabular-nums">
                                            {count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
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
                                {COLUMNS.map((col) => {
                                    const active = col.key === sortKey;

                                    return (
                                        <th
                                            key={col.key}
                                            scope="col"
                                            aria-sort={
                                                active
                                                    ? sortDir === "asc"
                                                        ? "ascending"
                                                        : "descending"
                                                    : "none"
                                            }
                                            className={
                                                "px-3 py-2 font-medium " +
                                                (col.align === "right"
                                                    ? "text-right"
                                                    : "text-left")
                                            }
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    changeSort(col.key)
                                                }
                                                title={
                                                    col.pdv
                                                        ? "Percent daily value per serving"
                                                        : undefined
                                                }
                                                className="inline-flex items-center gap-1 hover:text-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-600 rounded"
                                            >
                                                {col.label}

                                                <span
                                                    className="text-xs text-stone-500"
                                                    aria-hidden="true"
                                                >
                                                    {active
                                                        ? sortDir === "asc"
                                                            ? "↑"
                                                            : "↓"
                                                        : ""}
                                                </span>
                                            </button>
                                        </th>
                                    );
                                })}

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
                                        another ingredient or clear the tag.{" "}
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

                                    const tags = (recipe.tags || [])
                                        .filter((t) => !NOISE_TAGS.has(t))
                                        .slice(0, 4);

                                    return (
                                        <tr
                                            key={recipe.id}
                                            className="border-b border-stone-200 last:border-b-0 align-top hover:bg-stone-50"
                                        >
                                            <td className="px-3 py-3 min-w-56">
                                                <div className="font-serif text-base text-stone-900">
                                                    <Highlight
                                                        text={recipe.name}
                                                        query={q}
                                                    />
                                                </div>

                                                {tags.length > 0 && (
                                                    <div className="mt-0.5 text-xs text-stone-500">
                                                        {tags.join(", ")}
                                                    </div>
                                                )}
                                            </td>

                                            <td className="px-3 py-3 text-right tabular-nums">
                                                {recipe.prep_minutes ?? "–"}
                                            </td>

                                            <td className="px-3 py-3 text-right tabular-nums">
                                                {recipe.calories == null
                                                    ? "–"
                                                    : Math.round(
                                                          recipe.calories,
                                                      )}
                                            </td>

                                            <td className="px-3 py-3">
                                                <PdvCell
                                                    value={recipe.fat_pdv}
                                                />
                                            </td>

                                            <td className="px-3 py-3">
                                                <PdvCell
                                                    value={recipe.protein_pdv}
                                                />
                                            </td>

                                            <td className="px-3 py-3">
                                                <PdvCell
                                                    value={recipe.carbs_pdv}
                                                />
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
                    Fat, protein, and carbs are percent daily value per serving,
                    not grams. Calories are kcal per serving.
                </p>
            </div>
        </div>
    );
}
