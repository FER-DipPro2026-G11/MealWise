import { useTranslation } from "react-i18next";
import ErrorMessage from "./ErrorMessage";

// A small form on the profile page for one action (a TanStack Query
// mutation): its fields, any error, and buttons to do it or cancel.
// error: one found before sending, shown instead of the mutation's.
export default function ActionForm({
    label,
    mutation,
    error,
    onSubmit,
    onCancel,
    submitLabel,
    danger = false,
    children,
}) {
    const { t } = useTranslation();
    return (
        <form
            className="action-form"
            aria-label={label}
            onSubmit={onSubmit}
            aria-busy={mutation.isPending}
            noValidate
        >
            {children}
            <ErrorMessage error={error ?? mutation.error} />
            <p className="action-form-buttons">
                <button
                    className={danger ? "button-danger" : "button-primary"}
                    type="submit"
                    disabled={mutation.isPending}
                >
                    {mutation.isPending ? t("common.saving") : submitLabel}
                </button>{" "}
                <button
                    type="button"
                    onClick={onCancel}
                    disabled={mutation.isPending}
                >
                    {t("common.cancel")}
                </button>
            </p>
        </form>
    );
}

// The field for the user's current password, which the server asks for
// before changing how they sign in.
export function CurrentPasswordField({ autoFocus = true }) {
    const { t } = useTranslation();
    return (
        <label>
            {t("credentials.currentPassword")}
            <input
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                autoFocus={autoFocus}
            />
        </label>
    );
}
