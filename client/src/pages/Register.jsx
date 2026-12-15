import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { CURRENT_USER_KEY, register } from "../api/auth";
import {
    INVALID_USERNAME,
    PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
    USERNAME_MAX_LENGTH,
    USERNAME_MIN_LENGTH,
    cleanUsername,
    isValidUsername,
    newPasswordError,
} from "../auth/credentials";
import { useAuth } from "../auth/useAuth";
import AuthLayout from "../components/AuthLayout";
import ErrorMessage from "../components/ErrorMessage";
import GoogleSignIn from "../components/GoogleSignIn";

// Signing up with a username and password (no email), or with Google.
export default function Register() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const location = useLocation();
    const queryClient = useQueryClient();
    // Rejected here, before sending.
    const [invalid, setInvalid] = useState(null);
    const signUp = useMutation({
        mutationFn: register,
        onSuccess: (newUser) =>
            queryClient.setQueryData(CURRENT_USER_KEY, newUser),
    });

    if (user) {
        return <Navigate to={location.state?.from?.pathname ?? "/"} replace />;
    }

    function handleSubmit(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const username = cleanUsername(form.get("username"));
        const password = form.get("password");
        const error = isValidUsername(username)
            ? newPasswordError(password, form.get("repeatPassword"))
            : INVALID_USERNAME;
        signUp.reset();
        setInvalid(error);
        if (!error) signUp.mutate({ username, password });
    }

    const error = invalid ?? signUp.error;
    const usernameRejected = ["INVALID_USERNAME", "USERNAME_TAKEN"].includes(
        error?.code,
    );
    const passwordRejected = ["INVALID_PASSWORD", "PASSWORD_MISMATCH"].includes(
        error?.code,
    );

    return (
        <AuthLayout
            title={t("register.title")}
            description={t("register.description")}
        >
            <form
                onSubmit={handleSubmit}
                aria-busy={signUp.isPending}
                noValidate
            >
                <label>
                    {t("credentials.username")}
                    <input
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        aria-describedby="register-username-hint"
                        aria-invalid={usernameRejected}
                    />
                </label>
                <small id="register-username-hint">
                    {t("account.usernameHint", {
                        min: USERNAME_MIN_LENGTH,
                        max: USERNAME_MAX_LENGTH,
                    })}
                </small>
                <label>
                    {t("credentials.password")}
                    <input
                        name="password"
                        type="password"
                        autoComplete="new-password"
                        aria-describedby="register-password-hint"
                        aria-invalid={passwordRejected}
                    />
                </label>
                <small id="register-password-hint">
                    {t("credentials.passwordHint", {
                        min: PASSWORD_MIN_LENGTH,
                        max: PASSWORD_MAX_LENGTH,
                    })}
                </small>
                <label>
                    {t("credentials.repeatPassword")}
                    <input
                        name="repeatPassword"
                        type="password"
                        autoComplete="new-password"
                        aria-invalid={error?.code === "PASSWORD_MISMATCH"}
                    />
                </label>
                <p className="notice notice-info">
                    {t("register.recoveryNote")}
                </p>
                <ErrorMessage error={error} />
                <button
                    className="button-primary"
                    type="submit"
                    disabled={signUp.isPending}
                >
                    {signUp.isPending
                        ? t("register.submitting")
                        : t("register.submit")}
                </button>
            </form>

            <p className="auth-switch">
                {t("register.hasAccount")}{" "}
                <Link to="/login" state={location.state}>
                    {t("register.loginLink")}
                </Link>
            </p>

            <GoogleSignIn
                title={t("register.googleTitle")}
                text="signup_with"
            />
        </AuthLayout>
    );
}
