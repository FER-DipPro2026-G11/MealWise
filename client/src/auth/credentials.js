// Rules for usernames and passwords, checked before sending. Keep them in
// sync with the server (server/src/utils/credentials.js and password.js).

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
const USERNAME_PATTERN = /^[A-Za-z0-9_ČĆĐŠŽčćđšž]+$/;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// The same errors the server sends for values that break the rules.
export const INVALID_USERNAME = {
    code: "INVALID_USERNAME",
    params: { min: USERNAME_MIN_LENGTH, max: USERNAME_MAX_LENGTH },
};
export const INVALID_PASSWORD = {
    code: "INVALID_PASSWORD",
    params: { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH },
};
// Only checked here: the two password fields differ.
export const PASSWORD_MISMATCH = { code: "PASSWORD_MISMATCH" };

// The name as the server stores it: no spaces around it, and letters like
// "č" as one character however they were typed (server's cleanText).
export function cleanUsername(value) {
    return value.trim().normalize("NFC");
}

export function isValidUsername(username) {
    return (
        username.length >= USERNAME_MIN_LENGTH &&
        username.length <= USERNAME_MAX_LENGTH &&
        USERNAME_PATTERN.test(username)
    );
}

// Passwords are sent as typed (spaces count); the server checks the length
// the same way.
export function isValidPassword(password) {
    return (
        password.length >= PASSWORD_MIN_LENGTH &&
        password.length <= PASSWORD_MAX_LENGTH
    );
}

// The error for a new password and its repetition, or null if both are fine.
export function newPasswordError(password, repeated) {
    if (!isValidPassword(password)) return INVALID_PASSWORD;
    if (password !== repeated) return PASSWORD_MISMATCH;
    return null;
}
