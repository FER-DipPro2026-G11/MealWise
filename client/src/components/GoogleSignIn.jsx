import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CURRENT_USER_KEY } from "../api/auth";
import { fetchGoogleConfig, signInGoogle } from "../api/google";
import { loadGoogleIdentity } from "../auth/googleIdentity";
import ErrorMessage from "./ErrorMessage";

// Google's sign-in button. Works the same whether or not the Google account
// has been used here before: the server creates new users itself.
export default function GoogleSignIn() {
    const { t, i18n } = useTranslation();
    const queryClient = useQueryClient();
    const buttonRef = useRef(null);
    const [config, setConfig] = useState(null);
    const [localError, setLocalError] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const { mutate, reset, isPending, error } = useMutation({
        mutationFn: signInGoogle,
        onSuccess({ user }) {
            queryClient.setQueryData(CURRENT_USER_KEY, user);
        },
    });

    useEffect(() => {
        let cancelled = false;
        fetchGoogleConfig().then(
            (value) => {
                if (!cancelled) setConfig(value);
            },
            () => {
                if (!cancelled) setLocalError("GOOGLE_CONFIG_FAILED");
            },
        );
        return () => {
            cancelled = true;
        };
    }, [attempt]);

    const locale = i18n.resolvedLanguage;
    useEffect(() => {
        if (!config) return;
        let cancelled = false;
        const container = buttonRef.current;
        let resizeObserver;

        loadGoogleIdentity().then(
            (google) => {
                if (cancelled) return;
                google.initialize({
                    client_id: config.clientId,
                    nonce: config.nonce,
                    auto_select: false,
                    callback(response) {
                        if (cancelled) return;
                        setLocalError(null);
                        mutate({
                            credential: response.credential,
                            nonce: config.nonce,
                        });
                    },
                });

                // Only redraw when the width changes. Redrawing changes the
                // container's height, which fires the observer again, so
                // reacting to every resize redraws the button nonstop.
                let renderedWidth = 0;
                function renderButton() {
                    const width = Math.min(360, container.clientWidth);
                    if (!width || width === renderedWidth) return;
                    renderedWidth = width;

                    container.replaceChildren();

                    google.renderButton(container, {
                        type: "standard",
                        theme: "outline",
                        size: "large",
                        locale,
                        width,
                    });
                }

                renderButton();
                resizeObserver = new ResizeObserver(renderButton);
                resizeObserver.observe(container);
            },
            () => {
                if (!cancelled) setLocalError("GOOGLE_SCRIPT_FAILED");
            },
        );
        return () => {
            cancelled = true;
            resizeObserver?.disconnect();
            container?.replaceChildren();
        };
    }, [config, mutate, locale]);

    function restart() {
        reset();
        setConfig(null);
        setLocalError(null);
        setAttempt((value) => value + 1);
    }

    return (
        <section className="google-auth" aria-label={t("google.title")}>
            <h2>{t("google.title")}</h2>
            {!config && !localError && (
                <p className="notice notice-loading" role="status">
                    {t("google.preparing")}
                </p>
            )}
            <div
                className="google-button-container"
                ref={buttonRef}
                hidden={isPending}
            />
            {isPending && <p role="status">{t("google.verifying")}</p>}
            <ErrorMessage error={error} />
            {localError && (
                <p className="notice notice-error" role="alert">
                    {t(`errors.${localError}`)}
                </p>
            )}
            {(localError || error) && (
                <button type="button" onClick={restart} disabled={isPending}>
                    {t("google.restart")}
                </button>
            )}
        </section>
    );
}
