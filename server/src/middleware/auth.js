import { findUserBySessionToken } from "../repositories/sessionRepository.js";
import { findPasswordHash } from "../repositories/userRepository.js";
import { sendError } from "../utils/apiError.js";
import { googleConfig } from "../utils/google.js";
import { cleanPassword, verifyPassword } from "../utils/password.js";

export const SESSION_COOKIE = "session";

export function sessionCookieOptions(req) {
    return {
        httpOnly: true, // not readable from JavaScript, so XSS can't steal it
        secure: req.secure, // HTTPS-only on Render; plain HTTP works on localhost
        sameSite: "lax", // not sent on cross-site POSTs (CSRF protection)
        path: "/api", // only sent to API routes, not with static files
    };
}

// Loads the logged-in user (if any) into req.user, based on the session cookie.
export async function loadUser(req, res, next) {
    const token = req.cookies[SESSION_COOKIE];
    req.user = token ? await findUserBySessionToken(token) : null;

    // Expired or deleted session: remove the stale cookie from the browser.
    if (token && !req.user) {
        res.clearCookie(SESSION_COOKIE, sessionCookieOptions(req));
    }
    next();
}

// Add to any route that requires a logged-in user.
export function requireAuth(req, res, next) {
    if (!req.user) {
        return sendError(res, 401, "NOT_AUTHENTICATED", "Not logged in");
    }
    next();
}

// Add to routes that need a logged-out visitor (signing in and up).
export function requireSignedOut(req, res, next) {
    if (req.user) {
        return sendError(res, 409, "ALREADY_SIGNED_IN", "Already signed in");
    }
    next();
}

// For signing in and up with a password: only the app's own page may send
// these, as JSON. The session cookie's SameSite stops other sites from
// sending requests as a signed-in user, but these need no cookie, so
// without this another site could sign a visitor in to an account of its
// choosing.
export function requireAppOrigin(req, res, next) {
    if (
        req.get("origin") !== googleConfig().origin ||
        !req.is("application/json")
    ) {
        return sendError(
            res,
            403,
            "INVALID_ORIGIN",
            "Requests must come from the app, as JSON",
        );
    }
    next();
}

// For requests that change how the user signs in or delete their account:
// a user who has a password must send it as currentPassword too, so a
// stolen session alone isn't enough. Users without one (Google only) pass.
export async function requireCurrentPassword(req, res, next) {
    if (!req.user.hasPassword) return next();
    const correct = await verifyPassword(
        cleanPassword(req.body?.currentPassword),
        await findPasswordHash(req.user.id),
    );
    if (!correct) {
        return sendError(res, 403, "WRONG_PASSWORD", "Wrong password");
    }
    next();
}
