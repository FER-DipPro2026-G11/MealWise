import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { errorBody } from "../utils/apiError.js";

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

// Stops one machine from flooding Google sign-in (each attempt verifies a
// token and may create an account). Loose, because many users can share
// one public IP (NAT: dorms, mobile networks), and a normal sign-in takes
// only one or two requests.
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
