import { Link, Navigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/useAuth";
import ErrorMessage from "../components/ErrorMessage";
import GoogleSignIn from "../components/GoogleSignIn";
import AuthLayout from "../components/AuthLayout";
import PasswordField from "../components/PasswordField";

const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 30;
const MIN_PASSWORD_LENGTH = 8;

export default function Register() {
    const { t } = useTranslation();
    const { user, register, isLoading } = useAuth();

    if (user) return <Navigate to="/" replace />;

    function handleSubmit(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        register.mutate({
            username: form.get("username"),
            email: form.get("email"),
            password: form.get("password"),
        });
    }

    return (
        <AuthLayout
            title={t("auth.registerTitle")}
            description={t("design.registerDescription")}
        >
            <form onSubmit={handleSubmit} aria-busy={register.isPending}>
                <label>
                    {t("auth.username")}
                    <input
                        type="text"
                        name="username"
                        autoComplete="username"
                        autoCapitalize="none"
                        minLength={USERNAME_MIN_LENGTH}
                        maxLength={USERNAME_MAX_LENGTH}
                        pattern="[A-Za-z0-9_ČĆĐŠŽčćđšž]+"
                        aria-describedby="username-hint"
                        required
                    />
                </label>
                <small id="username-hint">
                    {t("auth.usernameHint", {
                        min: USERNAME_MIN_LENGTH,
                        max: USERNAME_MAX_LENGTH,
                    })}
                </small>
                <label>
                    {t("auth.email")}
                    <input
                        type="email"
                        name="email"
                        autoComplete="email"
                        required
                    />
                </label>
                <PasswordField
                    name="password"
                    autoComplete="new-password"
                    minLength={MIN_PASSWORD_LENGTH}
                    aria-describedby="password-hint"
                    required
                />
                <small id="password-hint">
                    {t("auth.passwordHint", { min: MIN_PASSWORD_LENGTH })}
                </small>
                <ErrorMessage error={register.error} />
                <button
                    className="button-primary"
                    type="submit"
                    disabled={register.isPending || isLoading}
                >
                    {register.isPending
                        ? t("auth.registering")
                        : t("auth.registerButton")}
                </button>
            </form>
            <GoogleSignIn />
            <p className="auth-switch">
                {t("auth.haveAccount")}{" "}
                <Link to="/login">{t("auth.loginLink")}</Link>
            </p>
        </AuthLayout>
    );
}
