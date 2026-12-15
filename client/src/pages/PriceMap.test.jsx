import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderApp } from "../test/render";
import { apiError, http, HttpResponse, server } from "../test/server";
import PriceMap from "./PriceMap";

const locations = [
    {
        id: 1,
        address: "Ilica 1",
        city: "Zagreb",
        zipcode: "10000",
        county: "HR-21",
        latitude: 45.81,
        longitude: 15.97,
        stores: [{ id: 1, chain: "konzum", code: "0001", type: "super" }],
    },
    {
        id: 2,
        address: "Riva 5",
        city: "Split",
        zipcode: "21000",
        county: "HR-17",
        latitude: 43.5,
        longitude: 16.44,
        stores: [],
    },
];

function fakePriceApi() {
    server.use(
        http.get("/api/prices/locations", () =>
            HttpResponse.json({ locations }),
        ),
        http.get("/api/prices/status", () =>
            HttpResponse.json({
                chains: [],
                products: 0,
                locations: {
                    total: 2627,
                    lookedUp: 1200,
                    withPoint: 1150,
                    withCounty: 1190,
                },
            }),
        ),
    );
}

test("every geocoded address is a point: blue with imported stores, grey without", async () => {
    fakePriceApi();
    const { container } = renderApp(<PriceMap />, {
        user: null,
        route: "/prices/map",
    });
    // How far geocoding has got.
    expect(
        await screen.findByText(
            "Addresses: 2627 · looked up: 1200 · on the map: 1150 · still waiting: 1427",
        ),
    ).toBeInTheDocument();

    // Leaflet draws each point as an SVG path.
    await expect
        .poll(() => container.querySelectorAll("path.leaflet-interactive"))
        .toHaveLength(2);
    const colors = [
        ...container.querySelectorAll("path.leaflet-interactive"),
    ].map((path) => path.getAttribute("stroke"));
    expect(colors).toEqual(["#1d4ed8", "#9ca3af"]);
    // OpenStreetMap is credited, without Leaflet's own credit before it.
    const credit = container.querySelector(".leaflet-control-attribution");
    expect(credit).toHaveTextContent(/^© OpenStreetMap contributors$/);
    expect(credit).not.toHaveTextContent("Leaflet");
});

test("if the addresses can't be loaded, it says so", async () => {
    fakePriceApi();
    server.use(
        http.get("/api/prices/locations", () => apiError(500, "SERVER_ERROR")),
    );
    renderApp(<PriceMap />, { user: null, route: "/prices/map" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "We could not complete your request.",
    );
});
