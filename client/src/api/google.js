import { api } from "./client";

let configRequest;

async function loadConfig() {
    for (let attempt = 0; ; attempt += 1) {
        try {
            return await api("/auth/google/config", {
                signal: AbortSignal.timeout(10000),
            });
        } catch (error) {
            if (attempt >= 2 || (error.status !== 0 && error.status < 500)) {
                throw error;
            }

            await new Promise((resolve) =>
                setTimeout(resolve, 500 * (attempt + 1)),
            );
        }
    }
}

// Share the in-flight request because React StrictMode can run effects twice.
// Both callers must receive the same cookie-bound nonce.
export function fetchGoogleConfig() {
    if (!configRequest) {
        configRequest = loadConfig().finally(() => {
            configRequest = null;
        });
    }
    return configRequest;
}

// Both take { credential, nonce } and return the user: signed in (or up),
// or with the Google account linked.
export async function signInGoogle(body) {
    const { user } = await api("/auth/google", { method: "POST", body });
    return user;
}

export async function linkGoogle(body) {
    const { user } = await api("/auth/google/link", { method: "POST", body });
    return user;
}
