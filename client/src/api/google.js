import { api } from "./client";

let configRequest;

//React StrictMode can start the mount effect twice. Share the in-flight
//request so both effects receive the same cookie-bound nonce
export function fetchGoogleConfig() {
    if (!configRequest) {
        configRequest = api("/auth/google/config").finally(() => {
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
