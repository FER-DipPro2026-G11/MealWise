import express from "express";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from "url";
import api_router from "./routes/api.js";
import { sendError } from "./utils/apiError.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const build_path = path.join(__dirname, "../../client/dist");

// The whole app, without starting it (index.js does that), so tests can run
// the real thing.
export function createApp({ trustProxyHops = 0 } = {}) {
    const app = express();

    // the number of reverse proxies in front of the app
    // express reads the user's IP from X-Forwarded-For (req.ip) and HTTPS from
    // X-Forwarded-Proto (req.secure) only through that many proxy hops, so a
    // client can't fake them. If 0, forwarded headers are ignored.
    app.set("trust proxy", trustProxyHops);

    app.use(express.static(build_path));
    app.use(express.json());
    app.use(cookieParser());

    app.use("/api", api_router);

    app.use("/api", (req, res) => {
        sendError(res, 404, "NOT_FOUND", "API route not found");
    });

    app.get("/{*splat}", (req, res) => {
        res.sendFile(path.join(build_path, "index.html"));
    });

    // catch all errors, and send a JSON response instead of the default HTML error page
    app.use((err, req, res, next) => {
        console.error(err);
        if (res.headersSent) return next(err);
        // err.expose is set by Express for client errors like malformed JSON.
        if (err.expose) {
            return sendError(res, err.status, "INVALID_REQUEST", err.message);
        }
        sendError(res, 500, "SERVER_ERROR", "Internal server error");
    });

    return app;
}
