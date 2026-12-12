import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

function initialTheme() {
    try {
        const saved = localStorage.getItem("mealwise-theme");
        if (["light", "dark", "system"].includes(saved)) return saved;
    } catch {
        //use the system preference when storage is unavailable
    }
    return "system";
}

export default function ThemeSwitcher() {
    const { t } = useTranslation();
    const [theme, setTheme] = useState(initialTheme);

    useEffect(() => {
        const media = window.matchMedia("(prefers-color-scheme: dark)");

        function applyTheme() {
            document.documentElement.dataset.theme =
                theme === "system" ? (media.matches ? "dark" : "light") : theme;
        }

        applyTheme();

        try {
            localStorage.setItem("mealwise-theme", theme);
        } catch {
            //saving the preference is optional
        }

        media.addEventListener("change", applyTheme);
        return () => media.removeEventListener("change", applyTheme);
    }, [theme]);

    return (
        <label className="compact-control">
            <span>{t("appearance.label")}</span>
            <select
                aria-label={t("appearance.label")}
                value={theme}
                onChange={(event) => setTheme(event.target.value)}
            >
                <option value="system">{t("appearance.system")}</option>
                <option value="light">{t("appearance.light")}</option>
                <option value="dark">{t("appearance.dark")}</option>
            </select>
        </label>
    );
}
