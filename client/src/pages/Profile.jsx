import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { logout as logoutRequest } from "../api/auth";
import { useAuth } from "../auth/useAuth";
import AvatarEditor from "../components/AvatarEditor";
import DeleteAccount from "../components/DeleteAccount";
import ErrorMessage from "../components/ErrorMessage";
import SignInMethods from "../components/SignInMethods";
import UsernameEditor from "../components/UsernameEditor";

// The signed-in user's account: picture, username, ways to sign in, logging
// out and deleting the account. Only for signed-in users (see App.jsx).
export default function Profile() {
    const { t } = useTranslation();
    const { forgetUser } = useAuth();
    const navigate = useNavigate();
    const logout = useMutation({
        mutationFn: logoutRequest,
        onSuccess() {
            // Home first: this page is only for signed-in users.
            navigate("/", { replace: true });
            forgetUser();
        },
    });

    return (
        <div className="profile-page">
            <h1>{t("account.title")}</h1>

            <section className="account-card receipt">
                <AvatarEditor />
                <UsernameEditor />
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

            <SignInMethods />
            <DeleteAccount />
        </div>
    );
}
