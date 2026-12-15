import express from "express";
import {
    SESSION_COOKIE,
    requireAppOrigin,
    requireAuth,
    requireCurrentPassword,
    requireSignedOut,
    sessionCookieOptions,
} from "../middleware/auth.js";
import {
    passwordCheckRateLimit,
    registerRateLimit,
    signInRateLimit,
    usernameSignInRateLimit,
} from "../middleware/rateLimit.js";
import {
    CHECK_VIOLATION,
    UNIQUE_VIOLATION,
    createGoogleUser,
    createPasswordUser,
    findGoogleUser,
    findUserByUsername,
    linkGoogle,
    setPasswordHash,
    unlinkGoogle,
} from "../repositories/userRepository.js";
import {
    createSession,
    deleteExpiredSessions,
    deleteOtherSessions,
    deleteSession,
} from "../repositories/sessionRepository.js";
import {
    cleanText,
    isValidUsername,
    randomUsername,
    sendInvalidUsername,
} from "../utils/credentials.js";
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
import {
    PASSWORD_MAX_LENGTH,
    cleanPassword,
    hashPassword,
    isValidPassword,
    sendInvalidPassword,
    verifyNoPassword,
    verifyPassword,
} from "../utils/password.js";
import { sendError } from "../utils/apiError.js";
import { toPublicUser } from "../utils/user.js";

// Signing in, up and out, and the ways a user signs in. A user has a
// password, a linked Google account, or both (the database makes sure
// there's always at least one):
// - Signing up with a username and password makes a user without Google.
// - Signing in with Google signs in the user of that Google account, or
//   signs up a new one (with a random username) the first time.
// - A signed-in user can link a Google account, set or change a password,
//   and remove either one while they have the other.

const router = express.Router();

// --- Google ---------------------------------------------------------------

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
            if (err.code !== UNIQUE_VIOLATION || attempt >= 5) throw err;
        }
    }
}

// Body: { credential, nonce }. Signs in the user of this Google account,
// creating it first if there is none. Responds with { user }.
router.post(
    "/google",
    signInRateLimit,
    requireSignedOut,
    readGoogleIdentity,
    async (req, res) => {
        const identity = req.googleIdentity;
        const user =
            (await findGoogleUser(identity)) ??
            (await createUserWithRandomUsername(identity)) ??
            (await findGoogleUser(identity));

        await startSession(req, res, user);
        res.clearCookie(GOOGLE_NONCE_COOKIE, googleNonceCookieOptions(req));
        res.json({ user: toPublicUser(user) });
    },
);

// Body: { credential, nonce }, as for signing in with Google. Links that
// Google account to the signed-in user, who can then sign in with it.
// Responds with { user }.
router.post(
    "/google/link",
    signInRateLimit,
    requireAuth,
    readGoogleIdentity,
    async (req, res) => {
        let user;
        try {
            user = await linkGoogle(req.user.id, req.googleIdentity);
        } catch (err) {
            if (err.code !== UNIQUE_VIOLATION) throw err;
            return sendError(
                res,
                409,
                "GOOGLE_ACCOUNT_IN_USE",
                "This Google account belongs to another user",
            );
        }
        if (!user) {
            return sendError(
                res,
                409,
                "GOOGLE_ALREADY_LINKED",
                "A Google account is already linked",
            );
        }
        res.clearCookie(GOOGLE_NONCE_COOKIE, googleNonceCookieOptions(req));
        res.json({ user: toPublicUser(user) });
    },
);

// Body: { currentPassword }. Unlinks the user's Google account; only for
// users with a password, who then sign in with it. Responds with { user }.
router.delete(
    "/google/link",
    requireAuth,
    passwordCheckRateLimit,
    requireCurrentPassword,
    async (req, res) => {
        if (req.user.googleEmail === null) {
            return res.json({ user: toPublicUser(req.user) });
        }
        if (!req.user.hasPassword) return sendLastSignInMethod(res);
        let user;
        try {
            user = await unlinkGoogle(req.user.id);
        } catch (err) {
            if (err.code !== CHECK_VIOLATION) throw err;
            return sendLastSignInMethod(res);
        }
        res.json({ user: toPublicUser(user) });
    },
);

