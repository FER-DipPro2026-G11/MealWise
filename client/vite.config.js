import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
    plugins: [react(), tailwindcss()],
    server: {
        port: 5173,
        strictPort: true,
        proxy: {
            "/api": "http://localhost:3000",
        },
    },
    // `npm test` (Vitest). Runs in Node with jsdom, a simulated page: no
    // browser is needed or opened.
    test: {
        environment: "jsdom",
        setupFiles: ["./src/test/setup.js"],
    },
});
