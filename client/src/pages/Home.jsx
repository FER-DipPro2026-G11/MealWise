import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/useAuth";
import ErrorMessage from "../components/ErrorMessage";
import AvatarEditor from "../components/AvatarEditor";
import GoogleSignIn from "../components/GoogleSignIn";

export default function Home() {
    const { t } = useTranslation();
    const { user, isLoading, logout } = useAuth();

    return (
        <div className="home-layout grid gap-8 lg:grid-cols-2">
            <section className="home-intro">
                <p className="eyebrow">{t("design.homeEyebrow")}</p>
                <h1>{t("design.heroTitle")}</h1>
                <p className="intro-copy">{t("design.heroDescription")}</p>

                {!user && !isLoading && (
                    <div className="home-actions flex flex-wrap gap-3">
                        <Link className="button-primary" to="/register">
                            {t("auth.registerLink")}
                        </Link>
                        <Link className="button-secondary" to="/login">
                            {t("auth.loginLink")}
                        </Link>
                    </div>
                )}

                <div className="purpose-list">
                    <p>
                        <strong>{t("design.budget")}</strong>
                        <span>{t("design.budgetDescription")}</span>
                    </p>
                    <p>
                        <strong>{t("design.preferences")}</strong>
                        <span>{t("design.preferencesDescription")}</span>
                    </p>
                    <p>
                        <strong>{t("design.pantry")}</strong>
                        <span>{t("design.pantryDescription")}</span>
                    </p>
                </div>
            </section>

            {user ? (
                <section
                    className="account-card receipt"
                    aria-labelledby="account-title"
                >
                    <h2 id="account-title">{t("design.accountTitle")}</h2>

                    <AvatarEditor />

                    <p className="account-username">{user.username}</p>
                    <p className="muted account-email">{user.email}</p>

                    <GoogleSignIn link />

                    <div className="receipt-total">
                        <button
                            className="button-secondary"
                            onClick={() => logout.mutate()}
                            disabled={logout.isPending}
                        >
                            {t("home.logout")}
                        </button>
                        <ErrorMessage error={logout.error} />
                    </div>
                </section>
            ) : (
                <aside className="welcome-card receipt">
                    <p className="receipt-heading">
                        {t("design.receiptTitle")}
                    </p>
                    <h2>{t("design.welcomeTitle")}</h2>
                    <p>{t("design.welcomeDescription")}</p>
                    <div className="receipt-total">
                        {t("design.receiptResult")}
                    </div>
                </aside>
            )}
        </div>
    );
}
