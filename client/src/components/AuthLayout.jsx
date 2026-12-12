import { useTranslation } from "react-i18next";

export default function AuthLayout({ title, description, children }) {
    const { t } = useTranslation();

    return (
        <div className="auth-layout grid gap-8 lg:grid-cols-2">
            <aside className="auth-intro">
                <p className="eyebrow">MealWise</p>
                <h2>{t("intro.title")}</h2>
                <p className="intro-copy">{t("intro.description")}</p>

                <div className="receipt">
                    <p className="receipt-heading">{t("intro.planTitle")}</p>
                    <dl>
                        <div>
                            <dt>{t("intro.budget")}</dt>
                            <dd>{t("intro.budgetNote")}</dd>
                        </div>
                        <div>
                            <dt>{t("intro.preferences")}</dt>
                            <dd>{t("intro.preferencesNote")}</dd>
                        </div>
                        <div>
                            <dt>{t("intro.pantry")}</dt>
                            <dd>{t("intro.pantryNote")}</dd>
                        </div>
                    </dl>
                    <p className="receipt-total">{t("intro.planResult")}</p>
                </div>
            </aside>

            <section className="auth-card" aria-labelledby="auth-title">
                <h1 id="auth-title">{title}</h1>
                <p className="muted auth-description">{description}</p>
                {children}
            </section>
        </div>
    );
}
