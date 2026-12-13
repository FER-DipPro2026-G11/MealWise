import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { ingredientLabel, suggestions } from "./catalog";
import { ingredients } from "./model";

export default function IngredientPicker({
    label,
    value,
    onChange,
    single = false,
    unavailable = [],
}) {
    const { t, i18n } = useTranslation();
    const id = useId();
    const [query, setQuery] = useState("");

    const selected = ingredients(value);
    const options = suggestions(query).filter(
        ([id]) => !selected.includes(id) && !unavailable.includes(id),
    );

    return (
        <fieldset className="ingredient-picker">
            <legend>{label}</legend>

            <div className="ingredient-tags">
                {selected.map((item) => (
                    <button
                        type="button"
                        key={item}
                        onClick={() =>
                            onChange(
                                selected
                                    .filter((value) => value !== item)
                                    .join(","),
                            )
                        }
                    >
                        {ingredientLabel(item, i18n.resolvedLanguage)}
                        {" · "}
                        {t("planner.removeChoice")}
                    </button>
                ))}
            </div>

            <label htmlFor={id}>{t("planner.searchIngredient")}</label>
            <input
                id={id}
                type="search"
                value={query}
                maxLength={80}
                onChange={(event) => setQuery(event.target.value)}
                aria-describedby={`${id}-hint`}
            />

            <p id={`${id}-hint`} className="planner-note">
                {t("planner.listHint")}
            </p>

            <div
                className="ingredient-results"
                role="group"
                aria-label={t("planner.suggestions")}
            >
                {options.map(([item]) => (
                    <button
                        type="button"
                        key={item}
                        disabled={!single && selected.length >= 20}
                        onClick={() => {
                            onChange(
                                single ? item : [...selected, item].join(","),
                            );
                            setQuery("");
                        }}
                    >
                        {ingredientLabel(item, i18n.resolvedLanguage)}
                    </button>
                ))}
            </div>

            {!options.length && (
                <p className="planner-note">{t("planner.noIngredients")}</p>
            )}
        </fieldset>
    );
}
