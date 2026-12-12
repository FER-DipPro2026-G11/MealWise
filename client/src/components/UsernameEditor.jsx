import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CURRENT_USER_KEY } from "../api/auth";
import { updateUsername } from "../api/users";
import { useAuth } from "../auth/useAuth";
import ErrorMessage from "./ErrorMessage";

// Keep in sync with server/src/utils/credentials.js.
const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 30;

// Shows the logged-in user's username with a button to change it. New users
// start with a random one ("user" and digits), so this is where they pick
// their own.
export default function UsernameEditor() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState(false);

    const save = useMutation({
        mutationFn: updateUsername,
        onSuccess(newUser) {
            queryClient.setQueryData(CURRENT_USER_KEY, newUser);
            setEditing(false);
        },
    });

    function startEditing() {
        save.reset();
        setEditing(true);
    }

    function handleSubmit(event) {
        event.preventDefault();
        const username = new FormData(event.currentTarget).get("username");
        if (username.trim() === user.username) setEditing(false);
        else save.mutate(username);
    }

    if (!editing) {
        return (
            <div className="username-editor">
                <p className="account-username">{user.username}</p>
                <button type="button" onClick={startEditing}>
                    {t("account.changeUsername")}
                </button>
            </div>
        );
    }

    return (
        <form
            className="username-editor"
            onSubmit={handleSubmit}
            aria-busy={save.isPending}
        >
            <label>
                {t("account.username")}
                <input
                    name="username"
                    type="text"
                    defaultValue={user.username}
                    minLength={USERNAME_MIN_LENGTH}
                    maxLength={USERNAME_MAX_LENGTH}
                    pattern="[A-Za-z0-9_ČĆĐŠŽčćđšž]+"
                    autoComplete="username"
                    autoCapitalize="none"
                    aria-describedby="username-hint"
                    autoFocus
                    required
                />
            </label>
            <small id="username-hint">
                {t("account.usernameHint", {
                    min: USERNAME_MIN_LENGTH,
                    max: USERNAME_MAX_LENGTH,
                })}
            </small>
            <ErrorMessage error={save.error} />
            <p className="username-editor-actions">
                <button
                    className="button-primary"
                    type="submit"
                    disabled={save.isPending}
                >
                    {save.isPending ? t("account.saving") : t("account.save")}
                </button>{" "}
                <button
                    type="button"
                    onClick={() => setEditing(false)}
                    disabled={save.isPending}
                >
                    {t("account.cancel")}
                </button>
            </p>
        </form>
    );
}
