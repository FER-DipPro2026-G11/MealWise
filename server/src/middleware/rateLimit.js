import crypto from "node:crypto";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { SESSION_COOKIE } from "./auth.js";
import { errorBody } from "../utils/apiError.js";
import { cleanText } from "../utils/credentials.js";

// counters are kept in memory

const MINUTE = 60 * 1000;

// Response body for a blocked request; the frontend shows the translated
// text for `code`, including how many minutes are left.
function limitMessage(code, text) {
    return (req) => {
        const msLeft = req.rateLimit.resetTime - Date.now();
        const minutes = Math.max(1, Math.ceil(msLeft / MINUTE));
        return errorBody(code, `${text}. Try again in ${minutes} min`, {
            minutes,
        });
    };
}

// IPv6 users typically control a whole address block, so ipKeyGenerator
// counts the block (/56) instead of each single address.
const ipKey = (req) => ipKeyGenerator(req.ip);

// Stops one machine from flooding signing in and up (each attempt verifies
// a Google token or hashes a password, and may create an account). Loose,
// because many users can share one public IP (NAT: dorms, mobile
// networks), and a normal sign-in takes only one or two requests.
export const signInRateLimit = rateLimit({
    windowMs: 15 * MINUTE,
    limit: 100,
    keyGenerator: ipKey,
    message: limitMessage(
        "TOO_MANY_SIGN_IN_ATTEMPTS",
        "Too many sign-in attempts",
    ),
    standardHeaders: "draft-8",
    legacyHeaders: false,
});

// Stops guessing one user's password from many machines: after 10 wrong
// passwords for a username, signing in with a password as them is refused
// for 15 minutes (successful sign-ins don't count). Someone can lock a
// user out like this, but only of password sign-in, and only for a while.
export const usernameSignInRateLimit = rateLimit({
    windowMs: 15 * MINUTE,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => cleanText(req.body?.username).toLowerCase(),
    message: limitMessage(
        "TOO_MANY_SIGN_IN_ATTEMPTS",
        "Too many sign-in attempts",
    ),
    standardHeaders: "draft-8",
    legacyHeaders: false,
});

// Stops one machine from creating lots of accounts: 10 per hour (attempts
// that fail, e.g. on a taken username, don't count).
export const registerRateLimit = rateLimit({
    windowMs: 60 * MINUTE,
    limit: 10,
    skipFailedRequests: true,
    keyGenerator: ipKey,
    message: limitMessage(
        "TOO_MANY_REGISTRATIONS",
        "Too many accounts created",
    ),
    standardHeaders: "draft-8",
    legacyHeaders: false,
});

// For signed-in requests that check the user's password (changing it,
// unlinking Google, deleting the account): someone with a stolen session
// can't guess the password. 10 wrong passwords per session in 15 minutes;
// a new session needs signing in, and the user's other sessions (their
// other devices) aren't blocked.
export const passwordCheckRateLimit = rateLimit({
    windowMs: 15 * MINUTE,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) =>
        crypto
            .createHash("sha256")
            .update(req.cookies[SESSION_COOKIE])
            .digest("base64url"),
    message: limitMessage(
        "TOO_MANY_PASSWORD_ATTEMPTS",
        "Too many wrong passwords",
    ),
    standardHeaders: "draft-8",
    legacyHeaders: false,
});

// The public price API: anyone can query it, and each search reads a lot of
// the (small, shared) database. Loose enough for people browsing and the
// store map refreshing itself, not for scraping everything quickly.
export const priceApiRateLimit = rateLimit({
    windowMs: 15 * MINUTE,
    limit: 1000,
    keyGenerator: ipKey,
    message: limitMessage("TOO_MANY_REQUESTS", "Too many requests"),
    standardHeaders: "draft-8",
    legacyHeaders: false,
});
