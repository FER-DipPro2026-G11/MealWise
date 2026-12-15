import { api, ApiError } from "./client";

// Keep in sync with the server (server/src/utils/image.js).
export const MAX_AVATAR_MB = 20;
export const AVATAR_FILE_TYPES =
    "image/jpeg,image/png,image/webp,image/gif,image/avif";

// The server resizes the image to 512x512 and returns the updated user.
export async function uploadAvatar(file) {
    // Same error the server would send, without waiting for the upload.
    if (file.size > MAX_AVATAR_MB * 1024 * 1024) {
        throw new ApiError({
            status: 413,
            code: "IMAGE_TOO_LARGE",
            message: `Image is larger than ${MAX_AVATAR_MB} MB`,
            params: { maxMb: MAX_AVATAR_MB },
        });
    }
    const { user } = await api("/users/me/avatar", {
        method: "PUT",
        body: file,
    });
    return user;
}

export async function deleteAvatar() {
    const { user } = await api("/users/me/avatar", { method: "DELETE" });
    return user;
}

// Returns the updated user. Errors: INVALID_USERNAME, USERNAME_TAKEN.
export async function updateUsername(username) {
    const { user } = await api("/users/me", {
        method: "PATCH",
        body: { username },
    });
    return user;
}

// The ways to sign in. Each returns the updated user. currentPassword is
// needed (and checked: WRONG_PASSWORD) only if the user has a password.
// LAST_SIGN_IN_METHOD: the user has no other way to sign in.

export async function unlinkGoogle({ currentPassword }) {
    const { user } = await api("/auth/google/link", {
        method: "DELETE",
        body: { currentPassword },
    });
    return user;
}

// Sets a password, or changes it (and signs out other devices).
export async function setPassword({ currentPassword, newPassword }) {
    const { user } = await api("/auth/password", {
        method: "PUT",
        body: { currentPassword, newPassword },
    });
    return user;
}

export async function removePassword({ currentPassword }) {
    const { user } = await api("/auth/password", {
        method: "DELETE",
        body: { currentPassword },
    });
    return user;
}

// Deletes the signed-in user for good, and signs them out.
export function deleteAccount({ currentPassword }) {
    return api("/users/me", { method: "DELETE", body: { currentPassword } });
}
