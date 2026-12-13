import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/useAuth";
import ErrorMessage from "../components/ErrorMessage";
import AvatarEditor from "../components/AvatarEditor";
import UsernameEditor from "../components/UsernameEditor";

export default function Home() {
    const { t } = useTranslation();
    const { user, isLoading, logout } = useAuth();

    return (
        <div className="home-layout grid gap-8 lg:grid-cols-2">
            <section className="home-intro">
                <p className="eyebrow">{t("intro.eyebrow")}</p>
                <h1>{t("intro.title")}</h1>
                <p className="intro-copy">{t("intro.description")}</p>

                {!user && !isLoading && (
                    <div className="home-actions flex flex-wrap gap-3">
                        <Link className="button-primary" to="/login">
                            {t("home.signIn")}
                        </Link>
                    </div>
                )}

                {user && (
                    <div className="home-actions">
                        <Link className="button-primary" to="/plan">
                            {t("planner.open")}
                        </Link>
                    </div>
                )}

                <div className="purpose-list">
                    <p>
                        <strong>{t("intro.budget")}</strong>
                        <span>{t("intro.budgetDescription")}</span>
                    </p>
                    <p>
                        <strong>{t("intro.preferences")}</strong>
                        <span>{t("intro.preferencesDescription")}</span>
                    </p>
                    <p>
                        <strong>{t("intro.pantry")}</strong>
                        <span>{t("intro.pantryDescription")}</span>
                    </p>
                </div>
            </section>

            {user ? (
                <section
                    className="account-card receipt"
                    aria-labelledby="account-title"
                >
                    <h2 id="account-title">{t("account.title")}</h2>

                    <AvatarEditor />

                    <UsernameEditor />
                    <p className="muted account-email">{user.email}</p>

                    <div className="receipt-total">
                        <button
                            className="button-secondary"
                            onClick={() => logout.mutate()}
                            disabled={logout.isPending}
                        >
                            {t("account.logout")}
                        </button>
                        <ErrorMessage error={logout.error} />
                    </div>
                </section>
            ) : (
                <aside className="welcome-card receipt">
                    <p className="receipt-heading">{t("intro.planTitle")}</p>
                    <h2>{t("home.welcomeTitle")}</h2>
                    <p>{t("home.welcomeDescription")}</p>
                    <div className="receipt-total">{t("intro.planResult")}</div>
                </aside>
            )}
        </div>
    );
}
