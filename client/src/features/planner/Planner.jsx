import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "../../auth/useAuth";
import {
    budgetCents,
    ingredients,
    newCriteria,
    toPayload,
    validate,
} from "./model";
import { ingredientLabel, allowedUnits } from "./catalog";
import { loadDraft, saveDraft, clearDraft } from "./draft";
import IngredientPicker from "./IngredientPicker";
import "./planner.css";

const CHAINS = ["Kaufland", "Lidl", "Konzum", "Plodine", "Spar"];

function Choices({
    title,
    options,
    value,
    onChange,
    radio = false,
    shops = false,
}) {
    return (
        <fieldset className={`planner-options${shops ? " planner-shops" : ""}`}>
            <legend>{title}</legend>
            {options.map(([id, label]) => (
                <label className="planner-choice" data-choice={id} key={id}>
                    <input
                        type={radio ? "radio" : "checkbox"}
                        name={radio ? "chain" : undefined}
                        checked={radio ? value === id : value.includes(id)}
                        onChange={() => onChange(id)}
                    />
                    <span>{label}</span>
                </label>
            ))}
        </fieldset>
    );
}

function Field({ label, ...props }) {
    return (
        <label>
            {label}
            <input {...props} />
        </label>
    );
}

function Summary({ rows }) {
    return (
        <dl className="planner-summary">
            {rows.map(([label, value]) => (
                <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                </div>
            ))}
        </dl>
    );
}

export default function Planner() {
    const { user } = useAuth();
    return <PlannerForm key={user.id} userId={user.id} />;
}

