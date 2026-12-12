import { Link, Routes, Route } from "react-router";
import { useTranslation } from "react-i18next";
import ThemeSwitcher from "./components/ThemeSwitcher";
import ErrorMessage from "./components/ErrorMessage";
import { useAuth } from "./auth/useAuth";
import RequireAuth from "./auth/RequireAuth";
import LanguageSwitcher from "./components/LanguageSwitcher";
import Home from "./pages/Home";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";

export default function App() {
    const { t } = useTranslation();
    const { connectionError, isLoading, retryConnection } = useAuth();

    // WebStorm can't find ids set in JSX: #main-content is the <main> below.
    // noinspection HtmlUnknownAnchorTarget
    return (
        <>
            <a className="skip-link" href="#main-content">
                {t("design.skipToContent")}
            </a>

            <header className="site-header">
                <Link className="wordmark" to="/">
                    MealWise<span aria-hidden="true">.</span>
                </Link>
                <div className="header-controls flex flex-wrap items-center gap-4">
                    <LanguageSwitcher />
                    <ThemeSwitcher />
                </div>
            </header>

            <main id="main-content" className="site-main" tabIndex={-1}>
                {isLoading && (
                    <p className="notice notice-loading" role="status">
                        {t("design.connecting")}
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
                            {t("design.retry")}
                        </button>
                    </div>
                )}

                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/login" element={<Login />} />

                    <Route element={<RequireAuth />}>
                        {/* Rute koje zahtijevaju prijavu idu ovdje. */}
                    </Route>

                    <Route path="*" element={<NotFound />} />
                    {/* Kad cete dodavati nove rute ovu ostavite zadnju -Dorotea */}
                </Routes>
            </main>

            <footer className="site-footer">
                MealWise <span aria-hidden="true">/</span> {t("design.footer")}
            </footer>
        </>
    );
}
