let scriptPromise;

export function loadGoogleIdentity() {
    if (window.google?.accounts?.id)
        return Promise.resolve(window.google.accounts.id);
    if (!scriptPromise) {
        scriptPromise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client";
            script.async = true;
            script.onload = () => resolve(window.google.accounts.id);
            script.onerror = () => {
                script.remove();
                scriptPromise = null;
                reject(new Error("Google Identity Services could not load"));
            };
            document.head.appendChild(script);
        });
    }
    return scriptPromise;
}
