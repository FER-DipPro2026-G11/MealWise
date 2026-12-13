import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { createGeocoder } from "../src/prices/geocoder.js";

// Finding store addresses with Nominatim (prices/geocoder.js). Nominatim is
// faked: these tests check what's asked and how answers are read.

afterEach(() => mock.restoreAll());

// A place as Nominatim returns it (format=jsonv2, addressdetails=1).
const place = (address) => ({
    lat: "45.8275",
    lon: "15.9793",
    address: {
        road: "Medveščak",
        city: "Grad Zagreb",
        "ISO3166-2-lvl4": "HR-21",
        postcode: "10000",
        country_code: "hr",
        ...address,
    },
});

// Fakes Nominatim: answers[i] is the list of places for the i-th request.
// Returns the mock; its calls' arguments are [url, init].
function fakeNominatim(...answers) {
    let i = 0;
    return mock.method(globalThis, "fetch", async () =>
        Response.json(answers[i++] ?? []),
    );
}

const geocoder = (options) =>
    createGeocoder({
        userAgent: "MealWise (test)",
        minIntervalMs: 0,
        ...options,
    });
const params = (call) =>
    Object.fromEntries(new URL(call.arguments[0]).searchParams);

test("an address is looked up by street, city and zipcode", async () => {
    const fetch = fakeNominatim([place()]);
    const result = await geocoder({ email: "dev@example.com" })({
        address: "Medveščak 111",
        city: "Zagreb",
        zipcode: "10000",
    });
    assert.deepEqual(result, {
        latitude: 45.8275,
        longitude: 15.9793,
        county: "HR-21",
        zipcode: "10000",
    });
    const [call] = fetch.mock.calls;
    assert.deepEqual(params(call), {
        street: "Medveščak 111",
        city: "Zagreb",
        postalcode: "10000",
        countrycodes: "hr",
        addressdetails: "1",
        limit: "1",
        format: "jsonv2",
        email: "dev@example.com",
    });
    assert.equal(call.arguments[1].headers["User-Agent"], "MealWise (test)");
});

test("if the address isn't found, it's tried without the zipcode, then only the city", async () => {
    const fetch = fakeNominatim([], [], [place({ postcode: "47 201" })]);
    const result = await geocoder()({
        address: "Nepostojeća 1",
        city: "Draganić",
        zipcode: "47000",
    });
    // Only the city was found: its county and zipcode, but no point to map.
    assert.deepEqual(result, {
        latitude: null,
        longitude: null,
        county: "HR-21",
        zipcode: "47201",
    });
    assert.deepEqual(
        fetch.mock.calls.map((call) => {
            const { street, city, postalcode } = params(call);
            return { street, city, postalcode };
        }),
        [
            { street: "Nepostojeća 1", city: "Draganić", postalcode: "47000" },
            {
                street: "Nepostojeća 1",
                city: "Draganić",
                postalcode: undefined,
            },
            { street: undefined, city: "Draganić", postalcode: "47000" },
        ],
    );
});

test("an address whose city isn't found either gives null", async () => {
    const fetch = fakeNominatim();
    const result = await geocoder()({ address: "Ulica 1", city: "Nigdjevo" });
    assert.equal(result, null);
    assert.equal(fetch.mock.callCount(), 2); // without a zipcode, nothing to drop
});

test("odd answers are left out rather than saved", async () => {
    fakeNominatim([place({ "ISO3166-2-lvl4": undefined, postcode: "HR-10" })]);
    const result = await geocoder()({ address: "Ilica 1", city: "Zagreb" });
    assert.deepEqual(result, {
        latitude: 45.8275,
        longitude: 15.9793,
        county: null,
        zipcode: null,
    });
});

test("an HTTP error from Nominatim is thrown, not taken as not found", async () => {
    mock.method(
        globalThis,
        "fetch",
        async () => new Response("", { status: 429 }),
    );
    await assert.rejects(
        geocoder()({ address: "Ilica 1", city: "Zagreb" }),
        /HTTP 429/,
    );
});

test("requests are at least the set interval apart", async () => {
    const times = [];
    mock.method(globalThis, "fetch", async () => {
        times.push(Date.now());
        return Response.json([]);
    });
    await geocoder({ minIntervalMs: 50 })({
        address: "Ilica 1",
        city: "Zagreb",
    });
    assert.equal(times.length, 2);
    assert.ok(times[1] - times[0] >= 45, `${times[1] - times[0]} ms apart`);
});
