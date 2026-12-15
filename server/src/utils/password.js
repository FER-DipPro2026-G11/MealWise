import crypto from "node:crypto";
import { promisify } from "node:util";
import { sendError } from "./apiError.js";

// Passwords are hashed with argon2id (built into Node's crypto), each with
// its own random salt, so equal passwords get different hashes and
// precomputed (rainbow) tables are useless. The hash is stored in the
// standard PHC format, which also holds the salt and the parameters it was
// made with:
//
//   $argon2id$v=19$m=19456,t=2,p=1$<salt, base64>$<hash, base64>
//
// so the parameters can be raised later without breaking stored hashes.

const argon2 = promisify(crypto.argon2);

// OWASP's recommended minimum for argon2id: 19 MiB of memory, 2 passes, 1
// thread. Takes some tens of milliseconds, and little enough memory for a
// small server.
const PARAMS = { memory: 19456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const VERSION = 19; // argon2 version 1.3, the only one Node makes

export const PASSWORD_MIN_LENGTH = 8;
// Long enough for any passphrase or password manager, short enough that
// nobody can make the server hash megabytes.
export const PASSWORD_MAX_LENGTH = 128;

// The password as it's hashed: not trimmed (spaces count), but letters
// like "č" in one form however they were typed. "" if not a string.
export function cleanPassword(value) {
    return typeof value === "string" ? value.normalize("NFC") : "";
}

// Lengths count JavaScript characters (UTF-16 units), as the browser's
// minlength and maxlength do.
export function isValidPassword(password) {
    return (
        password.length >= PASSWORD_MIN_LENGTH &&
        password.length <= PASSWORD_MAX_LENGTH
    );
}

export function sendInvalidPassword(res) {
    return sendError(
        res,
        400,
        "INVALID_PASSWORD",
        `Password must be ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters`,
        { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH },
    );
}

function hash(password, salt, { memory, passes, parallelism }, tagLength) {
    return argon2("argon2id", {
        message: password,
        nonce: salt,
        memory,
        passes,
        parallelism,
        tagLength,
    });
}

const b64 = (buffer) => buffer.toString("base64").replace(/=+$/, "");

export async function hashPassword(password) {
    const salt = crypto.randomBytes(SALT_BYTES);
    const key = await hash(password, salt, PARAMS, HASH_BYTES);
    const { memory: m, passes: t, parallelism: p } = PARAMS;
    return `$argon2id$v=${VERSION}$m=${m},t=${t},p=${p}$${b64(salt)}$${b64(key)}`;
}

const PHC_PATTERN =
    /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

// Whether the password matches a hash made by hashPassword (with any
// parameters). A malformed hash matches nothing.
export async function verifyPassword(password, stored) {
    const match = PHC_PATTERN.exec(stored ?? "");
    if (!match) return false;
    const [, memory, passes, parallelism, salt, expected] = match;
    const expectedKey = Buffer.from(expected, "base64");
    let key;
    try {
        key = await hash(
            password,
            Buffer.from(salt, "base64"),
            {
                memory: Number(memory),
                passes: Number(passes),
                parallelism: Number(parallelism),
            },
            expectedKey.length,
        );
    } catch {
        return false; // parameters Node refuses
    }
    return crypto.timingSafeEqual(key, expectedKey);
}

// A hash of a random password, to check passwords against when there's no
// user to check them against: then a wrong username takes as long to
// answer as a wrong password, and the timing doesn't tell which it was.
let dummyHash;
export async function verifyNoPassword(password) {
    dummyHash ??= hashPassword(crypto.randomBytes(16).toString("hex"));
    await verifyPassword(password, await dummyHash);
    return false;
}
