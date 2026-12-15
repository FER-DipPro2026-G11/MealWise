import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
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
    const { logout } = useAuth();
    const navigate = useNavigate();

    return (
        <div className="profile-page">
            <h1>{t("account.title")}</h1>

            <section className="account-card receipt">
                <AvatarEditor />
                <UsernameEditor />
                <div className="receipt-total">
                    <button
                        className="button-secondary"
                        onClick={() =>
                            logout.mutate(undefined, {
                                onSuccess: () =>
                                    navigate("/", { replace: true }),
                            })
                        }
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
