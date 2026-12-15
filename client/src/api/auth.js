import { api, ApiError } from "./client";

// Query key for the logged-in user, shared by AuthProvider and queryClient.
export const CURRENT_USER_KEY = ["auth", "me"];

// Returns the user, or null when not logged in (401 is expected, not an error).
export async function fetchCurrentUser() {
    try {
        const { user } = await api("/users/me");
        return user;
    } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
    }
}

// Both return the signed-in user. Errors: INVALID_USERNAME,
// INVALID_PASSWORD, USERNAME_TAKEN (register); WRONG_CREDENTIALS (login).
export async function register({ username, password }) {
    const { user } = await api("/auth/register", {
        method: "POST",
        body: { username, password },
    });
    return user;
}

export async function login({ username, password }) {
    const { user } = await api("/auth/login", {
        method: "POST",
        body: { username, password },
    });
    return user;
}

export function logout() {
    return api("/auth/logout", { method: "POST" });
}
