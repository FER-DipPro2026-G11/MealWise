import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { logout as logoutRequest } from "../api/auth";
import { useLeaveSignedOut } from "../auth/useLeaveSignedOut";
import AvatarEditor from "../components/AvatarEditor";
import DeleteAccount from "../components/DeleteAccount";
import ErrorMessage from "../components/ErrorMessage";
import SignInMethods from "../components/SignInMethods";
import UsernameEditor from "../components/UsernameEditor";

// The signed-in user's account: picture, username, ways to sign in, logging
// out and deleting the account. Only for signed-in users (see App.jsx).
export default function Profile() {
    const { t } = useTranslation();
    const leaveSignedOut = useLeaveSignedOut();
    const logout = useMutation({
        mutationFn: logoutRequest,
        onSuccess: leaveSignedOut,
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
