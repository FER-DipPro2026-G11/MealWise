import express from "express";
import { SESSION_COOKIE, sessionCookieOptions } from "../middleware/auth.js";
import { signInRateLimit } from "../middleware/rateLimit.js";
import {
    createGoogleUser,
    findGoogleUser,
} from "../repositories/userRepository.js";
import {
    createSession,
    deleteExpiredSessions,
    deleteSession,
} from "../repositories/sessionRepository.js";
import { randomUsername } from "../utils/credentials.js";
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
import { sendError } from "../utils/apiError.js";
import { toPublicUser } from "../utils/user.js";

// Signing in and signing up both go through Google: the browser gets an ID
// token from Google's button and sends it here. Both work the same way: a
// Google account seen for the first time gets a new user.

const router = express.Router();

router.use("/google", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// Starts a sign-in: the client ID for Google's button, and a one-time nonce
// that Google puts into the ID token, so a token can't be replayed. The
// same nonce goes into a cookie to compare against.
router.get("/google/config", (req, res) => {
    const { clientId } = googleConfig();
    const nonce = newGoogleNonce();
    res.cookie(GOOGLE_NONCE_COOKIE, nonce, {
        ...googleNonceCookieOptions(req),
        maxAge: GOOGLE_NONCE_LIFETIME_MS,
    });
    res.json({ clientId, nonce });
});

// Puts the verified Google account ({ sub, email }) into req.googleIdentity.
async function readGoogleIdentity(req, res, next) {
    const { clientId, origin } = googleConfig();
    const nonce = req.cookies[GOOGLE_NONCE_COOKIE];
    if (
        req.get("origin") !== origin ||
        !req.is("application/json") ||
        !validGoogleNonce(nonce) ||
        !sameNonce(nonce, req.body?.nonce)
    ) {
        return sendError(res, 403, "GOOGLE_RESTART", "Restart Google sign-in");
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
            clientId,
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

// A new user gets a random username, which they can change later. One
// that's taken is very unlikely, but then another one is tried. Returns
// null if another request created a user for this Google account first.
async function createUserWithRandomUsername(identity) {
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await createGoogleUser({
                ...identity,
                username: randomUsername(),
            });
        } catch (err) {
            if (err.code !== "23505" || attempt >= 5) throw err;
        }
    }
}

// Body: { credential, nonce }. Signs in the user of this Google account,
// creating it first if there is none. Responds with { user }.
router.post(
    "/google",
    signInRateLimit,
    readGoogleIdentity,
    async (req, res) => {
        if (req.user) {
            return sendError(
                res,
                409,
                "GOOGLE_ALREADY_SIGNED_IN",
                "Already signed in",
            );
        }

        const identity = req.googleIdentity;
        const user =
            (await findGoogleUser(identity)) ??
            (await createUserWithRandomUsername(identity)) ??
            (await findGoogleUser(identity));

        await deleteExpiredSessions();
        const { token, expiresAt } = await createSession(user.id);
        res.cookie(SESSION_COOKIE, token, {
            ...sessionCookieOptions(req),
            expires: expiresAt,
        });
        res.clearCookie(GOOGLE_NONCE_COOKIE, googleNonceCookieOptions(req));
        res.json({ user: toPublicUser(user) });
    },
);

router.post("/logout", async (req, res) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await deleteSession(token);
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(req));
    res.status(204).end();
});

export default router;
