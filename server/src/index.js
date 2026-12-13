import { createApp } from "./app.js";
import { readPort, readTrustProxyHops, readPriceSettings } from "./config.js";
import { initDatabase } from "./db/setup.js";
import { googleConfig } from "./utils/google.js";
import { startPriceUpdateTask } from "./prices/scheduler.js";

// All settings are checked before anything starts.
const port = readPort(process.env.PORT);
const trustProxyHops = readTrustProxyHops(process.env.TRUST_PROXY_HOPS);
const priceSettings = readPriceSettings(process.env); // null if disabled
// Throws if Google sign-in, the only way to sign in, isn't configured.
const { origin } = googleConfig();

console.time("Database startup");
await initDatabase();
console.timeEnd("Database startup");

createApp({ trustProxyHops }).listen(port, () => {
    console.log(`Server is running on http://localhost:${port}`);
    if (priceSettings) {
        startPriceUpdateTask({
            ...priceSettings,
            userAgent: `MealWise (${origin})`,
        });
    } else {
        console.log("[prices] Price updates are disabled");
    }
});
