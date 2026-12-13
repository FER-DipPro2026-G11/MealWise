export const CATALOG = [
    ["rice", "Rice", "Riža"],
    ["pasta", "Pasta", "Tjestenina"],
    ["oats", "Oats", "Zobene pahuljice"],
    ["eggs", "Eggs", "Jaja"],
    ["milk", "Milk", "Mlijeko"],
    ["cheese", "Cheese", "Sir"],
    ["yogurt", "Yogurt", "Jogurt"],
    ["chicken", "Chicken", "Piletina"],
    ["beef", "Beef", "Govedina"],
    ["tuna", "Tuna", "Tuna"],
    ["salmon", "Salmon", "Losos"],
    ["potato", "Potatoes", "Krumpir"],
    ["tomato", "Tomatoes", "Rajčica"],
    ["pepper", "Bell pepper", "Paprika"],
    ["onion", "Onion", "Luk"],
    ["garlic", "Garlic", "Češnjak"],
    ["carrot", "Carrots", "Mrkva"],
    ["spinach", "Spinach", "Špinat"],
    ["lentils", "Lentils", "Leća"],
    ["chickpeas", "Chickpeas", "Slanutak"],
    ["oliveOil", "Olive oil", "Maslinovo ulje"],
];

export const normalize = (value) =>
    value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function ingredientId(value) {
    const normalized = normalize(value);

    return CATALOG.find((item) =>
        item.some((alias) => normalize(alias) === normalized),
    )?.[0];
}

export function ingredientLabel(id, language) {
    const item = CATALOG.find((item) => item[0] === id);
    return item?.[language?.startsWith("hr") ? 2 : 1] ?? id;
}

function distance(a, b) {
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);

    for (let i = 1; i <= a.length; i++) {
        const row = [i];

        for (let j = 1; j <= b.length; j++) {
            row[j] = Math.min(
                row[j - 1] + 1,
                previous[j] + 1,
                previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
            );
        }

        previous = row;
    }

    return previous[b.length];
}

export function suggestions(query) {
    const search = normalize(query);

    return CATALOG.filter(
        (item) =>
            !search ||
            item.some((alias) => {
                const name = normalize(alias);

                return (
                    name.includes(search) ||
                    (search.length >= 4 && distance(search, name) <= 2)
                );
            }),
    );
}

// Practical units for the initial ingredient catalog.
export const INGREDIENT_UNITS = {
    rice: ["g", "kg"],
    pasta: ["g", "kg"],
    oats: ["g", "kg"],
    eggs: ["piece"],
    milk: ["ml", "l"],
    cheese: ["g", "kg"],
    yogurt: ["g", "kg"],
    chicken: ["g", "kg"],
    beef: ["g", "kg"],
    tuna: ["g", "kg"],
    salmon: ["g", "kg"],
    potato: ["g", "kg", "piece"],
    tomato: ["g", "kg", "piece"],
    pepper: ["g", "kg", "piece"],
    onion: ["g", "kg", "piece"],
    garlic: ["g", "kg"],
    carrot: ["g", "kg", "piece"],
    spinach: ["g", "kg"],
    lentils: ["g", "kg"],
    chickpeas: ["g", "kg"],
    oliveOil: ["ml", "l"],
};

export function allowedUnits(name) {
    return INGREDIENT_UNITS[ingredientId(name)] ?? [];
}
