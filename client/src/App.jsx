import { lazy, Suspense } from "react";
import { Link, Routes, Route } from "react-router";
import { useTranslation } from "react-i18next";
import ThemeSwitcher from "./components/ThemeSwitcher";
import ErrorMessage from "./components/ErrorMessage";
import { useAuth } from "./auth/useAuth";
import RequireAuth from "./auth/RequireAuth";
import Avatar from "./components/Avatar";
import LanguageSwitcher from "./components/LanguageSwitcher";
import Planner from "./features/planner/Planner";
import Home from "./pages/Home";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Prices from "./pages/Prices";
import Profile from "./pages/Profile";
import Register from "./pages/Register";
import Recipes from "./pages/Recipes";

// Loaded when first opened: the map library is as big as the rest of the app.
const PriceMap = lazy(() => import("./pages/PriceMap"));

export default function App() {
    const { t } = useTranslation();
    const { user, connectionError, isLoading, retryConnection } = useAuth();

    // WebStorm can't find ids set in JSX: #main-content is the <main> below.
    // noinspection HtmlUnknownAnchorTarget
    return (
        <>
            <a className="skip-link" href="#main-content">
                {t("app.skipToContent")}
            </a>

            <header className="site-header">
                <Link className="wordmark" to="/">
                    MealWise<span aria-hidden="true">.</span>
                </Link>
                <nav
                    aria-label={t("nav.label")}
                    className="flex flex-wrap gap-4"
                >
                    <Link to="/prices">{t("nav.prices")}</Link>
                    <Link to="/prices/map">{t("nav.map")}</Link>
                    <Link to="/recipes">{t("nav.recipes")}</Link>
                </nav>
                <div className="header-controls flex flex-wrap items-center gap-4">
                    <LanguageSwitcher />
                    <ThemeSwitcher />
                    {user ? (
                        <Link
                            className="header-account"
                            to="/profile"
                            aria-label={t("nav.profile", {
                                username: user.username,
                            })}
                        >
                            <Avatar user={user} size={32} />
                            <span>{user.username}</span>
                        </Link>
                    ) : (
                        !isLoading && <Link to="/login">{t("nav.signIn")}</Link>
                    )}
                </div>
            </header>

            <main id="main-content" className="site-main" tabIndex={-1}>
                {isLoading && (
                    <p className="notice notice-loading" role="status">
                        {t("app.connecting")}
                    </p>
                )}

                {connectionError && !isLoading && (
                    <div className="connection-notice">
                        <ErrorMessage error={connectionError} />
                        <button
                            type="button"
                            className="button-secondary"
                            onClick={() => retryConnection()}
                        >
                            {t("common.tryAgain")}
                        </button>
                    </div>
                )}

                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/prices" element={<Prices />} />
                    <Route
                        path="/recipes"
                        element={<Recipes endpoint="/api/recipes" />}
                    />{" "}
                    <Route
                        path="/prices/map"
                        element={
                            <Suspense
                                fallback={
                                    <p role="status">{t("common.loading")}</p>
                                }
                            >
                                <PriceMap />
                            </Suspense>
                        }
                    />
                    <Route element={<RequireAuth />}>
                        <Route path="/plan" element={<Planner />} />
                        <Route path="/profile" element={<Profile />} />
                    </Route>
                    <Route path="*" element={<NotFound />} />
                    {/* Kad cete dodavati nove rute ovu ostavite zadnju -Dorotea */}
                </Routes>
            </main>

            <footer className="site-footer">
                MealWise <span aria-hidden="true">/</span> {t("app.footer")}
            </footer>
        </>
    );
}
