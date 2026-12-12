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
const USERNAME_PATTERN = /^[A-Za-z0-9_ČĆĐŠŽčćđšž]+$/;

// The same error the server sends for a name that breaks the rules.
const INVALID_USERNAME = {
    code: "INVALID_USERNAME",
    params: { min: USERNAME_MIN_LENGTH, max: USERNAME_MAX_LENGTH },
};

// The name as the server stores it: no spaces around it, and letters like
// "č" as one character however they were typed (server's cleanText).
function cleanUsername(value) {
    return value.trim().normalize("NFC");
}

function isValidUsername(username) {
    return (
        username.length >= USERNAME_MIN_LENGTH &&
        username.length <= USERNAME_MAX_LENGTH &&
        USERNAME_PATTERN.test(username)
    );
}

// Shows the logged-in user's username with a button to change it. New users
// start with a random one ("user" and digits), so this is where they pick
// their own.
export default function UsernameEditor() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState(false);
    // Rejected here, before sending (the rules are checked on the cleaned
    // name, not by the browser on what was typed).
    const [invalid, setInvalid] = useState(false);

    const save = useMutation({
        mutationFn: updateUsername,
        onSuccess(newUser) {
            queryClient.setQueryData(CURRENT_USER_KEY, newUser);
            setEditing(false);
        },
    });

    function startEditing() {
        save.reset();
        setInvalid(false);
        setEditing(true);
    }

    function handleSubmit(event) {
        event.preventDefault();
        const username = cleanUsername(
            new FormData(event.currentTarget).get("username"),
        );
        save.reset();
        setInvalid(false);
        if (username === user.username) setEditing(false);
        else if (!isValidUsername(username)) setInvalid(true);
        else save.mutate(username);
    }

    const error = invalid ? INVALID_USERNAME : save.error;
    const nameRejected = ["INVALID_USERNAME", "USERNAME_TAKEN"].includes(
        error?.code,
    );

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
            noValidate
        >
            <label>
                {t("account.username")}
                <input
                    name="username"
                    type="text"
                    defaultValue={user.username}
                    autoComplete="username"
                    autoCapitalize="none"
                    aria-describedby="username-hint"
                    aria-invalid={nameRejected}
                    autoFocus
                />
            </label>
            <small id="username-hint">
                {t("account.usernameHint", {
                    min: USERNAME_MIN_LENGTH,
                    max: USERNAME_MAX_LENGTH,
                })}
            </small>
            <ErrorMessage error={error} />
            <p className="username-editor-actions">
                <button
                    className="button-primary"
                    type="submit"
                    disabled={save.isPending}
                >
                    {save.isPending ? t("common.saving") : t("common.save")}
                </button>{" "}
                <button
                    type="button"
                    onClick={() => setEditing(false)}
                    disabled={save.isPending}
                >
                    {t("common.cancel")}
                </button>
            </p>
        </form>
    );
}
