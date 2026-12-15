import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { deleteAccount } from "../api/users";
import { useAuth } from "../auth/useAuth";
import ActionForm, { CurrentPasswordField } from "./ActionForm";

const CONFIRMATION_MISMATCH = { code: "USERNAME_CONFIRMATION_MISMATCH" };

// Deleting the signed-in user's account, after they type their username
// (and their password, if they have one) to confirm.
export default function DeleteAccount() {
    const { t } = useTranslation();
    const { user, forgetUser } = useAuth();
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [confirmation, setConfirmation] = useState("");
    // Shown when the typed username isn't theirs.
    const [mismatch, setMismatch] = useState(false);
    const remove = useMutation({
        mutationFn: deleteAccount,
        onSuccess() {
            navigate("/", { replace: true });
            forgetUser();
        },
    });

    function handleSubmit(event) {
        event.preventDefault();
        remove.reset();
        setMismatch(confirmation.trim() !== user.username);
        if (confirmation.trim() !== user.username) return;
        const form = new FormData(event.currentTarget);
        remove.mutate({
            currentPassword: form.get("currentPassword") ?? undefined,
        });
    }

    return (
        <section
            className="profile-section danger-zone"
            aria-labelledby="delete-account-title"
        >
            <h2 id="delete-account-title">{t("deleteAccount.title")}</h2>
            <p className="muted">{t("deleteAccount.description")}</p>
            {open ? (
                <ActionForm
                    label={t("deleteAccount.title")}
                    mutation={remove}
                    error={mismatch ? CONFIRMATION_MISMATCH : null}
                    onSubmit={handleSubmit}
                    onCancel={() => setOpen(false)}
                    submitLabel={t("deleteAccount.confirm")}
                    danger
                >
                    <label>
                        {t("deleteAccount.typeUsername", {
                            username: user.username,
                        })}
                        <input
                            name="confirmation"
                            type="text"
                            autoComplete="off"
                            autoCapitalize="none"
                            value={confirmation}
                            onChange={(event) =>
                                setConfirmation(event.target.value)
                            }
                            autoFocus
                        />
                    </label>
                    {user.hasPassword && (
                        <CurrentPasswordField autoFocus={false} />
                    )}
                </ActionForm>
            ) : (
                <button
                    type="button"
                    className="button-danger"
                    onClick={() => {
                        remove.reset();
                        setMismatch(false);
                        setConfirmation("");
                        setOpen(true);
                    }}
                >
                    {t("deleteAccount.start")}
                </button>
            )}
        </section>
    );
}
