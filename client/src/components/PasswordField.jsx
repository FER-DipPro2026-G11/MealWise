import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

export default function PasswordField({ label, ...props }) {
    const { t } = useTranslation();
    const id = useId();
    const [visible, setVisible] = useState(false);

    return (
        <div className="field">
            <label htmlFor={id}>{label ?? t("auth.password")}</label>
            <div className="password-field">
                <input
                    {...props}
                    id={id}
                    type={visible ? "text" : "password"}
                />
                <button
                    type="button"
                    className="password-toggle"
                    aria-controls={id}
                    aria-pressed={visible}
                    onClick={() => setVisible((value) => !value)}
                >
                    {t(visible ? "auth.hidePassword" : "auth.showPassword")}
                </button>
            </div>
        </div>
    );
}
