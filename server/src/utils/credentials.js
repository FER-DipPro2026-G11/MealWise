import crypto from "node:crypto";
import { sendError } from "./apiError.js";

// Rules for usernames. Keep them (and cleanText) in sync with
// client/src/components/UsernameEditor.jsx, which checks them before sending.

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
// English and Croatian letters, numbers and underscores. Other non-English
// letters aren't allowed, so no two usernames look the same with different
// characters (e.g. Latin "a" vs Cyrillic "а").
const USERNAME_PATTERN = /^[A-Za-z0-9_ČĆĐŠŽčćđšž]+$/;

// Trimmed string, or "" if the value isn't a string. Usernames are stored
// like this, as the user typed them.
// NFC: a letter like "č" can be typed as one character or as "c" plus a
// separate caron; both look the same, so always store the one-character form.
export function cleanText(value) {
    return typeof value === "string" ? value.trim().normalize("NFC") : "";
}

// For a new user, who can change it later: "user" and 9 random digits, so
// there's a billion of them and a taken one is rarely picked.
export function randomUsername() {
    return `user${crypto.randomInt(1e9).toString().padStart(9, "0")}`;
}

export function isValidUsername(username) {
    return (
        username.length >= USERNAME_MIN_LENGTH &&
        username.length <= USERNAME_MAX_LENGTH &&
        USERNAME_PATTERN.test(username)
    );
}

export function sendInvalidUsername(res) {
    return sendError(
        res,
        400,
        "INVALID_USERNAME",
        `Username must be ${USERNAME_MIN_LENGTH}-${USERNAME_MAX_LENGTH} characters: English or Croatian letters, numbers and underscores`,
        { min: USERNAME_MIN_LENGTH, max: USERNAME_MAX_LENGTH },
    );
}
