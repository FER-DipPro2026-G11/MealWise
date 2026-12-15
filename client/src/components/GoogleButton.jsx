import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { fetchGoogleConfig } from "../api/google";
import { loadGoogleIdentity } from "../auth/googleIdentity";
import ErrorMessage from "./ErrorMessage";

// Google's button. When the user picks a Google account, the server gets
// its credential through action ({ credential, nonce } => Promise), and
// onSuccess gets what action resolved with. title heads the button; text
// is the button's own text in Google's words: "signin_with",
// "signup_with" or "continue_with".
export default function GoogleButton({ title, text, action, onSuccess }) {
    const { t, i18n } = useTranslation();
    const buttonRef = useRef(null);
    const [config, setConfig] = useState(null);
    const [localError, setLocalError] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const { mutate, reset, isPending, error } = useMutation({
        mutationFn: action,
        onSuccess,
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
                        text,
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
    }, [config, mutate, locale, text]);

    function restart() {
        reset();
        setConfig(null);
        setLocalError(null);
        setAttempt((value) => value + 1);
    }

    return (
        <section className="google-auth" aria-label={title}>
            <h2>{title}</h2>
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
