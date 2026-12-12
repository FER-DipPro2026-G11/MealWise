import { createApp } from "./app.js";
import { readPort, readTrustProxyHops } from "./config.js";
import { initDatabase } from "./db/setup.js";
import { googleConfig } from "./utils/google.js";

// All settings are checked before anything starts.
const port = readPort(process.env.PORT);
const trustProxyHops = readTrustProxyHops(process.env.TRUST_PROXY_HOPS);
// Throws if Google sign-in, the only way to sign in, isn't configured.
googleConfig();

console.time("Database startup");
await initDatabase();
console.timeEnd("Database startup");

createApp({ trustProxyHops }).listen(port, () => {
    console.log(`Server is running on http://localhost:${port}`);
    if (priceUpdatesEnabled) {
        startPriceUpdateTask();
    } else {
        console.log("[prices] Price updates are disabled");
    }
});
