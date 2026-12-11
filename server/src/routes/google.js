import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { loginIpRateLimit } from "../middleware/rateLimit.js";
import { findUserByLogin } from "../repositories/userRepository.js";
import {
    hasGoogleIdentity,
    linkGoogleIdentity,
    resolveGoogleUser,
} from "../repositories/googleRepository.js";
import { cleanText, isValidUsername } from "../utils/credentials.js";
import { verifyPassword } from "../utils/password.js";
import { sendError } from "../utils/apiError.js";
import { toPublicUser } from "../utils/user.js";
import {
    googleConfig,
    GOOGLE_NONCE_COOKIE,
    GOOGLE_NONCE_LIFETIME_MS,
    googleNonceCookieOptions,
    newGoogleNonce,
    sameNonce,
    validGoogleNonce,
    verifyGoogleCredential,
} from "../utils/google.js";

export default function createGoogleRouter({
    startSession,
    dummyPasswordHash,
}) {
    const router = express.Router();
    router.use((req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });

    router.get("/config", async (req, res) => {
        const config = googleConfig();
        if (!config) return res.json({ enabled: false });
        const linked = req.user ? await hasGoogleIdentity(req.user.id) : false;
        if (linked) return res.json({ enabled: true, linked: true });
        const nonce = newGoogleNonce();
        res.cookie(GOOGLE_NONCE_COOKIE, nonce, {
            ...googleNonceCookieOptions(req),
            maxAge: GOOGLE_NONCE_LIFETIME_MS,
        });
        res.json({
            enabled: true,
            linked: false,
            clientId: config.clientId,
            nonce,
        });
    });

    async function readGoogleIdentity(req, res, next) {
        const config = googleConfig();
        if (!config)
            return sendError(
                res,
                503,
                "GOOGLE_UNAVAILABLE",
                "Google sign-in is not configured",
            );
        const nonce = req.cookies[GOOGLE_NONCE_COOKIE];
        if (
            req.get("origin") !== config.origin ||
            !req.is("application/json") ||
            !validGoogleNonce(nonce) ||
            !sameNonce(nonce, req.body?.nonce)
        ) {
            return sendError(
                res,
                403,
                "GOOGLE_RESTART",
                "Restart Google sign-in",
            );
        }
        const credential = req.body?.credential;
        if (typeof credential !== "string" || credential.length > 16000) {
            return sendError(
                res,
                401,
                "GOOGLE_INVALID_TOKEN",
                "Invalid Google credential",
            );
        }
        try {
            req.googleIdentity = await verifyGoogleCredential(
                credential,
                config.clientId,
                nonce,
            );
        } catch {
            return sendError(
                res,
                401,
                "GOOGLE_INVALID_TOKEN",
                "Google credential could not be verified",
            );
        }
        next();
    }

    router.post("/", loginIpRateLimit, readGoogleIdentity, async (req, res) => {
        if (req.user)
            return sendError(
                res,
                409,
                "GOOGLE_ALREADY_SIGNED_IN",
                "Already signed in",
            );
        const username = cleanText(req.body?.username);
        if (username && !isValidUsername(username)) {
            return sendError(res, 400, "INVALID_USERNAME", "Invalid username", {
                min: 3,
                max: 30,
            });
        }
        const result = await resolveGoogleUser({
            ...req.googleIdentity,
            username,
        });
        if (result.error)
            return sendError(
                res,
                409,
                result.error,
                "Google registration conflict",
            );
        if (result.needsUsername) return res.json({ needsUsername: true });

        await startSession(req, res, result.user.id);
        res.clearCookie(GOOGLE_NONCE_COOKIE, googleNonceCookieOptions(req));
        res.json({ user: toPublicUser(result.user) });
    });

    router.post(
        "/link",
        loginIpRateLimit,
        requireAuth,
        readGoogleIdentity,
        async (req, res) => {
            const user = await findUserByLogin(req.user.username);
            const password =
                typeof req.body?.password === "string" ? req.body.password : "";
            const matches = await verifyPassword(
                password,
                user?.passwordHash ?? dummyPasswordHash,
            );
            if (!user?.passwordHash || !matches) {
                return sendError(
                    res,
                    401,
                    "INVALID_CREDENTIALS",
                    "Incorrect current password",
                );
            }
            if (!(await linkGoogleIdentity(user.id, req.googleIdentity.sub))) {
                return sendError(
                    res,
                    409,
                    "GOOGLE_LINK_CONFLICT",
                    "A Google account is already linked",
                );
            }
            res.clearCookie(GOOGLE_NONCE_COOKIE, googleNonceCookieOptions(req));
            res.json({ linked: true });
        },
    );

    return router;
}
