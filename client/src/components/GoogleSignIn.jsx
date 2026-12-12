import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CURRENT_USER_KEY } from "../api/auth";
import { fetchGoogleConfig, linkGoogle, signInGoogle } from "../api/google";
import { loadGoogleIdentity } from "../auth/googleIdentity";
import ErrorMessage from "./ErrorMessage";

export default function GoogleSignIn({ link = false }) {
    const { t, i18n } = useTranslation();
    const queryClient = useQueryClient();
    const buttonRef = useRef(null);
    const passwordRef = useRef(null);
    const [config, setConfig] = useState(null);
    const [localError, setLocalError] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const [ready, setReady] = useState(!link);
    const [credential, setCredential] = useState(null);
    const [needsUsername, setNeedsUsername] = useState(false);
    const [linked, setLinked] = useState(false);
    const { mutate, reset, isPending, error } = useMutation({
        mutationFn: link ? linkGoogle : signInGoogle,
        onSuccess(result) {
            if (result.user) {
                setCredential(null);
                queryClient.setQueryData(CURRENT_USER_KEY, result.user);
            }
            if (result.needsUsername) setNeedsUsername(true);
            if (result.linked) {
                setLinked(true);
                if (passwordRef.current) passwordRef.current.value = "";
            }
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
        if (!config?.clientId || !ready || linked) return;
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
                        setCredential(response.credential);
                        mutate({
                            credential: response.credential,
                            nonce: config.nonce,
                            ...(link
                                ? { password: passwordRef.current.value }
                                : {}),
                        });
                    },
                });

                function renderButton() {
                    if (!container.clientWidth) return;

                    container.replaceChildren();

                    google.renderButton(container, {
                        type: "standard",
                        theme: "outline",
                        size: "large",
                        locale,
                        width: Math.min(360, container.clientWidth),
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
    }, [config, ready, linked, mutate, link, locale]);

    function restart() {
        reset();
        setCredential(null);
        setNeedsUsername(false);
        setConfig(null);
        setLocalError(null);
        setReady(!link);
        setAttempt((value) => value + 1);
    }

    function completeRegistration(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        mutate({
            credential,
            nonce: config.nonce,
            username: form.get("username"),
        });
    }

    if (config?.enabled === false) return null;
    if (linked || config?.linked) return <p>{t("google.linked")}</p>;

    return (
        <section
            className="google-auth"
            aria-label={t(link ? "google.linkTitle" : "google.title")}
        >
            <h2>{t(link ? "google.linkTitle" : "google.title")}</h2>
            {link && (
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        setReady(true);
                    }}
                >
                    <label>
                        {t("google.currentPassword")}
                        <input
                            ref={passwordRef}
                            type="password"
                            autoComplete="current-password"
                            required
                            disabled={ready}
                        />
                    </label>
                    <button type="submit" disabled={ready || !config}>
                        {t("google.confirmLink")}
                    </button>
                </form>
            )}
            {!config && !localError && (
                <p className="notice notice-loading" role="status">
                    {t("design.connectingGoogle")}
                </p>
            )}
            <div
                ref={buttonRef}
                hidden={!ready || needsUsername || isPending}
            />
            {isPending && <p role="status">{t("google.signingIn")}</p>}
            {needsUsername && (
                <form onSubmit={completeRegistration}>
                    <p>{t("google.chooseUsername")}</p>
                    <label>
                        {t("auth.username")}
                        <input
                            name="username"
                            type="text"
                            minLength={3}
                            maxLength={30}
                            pattern="[A-Za-z0-9_ČĆĐŠŽčćđšž]+"
                            autoComplete="username"
                            required
                        />
                    </label>
                    <button type="submit" disabled={isPending}>
                        {t("google.finishRegistration")}
                    </button>
                </form>
            )}
            <ErrorMessage error={error} />
            {localError && (
                <p className="notice notice-error" role="alert">
                    {t(`errors.${localError}`)}
                </p>
            )}
            {(localError || error || needsUsername) && (
                <button type="button" onClick={restart} disabled={isPending}>
                    {t("google.restart")}
                </button>
            )}
        </section>
    );
}
