import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { CURRENT_USER_KEY, login } from "../api/auth";
import { useAuth } from "../auth/useAuth";
import AuthLayout from "../components/AuthLayout";
import ErrorMessage from "../components/ErrorMessage";
import GoogleSignIn from "../components/GoogleSignIn";

// Signing in with a username and password, or with Google (which also
// signs up a Google account used for the first time).
export default function Login() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const location = useLocation();
    const queryClient = useQueryClient();
    const signIn = useMutation({
        mutationFn: login,
        onSuccess: (newUser) =>
            queryClient.setQueryData(CURRENT_USER_KEY, newUser),
    });

    // Already logged in (or just logged in): go where the user was headed.
    if (user) {
        return <Navigate to={location.state?.from?.pathname ?? "/"} replace />;
    }

    function handleSubmit(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        signIn.mutate({
            username: form.get("username").trim(),
            password: form.get("password"),
        });
    }

    return (
        <AuthLayout
            title={t("login.title")}
            description={t("login.description")}
        >
            <form onSubmit={handleSubmit} aria-busy={signIn.isPending}>
                <label>
                    {t("credentials.username")}
                    <input
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        required
                    />
                </label>
                <label>
                    {t("credentials.password")}
                    <input
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                    />
                </label>
                <ErrorMessage error={signIn.error} />
                <button
                    className="button-primary"
                    type="submit"
                    disabled={signIn.isPending}
                >
                    {signIn.isPending
                        ? t("login.submitting")
                        : t("login.submit")}
                </button>
            </form>

            <p className="auth-switch">
                {t("login.noAccount")}{" "}
                <Link to="/register" state={location.state}>
                    {t("login.registerLink")}
                </Link>
            </p>

            <GoogleSignIn title={t("login.googleTitle")} text="signin_with" />
            <p className="muted auth-note">{t("login.googleNote")}</p>
        </AuthLayout>
    );
}
