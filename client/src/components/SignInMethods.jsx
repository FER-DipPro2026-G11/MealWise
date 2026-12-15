import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CURRENT_USER_KEY } from "../api/auth";
import { linkGoogle } from "../api/google";
import { removePassword, setPassword, unlinkGoogle } from "../api/users";
import {
    PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
    newPasswordError,
} from "../auth/credentials";
import { useAuth } from "../auth/useAuth";
import ActionForm, { CurrentPasswordField } from "./ActionForm";
import GoogleButton from "./GoogleButton";

// The signed-in user's ways to sign in: a linked Google account and a
// password. Either can be added, and removed while the other one is there.
export default function SignInMethods() {
    const { t } = useTranslation();
    return (
        <section
            className="profile-section"
            aria-labelledby="sign-in-methods-title"
        >
            <h2 id="sign-in-methods-title">{t("signInMethods.title")}</h2>
            <p className="muted">{t("signInMethods.description")}</p>
            <GoogleMethod />
            <PasswordMethod />
        </section>
    );
}

// A mutation whose result is the updated user, which the whole app shows.
function useUserMutation(mutationFn, onDone) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn,
        onSuccess(user) {
            queryClient.setQueryData(CURRENT_USER_KEY, user);
            onDone?.();
        },
    });
}

function GoogleMethod() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [unlinking, setUnlinking] = useState(false);
    const unlink = useUserMutation(unlinkGoogle, () => setUnlinking(false));

    if (!user.googleEmail) {
        return (
            <div className="sign-in-method">
                <h3>{t("signInMethods.google")}</h3>
                <p>{t("signInMethods.googleNotLinked")}</p>
                <GoogleButton
                    title={t("signInMethods.linkGoogle")}
                    text="continue_with"
                    action={linkGoogle}
                    onSuccess={(newUser) =>
                        queryClient.setQueryData(CURRENT_USER_KEY, newUser)
                    }
                />
                <p className="muted">{t("signInMethods.linkGoogleNote")}</p>
            </div>
        );
    }

    function handleUnlink(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        unlink.mutate({ currentPassword: form.get("currentPassword") });
    }

    return (
        <div className="sign-in-method">
            <h3>{t("signInMethods.google")}</h3>
            <p>
                {t("signInMethods.googleLinked", { email: user.googleEmail })}
            </p>
            {!user.hasPassword ? (
                <p className="muted">
                    {t("signInMethods.unlinkGoogleNeedsPassword")}
                </p>
            ) : unlinking ? (
                <ActionForm
                    label={t("signInMethods.unlinkGoogle")}
                    mutation={unlink}
                    onSubmit={handleUnlink}
                    onCancel={() => setUnlinking(false)}
                    submitLabel={t("signInMethods.confirmUnlinkGoogle")}
                >
                    <p className="muted">
                        {t("signInMethods.unlinkGoogleNote")}
                    </p>
                    <CurrentPasswordField />
                </ActionForm>
            ) : (
                <button
                    type="button"
                    onClick={() => {
                        unlink.reset();
                        setUnlinking(true);
                    }}
                >
                    {t("signInMethods.unlinkGoogle")}
                </button>
            )}
        </div>
    );
}

function PasswordMethod() {
    const { t } = useTranslation();
    const { user } = useAuth();
    // null, "set" (or change) or "remove": the open form.
    const [open, setOpen] = useState(null);
    // Shown after setting or changing the password.
    const [done, setDone] = useState(null);
    const [invalid, setInvalid] = useState(null);
    const save = useUserMutation(setPassword, () => setOpen(null));
    const remove = useUserMutation(removePassword, () => setOpen(null));

    function openForm(form) {
        save.reset();
        remove.reset();
        setInvalid(null);
        setDone(null);
        setOpen(form);
    }

    function handleSave(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const newPassword = form.get("newPassword");
        const error = newPasswordError(newPassword, form.get("repeatPassword"));
        save.reset();
        setInvalid(error);
        if (error) return;
        const changing = user.hasPassword;
        save.mutate(
            {
                currentPassword: form.get("currentPassword") ?? undefined,
                newPassword,
            },
            { onSuccess: () => setDone(changing ? "changed" : "set") },
        );
    }

    function handleRemove(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        remove.mutate({ currentPassword: form.get("currentPassword") });
    }

    return (
        <div className="sign-in-method">
            <h3>{t("signInMethods.password")}</h3>
            <p>
                {user.hasPassword
                    ? t("signInMethods.passwordSet", {
                          username: user.username,
                      })
                    : t("signInMethods.noPassword")}
            </p>
            {done === "set" && (
                <p className="notice notice-success" role="status">
                    {t("signInMethods.passwordSetDone")}
                </p>
            )}
            {done === "changed" && (
                <p className="notice notice-success" role="status">
                    {t("signInMethods.passwordChanged")}
                </p>
            )}

            {open === "set" && (
                <ActionForm
                    label={
                        user.hasPassword
                            ? t("signInMethods.changePassword")
                            : t("signInMethods.setPassword")
                    }
                    mutation={save}
                    error={invalid}
                    onSubmit={handleSave}
                    onCancel={() => setOpen(null)}
                    submitLabel={t("common.save")}
                >
                    {user.hasPassword && <CurrentPasswordField />}
                    <label>
                        {t("credentials.newPassword")}
                        <input
                            name="newPassword"
                            type="password"
                            autoComplete="new-password"
                            aria-describedby="new-password-hint"
                            autoFocus={!user.hasPassword}
                        />
                    </label>
                    <small id="new-password-hint">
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
                        />
                    </label>
                </ActionForm>
            )}

            {open === "remove" && (
                <ActionForm
                    label={t("signInMethods.removePassword")}
                    mutation={remove}
                    onSubmit={handleRemove}
                    onCancel={() => setOpen(null)}
                    submitLabel={t("signInMethods.confirmRemovePassword")}
                >
                    <p className="muted">
                        {t("signInMethods.removePasswordNote")}
                    </p>
                    <CurrentPasswordField />
                </ActionForm>
            )}

            {open === null && (
                <p className="sign-in-method-buttons">
                    <button type="button" onClick={() => openForm("set")}>
                        {user.hasPassword
                            ? t("signInMethods.changePassword")
                            : t("signInMethods.setPassword")}
                    </button>
                    {user.hasPassword && user.googleEmail && (
                        <button
                            type="button"
                            onClick={() => openForm("remove")}
                        >
                            {t("signInMethods.removePassword")}
                        </button>
                    )}
                </p>
            )}
            {open === null && user.hasPassword && !user.googleEmail && (
                <p className="muted">
                    {t("signInMethods.removePasswordNeedsGoogle")}
                </p>
            )}
        </div>
    );
}
