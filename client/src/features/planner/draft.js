import { newCriteria } from "./model.js";

const key = (userId) => `mealwise:planner:v2:${userId}`;

export function loadDraft(userId) {
    try {
        const raw = localStorage.getItem(key(userId));

        if (!raw || raw.length > 50000) return newCriteria();

        const saved = JSON.parse(raw);
        const defaults = newCriteria();

        if (
            saved.version !== 2 ||
            !saved.criteria ||
            typeof saved.criteria !== "object"
        ) {
            return defaults;
        }

        const value = saved.criteria;

        for (const [field, sample] of Object.entries(defaults)) {
            if (Array.isArray(sample)) {
                if (!Array.isArray(value[field]) || value[field].length > 30) {
                    return defaults;
                }

                if (
                    field !== "pantry" &&
                    value[field].some(
                        (item) => typeof item !== "string" || item.length > 80,
                    )
                ) {
                    return defaults;
                }
            } else if (
                typeof value[field] !== "string" ||
                value[field].length > 2000
            ) {
                return defaults;
            }
        }

        if (
            value.pantry.some(
                (row) =>
                    !row ||
                    typeof row.name !== "string" ||
                    row.name.length > 80 ||
                    typeof row.quantity !== "string" ||
                    row.quantity.length > 30 ||
                    !["", "g", "kg", "ml", "l", "piece"].includes(row.unit),
            )
        ) {
            return defaults;
        }

        return {
            ...defaults,
            ...Object.fromEntries(
                Object.keys(defaults).map((field) => [field, value[field]]),
            ),
            pantry: value.pantry.map((row, id) => ({ ...row, id })),
        };
    } catch {
        return newCriteria();
    }
}

export function saveDraft(userId, criteria) {
    try {
        localStorage.setItem(
            key(userId),
            JSON.stringify({ version: 2, criteria }),
        );
        return true;
    } catch {
        return false;
    }
}

export function clearDraft(userId) {
    try {
        localStorage.removeItem(key(userId));
        return true;
    } catch {
        return false;
    }
}
