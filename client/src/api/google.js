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

export function signInGoogle(body) {
    return api("/auth/google", { method: "POST", body });
}

export function linkGoogle(body) {
    return api("/auth/google/link", { method: "POST", body });
}