function PlannerForm({ userId }) {
    const { t, i18n } = useTranslation();
    const [criteria, setCriteria] = useState(() => loadDraft(userId));
    const [draftSaved, setDraftSaved] = useState(true);
    const [editing, setEditing] = useState(false);
    const [step, setStep] = useState(0);
    const [errors, setErrors] = useState({});
    const [confirmed, setConfirmed] = useState(null);
    const [moving, setMoving] = useState(false);
    const [direction, setDirection] = useState("forward");

    const panel = useRef(null);
    const heading = useRef(null);
    const errorSummary = useRef(null);
    const busy = useRef(false);
    const animation = useRef(null);
    const alive = useRef(true);
    const rowId = useRef(criteria.pantry.length);

    useEffect(() => {
        let cancelled = false;
        const saved = saveDraft(userId, criteria);

        queueMicrotask(() => {
            if (!cancelled) setDraftSaved(saved);
        });

        return () => {
            cancelled = true;
        };
    }, [userId, criteria]);

    useEffect(() => {
        alive.current = true;

        return () => {
            alive.current = false;
            animation.current?.cancel();
        };
    }, []);

    useEffect(() => {
        heading.current?.focus({ preventScroll: true });
    }, [step, confirmed]);

    const titles = [
        t("planner.storeTitle"),
        t("planner.basicsTitle"),
        t("planner.preferencesTitle"),
        t("planner.reviewTitle"),
    ];

    const meals = [
        ["breakfast", t("planner.breakfast")],
        ["lunch", t("planner.lunch")],
        ["dinner", t("planner.dinner")],
    ];

    const diets = [
        ["any", t("planner.anyDiet")],
        ["vegetarian", t("planner.vegetarian")],
        ["vegan", t("planner.vegan")],
    ];

    const allergens = [
        ["gluten", t("planner.gluten")],
        ["milk", t("planner.milk")],
        ["eggs", t("planner.eggs")],
        ["fish", t("planner.fish")],
        ["peanuts", t("planner.peanuts")],
        ["nuts", t("planner.nuts")],
        ["soy", t("planner.soy")],
        ["sesame", t("planner.sesame")],
        ["shellfish", t("planner.shellfish")],
    ];

    const categories = [
        ["meat", t("planner.categoryMeat")],
        ["fish", t("planner.categoryFish")],
        ["pastaGrains", t("planner.categoryGrains")],
        ["vegetables", t("planner.categoryVegetables")],
        ["eggsDairy", t("planner.categoryDairy")],
    ];

    const preferences = [
        ["glutenFree", t("planner.glutenFree")],
        ["lactoseFree", t("planner.lactoseFree")],
        ["highProtein", t("planner.highProtein")],
    ];

    const units = [
        ["g", "g"],
        ["kg", "kg"],
        ["ml", "ml"],
        ["l", "l"],
        ["piece", t("planner.piece")],
    ];

    const messages = {
        budget: t("planner.errorBudget"),
        days: t("planner.errorDays"),
        portions: t("planner.errorPortions"),
        meals: t("planner.errorMeals"),
        conflict: t("planner.errorConflict"),
        ingredients: t("planner.errorIngredients"),
        pantry: t("planner.errorPantry"),
        duplicate: t("planner.errorDuplicate"),
        dietConflict: t("planner.errorDietConflict"),
    };

    const cents = budgetCents(criteria.budget);
    const budget =
        Number.isFinite(cents) && cents > 0
            ? new Intl.NumberFormat(i18n.resolvedLanguage, {
                  style: "currency",
                  currency: "EUR",
              }).format(cents / 100)
            : "—";

    const shop =
        CHAINS.find((name) => name.toLowerCase() === criteria.preferredChain) ??
        t("planner.noPreference");

    const slots = Number(criteria.days) * criteria.meals.length;
    const servings = slots * Number(criteria.portions);
    const validBasics = !Object.keys(validate(criteria, 1)).length;

    const selected = (options, values) =>
        options
            .filter(([id]) => values.includes(id))
            .map(([, label]) => label)
            .join(", ") || t("planner.notSpecified");

    const ingredientText = (value) =>
        ingredients(value)
            .map((id) => ingredientLabel(id, i18n.resolvedLanguage))
            .join(", ") || t("planner.notSpecified");

    const storageNote = draftSaved
        ? t("planner.draftSaved")
        : t("planner.draftFailed");

    function update(key, value) {
        setCriteria((current) => ({ ...current, [key]: value }));
        setErrors({});
    }

    function toggle(key, value) {
        update(
            key,
            criteria[key].includes(value)
                ? criteria[key].filter((item) => item !== value)
                : [...criteria[key], value],
        );
    }

    function updatePantry(id, key, value) {
        update(
            "pantry",
            criteria.pantry.map((row) => {
                if (row.id !== id) return row;

                if (key === "name" && value !== row.name) {
                    const nextUnits = allowedUnits(value);

                    return {
                        ...row,
                        name: value,
                        quantity: "",
                        unit: nextUnits.includes(row.unit)
                            ? row.unit
                            : (nextUnits[0] ?? ""),
                    };
                }

                if (key === "unit" && value !== row.unit) {
                    return {
                        ...row,
                        unit: value,
                        quantity: "",
                    };
                }

                return {
                    ...row,
                    [key]: value,
                };
            }),
        );
    }

    async function go(target) {
        if (busy.current || target === step) return;

        busy.current = true;
        setMoving(true);
        setDirection(target > step ? "forward" : "backward");

        try {
            if (
                !window.matchMedia("(prefers-reduced-motion: reduce)")
                    .matches &&
                panel.current?.animate
            ) {
                animation.current = panel.current.animate(
                    [
                        { transform: "translateX(0)", opacity: 1 },
                        {
                            transform: `translateX(${target > step ? "-" : ""}100%)`,
                            opacity: 0,
                        },
                    ],
                    {
                        duration: 130,
                        easing: "ease-in",
                        fill: "forwards",
                    },
                );

                await animation.current.finished;
            }
        } catch {
            // Unmounting cancels the animation.
        }

        if (!alive.current) return;

        setErrors({});
        setStep(target);
        setMoving(false);
        busy.current = false;
    }

    async function navigate(target) {
        if (moving) return;

        setConfirmed(null);
        setEditing(false);

        if (target === 3) {
            const issues = validate(criteria, 3);

            if (Object.keys(issues).length) {
                await go(Object.keys(validate(criteria, 1)).length ? 1 : 2);
                setErrors(issues);
                requestAnimationFrame(() => errorSummary.current?.focus());
                return;
            }
        }

        void go(target);
    }

    function submit(event) {
        event.preventDefault();
        if (moving) return;

        const issues = validate(criteria, step);
        setErrors(issues);

        if (Object.keys(issues).length) {
            requestAnimationFrame(() => errorSummary.current?.focus());
            return;
        }

        if (step < 3) {
            void go(editing ? 3 : step + 1);
            setEditing(false);
        } else {
            setConfirmed(toPayload(criteria));
        }
    }

    function reviewBlock(title, target, content) {
        return (
            <section className="planner-review-block">
                <div className="planner-review-heading">
                    <h2>{title}</h2>
                    <button
                        type="button"
                        onClick={() => {
                            setEditing(true);
                            void go(target);
                        }}
                    >
                        {t("planner.edit")}
                    </button>
                </div>
                {content}
            </section>
        );
    }

    function resetDraft() {
        if (!window.confirm(t("planner.clearConfirm"))) return;

        clearDraft(userId);
        setCriteria(newCriteria());
        setConfirmed(null);
        setEditing(false);
        setErrors({});
        void go(0);
    }

    return (
        <div className="planner-page">
            <Link to="/">← {t("notFound.backHome")}</Link>

            <ol className="planner-progress" aria-label={t("planner.progress")}>
                {titles.map((title, index) => (
                    <li
                        key={title}
                        aria-current={index === step ? "step" : undefined}
                    >
                        <button
                            type="button"
                            disabled={moving}
                            onClick={() => navigate(index)}
                        >
                            <span aria-hidden="true">{index + 1}</span>
                            {title}
                        </button>
                    </li>
                ))}
            </ol>

            <p className="planner-note planner-draft-note">{storageNote}</p>
            <button
                type="button"
                className="planner-clear"
                disabled={moving}
                onClick={resetDraft}
            >
                {t("planner.clearDraft")}
            </button>

            <div className="planner-layout">
                <div className="planner-viewport">
                    <section
                        key={`${step}-${Boolean(confirmed)}`}
                        ref={panel}
                        className="planner-panel"
                        data-direction={direction}
                        aria-labelledby="planner-title"
                        aria-busy={moving}
                    >
                        <p className="eyebrow">
                            {t("planner.step", {
                                current: step + 1,
                                total: 4,
                            })}
                        </p>

                        <h1 id="planner-title" ref={heading} tabIndex={-1}>
                            {confirmed ? t("planner.readyTitle") : titles[step]}
                        </h1>

                        {confirmed ? (
                            <>
                                <p role="status">
                                    {t("planner.readyDescription")}
                                </p>
                                <p className="muted">{storageNote}</p>
                                <button
                                    type="button"
                                    className="button-primary"
                                    onClick={() => setConfirmed(null)}
                                >
                                    {t("planner.editCriteria")}
                                </button>
                            </>
                        ) : (
                            <form onSubmit={submit} noValidate inert={moving}>
                                {!!Object.keys(errors).length && (
                                    <div
                                        ref={errorSummary}
                                        className="notice notice-error"
                                        role="alert"
                                        tabIndex={-1}
                                    >
                                        <p>{t("planner.checkFields")}</p>
                                        <ul>
                                            {Object.entries(errors).map(
                                                ([field, code]) => (
                                                    <li key={field}>
                                                        {messages[code]}
                                                    </li>
                                                ),
                                            )}
                                        </ul>
                                    </div>
                                )}

                                {step === 0 && (
                                    <>
                                        <p className="muted">
                                            {t("planner.storeDescription")}
                                        </p>
                                        <Choices
                                            radio
                                            shops
                                            title={titles[0]}
                                            options={[
                                                ["", t("planner.noPreference")],
                                                ...CHAINS.map((name) => [
                                                    name.toLowerCase(),
                                                    name,
                                                ]),
                                            ]}
                                            value={criteria.preferredChain}
                                            onChange={(value) =>
                                                update("preferredChain", value)
                                            }
                                        />
                                        <p className="planner-note">
                                            {t("planner.storeNote")}
                                        </p>
                                    </>
                                )}

                                {step === 1 && (
                                    <>
                                        <p className="muted">
                                            {t("planner.budgetNote")}
                                        </p>
                                        <Field
                                            label={t("planner.budget")}
                                            inputMode="decimal"
                                            value={criteria.budget}
                                            onChange={(e) =>
                                                update("budget", e.target.value)
                                            }
                                            aria-invalid={Boolean(
                                                errors.budget,
                                            )}
                                        />

                                        <div className="planner-number-grid">
                                            <Field
                                                label={t("planner.days")}
                                                type="number"
                                                min="1"
                                                max="31"
                                                step="1"
                                                value={criteria.days}
                                                onChange={(e) =>
                                                    update(
                                                        "days",
                                                        e.target.value,
                                                    )
                                                }
                                                aria-invalid={Boolean(
                                                    errors.days,
                                                )}
                                            />
                                            <Field
                                                label={t("planner.portions")}
                                                type="number"
                                                min="1"
                                                max="20"
                                                step="1"
                                                value={criteria.portions}
                                                onChange={(e) =>
                                                    update(
                                                        "portions",
                                                        e.target.value,
                                                    )
                                                }
                                                aria-invalid={Boolean(
                                                    errors.portions,
                                                )}
                                            />
                                        </div>

                                        <Choices
                                            title={t("planner.meals")}
                                            options={meals}
                                            value={criteria.meals}
                                            onChange={(value) =>
                                                toggle("meals", value)
                                            }
                                        />
                                    </>
                                )}

                                {step === 2 && (
                                    <>
                                        <label>
                                            {t("planner.diet")}
                                            <select
                                                value={criteria.diet}
                                                onChange={(e) =>
                                                    update(
                                                        "diet",
                                                        e.target.value,
                                                    )
                                                }
                                            >
                                                {diets.map(([id, label]) => (
                                                    <option value={id} key={id}>
                                                        {label}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>

                                        <Choices
                                            title={t("planner.allergens")}
                                            options={allergens}
                                            value={criteria.allergens}
                                            onChange={(value) =>
                                                toggle("allergens", value)
                                            }
                                        />
                                        <p className="planner-note">
                                            {t("planner.allergensNote")}
                                        </p>

                                        <Choices
                                            title={t("planner.categories")}
                                            options={categories}
                                            value={criteria.categories}
                                            onChange={(value) =>
                                                toggle("categories", value)
                                            }
                                        />

                                        <Choices
                                            title={t(
                                                "planner.extraPreferences",
                                            )}
                                            options={preferences}
                                            value={criteria.preferences}
                                            onChange={(value) =>
                                                toggle("preferences", value)
                                            }
                                        />

                                        <IngredientPicker
                                            label={t("planner.excluded")}
                                            value={criteria.excluded}
                                            unavailable={ingredients(
                                                criteria.preferred,
                                            )}
                                            onChange={(value) =>
                                                update("excluded", value)
                                            }
                                        />

                                        <IngredientPicker
                                            label={t("planner.preferred")}
                                            value={criteria.preferred}
                                            unavailable={ingredients(
                                                criteria.excluded,
                                            )}
                                            onChange={(value) =>
                                                update("preferred", value)
                                            }
                                        />

                                        <h2>{t("planner.pantryTitle")}</h2>
                                        <p className="muted">
                                            {t("planner.pantryDescription")}
                                        </p>
                                        <p
                                            id="planner-measurement-hint"
                                            className="planner-note"
                                        >
                                            {t("planner.measurementHint")}
                                        </p>

                                        {criteria.pantry.map((row, index) => (
                                            <fieldset
                                                className="planner-pantry-row"
                                                key={row.id}
                                            >
                                                <legend>
                                                    {t(
                                                        "planner.ingredientNumber",
                                                        { number: index + 1 },
                                                    )}
                                                </legend>

                                                <IngredientPicker
                                                    single
                                                    label={t(
                                                        "planner.ingredientName",
                                                    )}
                                                    value={row.name}
                                                    unavailable={criteria.pantry
                                                        .filter(
                                                            (item) =>
                                                                item.id !==
                                                                row.id,
                                                        )
                                                        .flatMap((item) =>
                                                            ingredients(
                                                                item.name,
                                                            ),
                                                        )}
                                                    onChange={(value) =>
                                                        updatePantry(
                                                            row.id,
                                                            "name",
                                                            value,
                                                        )
                                                    }
                                                />

                                                <Field
                                                    label={t(
                                                        "planner.quantity",
                                                    )}
                                                    inputMode="decimal"
                                                    value={row.quantity}
                                                    disabled={!row.name}
                                                    aria-describedby="planner-measurement-hint"
                                                    onChange={(e) =>
                                                        updatePantry(
                                                            row.id,
                                                            "quantity",
                                                            e.target.value,
                                                        )
                                                    }
                                                />

                                                <label>
                                                    {t("planner.unit")}

                                                    <select
                                                        value={row.unit}
                                                        disabled={!row.name}
                                                        aria-describedby="planner-measurement-hint"
                                                        aria-invalid={Boolean(
                                                            row.name &&
                                                            !allowedUnits(
                                                                row.name,
                                                            ).includes(
                                                                row.unit,
                                                            ),
                                                        )}
                                                        onChange={(e) =>
                                                            updatePantry(
                                                                row.id,
                                                                "unit",
                                                                e.target.value,
                                                            )
                                                        }
                                                    >
                                                        {!row.name && (
                                                            <option
                                                                value={row.unit}
                                                            >
                                                                {t(
                                                                    "planner.chooseIngredientFirst",
                                                                )}
                                                            </option>
                                                        )}

                                                        {row.name &&
                                                            !allowedUnits(
                                                                row.name,
                                                            ).includes(
                                                                row.unit,
                                                            ) && (
                                                                <option
                                                                    value={
                                                                        row.unit
                                                                    }
                                                                    disabled
                                                                >
                                                                    {t(
                                                                        "planner.invalidUnit",
                                                                        {
                                                                            unit:
                                                                                row.unit ||
                                                                                "—",
                                                                        },
                                                                    )}
                                                                </option>
                                                            )}

                                                        {units
                                                            .filter(([id]) =>
                                                                allowedUnits(
                                                                    row.name,
                                                                ).includes(id),
                                                            )
                                                            .map(
                                                                ([
                                                                    id,
                                                                    label,
                                                                ]) => (
                                                                    <option
                                                                        value={
                                                                            id
                                                                        }
                                                                        key={id}
                                                                    >
                                                                        {label}
                                                                    </option>
                                                                ),
                                                            )}
                                                    </select>
                                                </label>

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        update(
                                                            "pantry",
                                                            criteria.pantry.filter(
                                                                (item) =>
                                                                    item.id !==
                                                                    row.id,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    {t(
                                                        "planner.removeIngredient",
                                                        { number: index + 1 },
                                                    )}
                                                </button>
                                            </fieldset>
                                        ))}

                                        <button
                                            type="button"
                                            disabled={
                                                criteria.pantry.length >= 30
                                            }
                                            onClick={() =>
                                                update("pantry", [
                                                    ...criteria.pantry,
                                                    {
                                                        id: ++rowId.current,
                                                        name: "",
                                                        quantity: "",
                                                        unit: "",
                                                    },
                                                ])
                                            }
                                        >
                                            {t("planner.addIngredient")}
                                        </button>
                                    </>
                                )}

                                {step === 3 && (
                                    <>
                                        {reviewBlock(
                                            titles[0],
                                            0,
                                            <p>{shop}</p>,
                                        )}

                                        {reviewBlock(
                                            titles[1],
                                            1,
                                            <Summary
                                                rows={[
                                                    [
                                                        t("planner.budget"),
                                                        budget,
                                                    ],
                                                    [
                                                        t("planner.days"),
                                                        criteria.days,
                                                    ],
                                                    [
                                                        t("planner.portions"),
                                                        criteria.portions,
                                                    ],
                                                    [
                                                        t("planner.meals"),
                                                        selected(
                                                            meals,
                                                            criteria.meals,
                                                        ),
                                                    ],
                                                ]}
                                            />,
                                        )}

                                        {reviewBlock(
                                            titles[2],
                                            2,
                                            <>
                                                <Summary
                                                    rows={[
                                                        [
                                                            t("planner.diet"),
                                                            diets.find(
                                                                ([id]) =>
                                                                    id ===
                                                                    criteria.diet,
                                                            )?.[1],
                                                        ],
                                                        [
                                                            t(
                                                                "planner.allergens",
                                                            ),
                                                            selected(
                                                                allergens,
                                                                criteria.allergens,
                                                            ),
                                                        ],
                                                        [
                                                            t(
                                                                "planner.categories",
                                                            ),
                                                            selected(
                                                                categories,
                                                                criteria.categories,
                                                            ),
                                                        ],
                                                        [
                                                            t(
                                                                "planner.extraPreferences",
                                                            ),
                                                            selected(
                                                                preferences,
                                                                criteria.preferences,
                                                            ),
                                                        ],
                                                        [
                                                            t(
                                                                "planner.excluded",
                                                            ),
                                                            ingredientText(
                                                                criteria.excluded,
                                                            ),
                                                        ],
                                                        [
                                                            t(
                                                                "planner.preferred",
                                                            ),
                                                            ingredientText(
                                                                criteria.preferred,
                                                            ),
                                                        ],
                                                    ]}
                                                />

                                                <h3>
                                                    {t("planner.pantryTitle")}
                                                </h3>
                                                {criteria.pantry.length ? (
                                                    <ul>
                                                        {criteria.pantry.map(
                                                            (row) => (
                                                                <li
                                                                    key={row.id}
                                                                >
                                                                    {ingredientLabel(
                                                                        row.name,
                                                                        i18n.resolvedLanguage,
                                                                    )}
                                                                    {" — "}
                                                                    {
                                                                        row.quantity
                                                                    }{" "}
                                                                    {
                                                                        units.find(
                                                                            ([
                                                                                id,
                                                                            ]) =>
                                                                                id ===
                                                                                row.unit,
                                                                        )?.[1]
                                                                    }
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                ) : (
                                                    <p>
                                                        {t("planner.noPantry")}
                                                    </p>
                                                )}
                                            </>,
                                        )}

                                        <p className="planner-note">
                                            {storageNote}
                                        </p>
                                    </>
                                )}

                                <div className="planner-actions">
                                    {step > 0 && !editing && (
                                        <button
                                            type="button"
                                            disabled={moving}
                                            onClick={() => go(step - 1)}
                                        >
                                            {t("planner.back")}
                                        </button>
                                    )}
                                    <button
                                        type="submit"
                                        className="button-primary"
                                        disabled={moving}
                                    >
                                        {step === 3
                                            ? t("planner.confirm")
                                            : editing
                                              ? t("planner.returnReview")
                                              : t("planner.next")}
                                    </button>
                                </div>
                            </form>
                        )}
                    </section>
                </div>

                <aside
                    className="receipt planner-receipt"
                    aria-label={t("planner.receiptTitle")}
                >
                    <p className="receipt-heading">
                        {t("planner.receiptTitle")}
                    </p>
                    <Summary
                        rows={[
                            [titles[0], shop],
                            [t("planner.budget"), budget],
                            [t("planner.days"), criteria.days || "—"],
                            [t("planner.portions"), criteria.portions || "—"],
                        ]}
                    />
                    <p className="receipt-total">
                        {validBasics
                            ? t("planner.totals", { slots, servings })
                            : t("planner.completeBasics")}
                    </p>
                    <p className="planner-note">{t("planner.noPriceYet")}</p>
                </aside>
            </div>
        </div>
    );
}
