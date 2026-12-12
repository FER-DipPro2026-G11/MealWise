import { useTranslation } from "react-i18next";

export default function AuthLayout({ title, description, children }) {
    const { t } = useTranslation();

    return (
        <div className="auth-layout grid gap-8 lg:grid-cols-2">
            <aside className="auth-intro">
                <p className="eyebrow">MealWise</p>
                <h2>{t("design.heroTitle")}</h2>
                <p className="intro-copy">{t("design.heroDescription")}</p>

                <div className="receipt">
                    <p className="receipt-heading">
                        {t("design.receiptTitle")}
                    </p>
                    <dl>
                        <div>
                            <dt>{t("design.budget")}</dt>
                            <dd>{t("design.yourChoice")}</dd>
                        </div>
                        <div>
                            <dt>{t("design.preferences")}</dt>
                            <dd>{t("design.yourTaste")}</dd>
                        </div>
                        <div>
                            <dt>{t("design.pantry")}</dt>
                            <dd>{t("design.useWhatYouHave")}</dd>
                        </div>
                    </dl>
                    <p className="receipt-total">{t("design.receiptResult")}</p>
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