// --- Username and password ------------------------------------------------

// Body: { username, password }. Creates a user who signs in with these, and
// signs them in. Responds with { user }.
router.post(
    "/register",
    signInRateLimit,
    requireAppOrigin,
    requireSignedOut,
    registerRateLimit,
    async (req, res) => {
        const username = cleanText(req.body?.username);
        const password = cleanPassword(req.body?.password);
        if (!isValidUsername(username)) return sendInvalidUsername(res);
        if (!isValidPassword(password)) return sendInvalidPassword(res);

        let user;
        try {
            user = await createPasswordUser({
                username,
                passwordHash: await hashPassword(password),
            });
        } catch (err) {
            if (err.code !== UNIQUE_VIOLATION) throw err;
            return sendError(
                res,
                409,
                "USERNAME_TAKEN",
                "Username is already taken",
            );
        }

        await startSession(req, res, user);
        res.status(201).json({ user: toPublicUser(user) });
    },
);

// Body: { username, password }. The username in any case. Responds with
// { user }. A wrong username and a wrong password get the same answer, in
// the same time.
router.post(
    "/login",
    signInRateLimit,
    requireAppOrigin,
    requireSignedOut,
    usernameSignInRateLimit,
    async (req, res) => {
        const username = cleanText(req.body?.username);
        const password = cleanPassword(req.body?.password);
        const found = username ? await findUserByUsername(username) : null;

        let correct = false;
        if (password.length > PASSWORD_MAX_LENGTH) {
            correct = false; // longer than any password; not worth hashing
        } else if (found?.passwordHash) {
            correct = await verifyPassword(password, found.passwordHash);
        } else {
            await verifyNoPassword(password);
        }
        if (!correct) {
            return sendError(
                res,
                401,
                "WRONG_CREDENTIALS",
                "Wrong username or password",
            );
        }

        await startSession(req, res, found);
        res.json({ user: toPublicUser(found) });
    },
);

// Body: { currentPassword, newPassword }. Sets the user's password, or
// changes it: then currentPassword must be the one they have, and all
// their other sessions end (in case someone else knew the old one).
// Responds with { user }.
router.put(
    "/password",
    requireAuth,
    passwordCheckRateLimit,
    requireCurrentPassword,
    async (req, res) => {
        const password = cleanPassword(req.body?.newPassword);
        if (!isValidPassword(password)) return sendInvalidPassword(res);

        const user = await setPasswordHash(
            req.user.id,
            await hashPassword(password),
        );
        if (req.user.hasPassword) {
            await deleteOtherSessions(req.user.id, req.cookies[SESSION_COOKIE]);
        }
        res.json({ user: toPublicUser(user) });
    },
);

// Body: { currentPassword }. Removes the user's password; only for users
// with a linked Google account, who then sign in with Google. Responds with
// { user }.
router.delete(
    "/password",
    requireAuth,
    passwordCheckRateLimit,
    requireCurrentPassword,
    async (req, res) => {
        if (!req.user.hasPassword) {
            return res.json({ user: toPublicUser(req.user) });
        }
        if (req.user.googleEmail === null) return sendLastSignInMethod(res);
        let user;
        try {
            user = await setPasswordHash(req.user.id, null);
        } catch (err) {
            if (err.code !== CHECK_VIOLATION) throw err;
            return sendLastSignInMethod(res);
        }
        res.json({ user: toPublicUser(user) });
    },
);

function sendLastSignInMethod(res) {
    return sendError(
        res,
        409,
        "LAST_SIGN_IN_METHOD",
        "The only way left to sign in can't be removed",
    );
}

// --- Sessions -------------------------------------------------------------

// Signs the user in: a new session, in a cookie.
async function startSession(req, res, user) {
    await deleteExpiredSessions();
    const { token, expiresAt } = await createSession(user.id);
    res.cookie(SESSION_COOKIE, token, {
        ...sessionCookieOptions(req),
        expires: expiresAt,
    });
}

router.post("/logout", async (req, res) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await deleteSession(token);
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(req));
    res.status(204).end();
});

export default router;
