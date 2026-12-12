import { Link, Navigate, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/useAuth";
import ErrorMessage from "../components/ErrorMessage";
import GoogleSignIn from "../components/GoogleSignIn";
import AuthLayout from "../components/AuthLayout";
import PasswordField from "../components/PasswordField";

export default function Login() {
    const { t } = useTranslation();
    const { user, login, isLoading } = useAuth();
    const location = useLocation();

    // Already logged in (or just logged in): go where the user was headed.
    if (user) {
        return <Navigate to={location.state?.from?.pathname ?? "/"} replace />;
    }

    function handleSubmit(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        login.mutate({
            login: form.get("login"),
            password: form.get("password"),
        });
    }

    return (
        <AuthLayout
            title={t("auth.loginTitle")}
            description={t("design.loginDescription")}
        >
            <form onSubmit={handleSubmit} aria-busy={login.isPending}>
                <label>
                    {t("auth.usernameOrEmail")}
                    <input
                        type="text"
                        name="login"
                        autoComplete="username"
                        autoCapitalize="none"
                        required
                    />
                </label>
                <PasswordField
                    name="password"
                    autoComplete="current-password"
                    required
                />
                <ErrorMessage error={login.error} />
                <button
                    className="button-primary"
                    type="submit"
                    disabled={login.isPending || isLoading}
                >
                    {login.isPending
                        ? t("auth.loggingIn")
                        : t("auth.loginButton")}
                </button>
            </form>
            <p className="form-hint">{t("auth.googleAccountHint")}</p>
            <GoogleSignIn />
            <p className="auth-switch">
                {t("auth.noAccount")}{" "}
                <Link to="/register">{t("auth.registerLink")}</Link>
            </p>
        </AuthLayout>
    );
}
