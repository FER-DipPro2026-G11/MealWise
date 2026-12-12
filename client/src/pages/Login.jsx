import { Navigate, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/useAuth";
import GoogleSignIn from "../components/GoogleSignIn";
import AuthLayout from "../components/AuthLayout";

// Signing in and signing up are the same page: new Google accounts choose a
// username inside GoogleSignIn.
export default function Login() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const location = useLocation();

    // Already logged in (or just logged in): go where the user was headed.
    if (user) {
        return <Navigate to={location.state?.from?.pathname ?? "/"} replace />;
    }

    return (
        <AuthLayout
            title={t("auth.signInTitle")}
            description={t("design.signInDescription")}
        >
            <GoogleSignIn />
        </AuthLayout>
    );
}
