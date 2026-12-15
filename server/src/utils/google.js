import crypto from "node:crypto";
import { OAuth2Client } from "google-auth-library";

const client = new OAuth2Client();
export const GOOGLE_NONCE_COOKIE = "google_auth_nonce";
export const GOOGLE_NONCE_LIFETIME_MS = 10 * 60 * 1000;

// Google sign-in is always offered, so both are required: index.js calls
// this on start, and the server doesn't start without them. APP_ORIGIN is
// also checked on signing in and up with a password.
export function googleConfig() {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const origin = process.env.APP_ORIGIN?.trim();
    if (!clientId || !origin) {
        throw new Error("GOOGLE_CLIENT_ID and APP_ORIGIN must be set");
    }
    if (!URL.canParse(origin)) {
        throw new Error(`APP_ORIGIN must be a URL, got "${origin}"`);
    }
    return { clientId, origin: new URL(origin).origin };
}

export function newGoogleNonce() {
    return `${Date.now()}.${crypto.randomBytes(32).toString("base64url")}`;
}

export function validGoogleNonce(value) {
    if (
        typeof value !== "string" ||
        !/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(value)
    ) {
        return false;
    }
    const age = Date.now() - Number(value.split(".")[0]);
    return age >= 0 && age < GOOGLE_NONCE_LIFETIME_MS;
}

export function sameNonce(first, second) {
    if (typeof first !== "string" || typeof second !== "string") return false;
    const a = Buffer.from(first);
    const b = Buffer.from(second);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function googleNonceCookieOptions(req) {
    return {
        httpOnly: true,
        secure: req.secure,
        sameSite: "strict",
        path: "/api/auth/google",
    };
}

export async function verifyGoogleCredential(credential, audience, nonce) {
    const ticket = await client.verifyIdToken({
        idToken: credential,
        audience,
    });
    const payload = ticket.getPayload();
    if (
        !payload?.sub ||
        !payload.email ||
        payload.email_verified !== true ||
        !sameNonce(payload.nonce, nonce)
    ) {
        throw new Error("Invalid Google identity");
    }
    return { sub: payload.sub, email: payload.email };
}
