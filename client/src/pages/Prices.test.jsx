import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderApp } from "../test/render";
import { apiError, http, HttpResponse, server } from "../test/server";
import Prices from "./Prices";

const status = {
    chains: [
        {
            chain: "konzum",
            archiveDate: "2026-12-13",
            importedAt: "2026-12-13T15:10:00.000Z",
            stores: 184,
            products: 40502,
            prices: 1585380,
        },
        {
            chain: "spar",
            archiveDate: "2026-12-13",
            importedAt: "2026-12-13T15:08:00.000Z",
            stores: 62,
            products: 32786,
            prices: 812345,
        },
    ],
    products: 143000,
    locations: {
        total: 2627,
        lookedUp: 2627,
        withPoint: 2500,
        withCounty: 2600,
    },
};

const chocolate = {
    id: 1,
    barcode: "03045140105502",
    name: "ČOKOLADA MLIJEČNA 100g",
    brand: "Milka",
    unit: "kg",
    quantity: "0,1",
    categoryKnown: true,
    minPriceCents: 179,
    maxPriceCents: 199,
    stores: 2,
    chains: [
        { chain: "spar", minPriceCents: 179, maxPriceCents: 179, stores: 1 },
        { chain: "konzum", minPriceCents: 189, maxPriceCents: 199, stores: 2 },
    ],
};

// Answers the API with these products (and the status above). Returns the
// query parameters of each products request.
function fakePriceApi({
    products = [chocolate],
    total = products.length,
} = {}) {
    const searches = [];
    server.use(
        http.get("/api/prices/status", () => HttpResponse.json(status)),
        http.get("/api/prices/products", ({ request }) => {
            const params = new URL(request.url).searchParams;
            searches.push(Object.fromEntries(params));
            return HttpResponse.json({
                products,
                total,
                page: Number(params.get("page") ?? 1),
                pageSize: 50,
            });
        }),
    );
    return searches;
}

test("products are listed with their prices in each chain", async () => {
    fakePriceApi();
    renderApp(<Prices />, { user: null, route: "/prices" });

    const row = (await screen.findByText("ČOKOLADA MLIJEČNA 100g")).closest(
        "tr",
    );
    const cells = within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells).toEqual([
        "ČOKOLADA MLIJEČNA 100g",
        "Milka",
        "0,1 kg",
        "03045140105502",
        "Food or drink",
        "€1.79",
        "€1.99",
        "2",
        "spar: €1.79 (1)konzum: €1.89 – €1.99 (2)",
    ]);
    expect(
        screen.getByText("Products found: 1 · page 1 of 1"),
    ).toBeInTheDocument();
    // What's imported, for checking the import.
    expect(screen.getByRole("cell", { name: "1585380" })).toBeInTheDocument();
});

test("a search sends the filters and starts at the first page", async () => {
    const searches = fakePriceApi();
    const { actions } = renderApp(<Prices />, {
        user: null,
        route: "/prices?q=old&page=3",
    });
    await screen.findByText("ČOKOLADA MLIJEČNA 100g");
    expect(searches.at(-1)).toEqual({ q: "old", page: "3" });

    const search = screen.getByRole("searchbox", { name: "Search" });
    await actions.clear(search);
    await actions.type(search, "čokolada");
    // The chains come from the status.
    await actions.selectOptions(
        await screen.findByRole("combobox", { name: "Chain" }),
        "spar",
    );
    await actions.selectOptions(
        screen.getByRole("combobox", { name: "Category" }),
        "known",
    );
    await actions.type(
        screen.getByRole("spinbutton", { name: "Lowest price up to (€)" }),
        "2.5",
    );
    await actions.selectOptions(
        screen.getByRole("combobox", { name: "Sort by" }),
        "price",
    );
    await actions.click(screen.getByRole("button", { name: "Search" }));

    await expect
        .poll(() => searches.at(-1))
        .toEqual({
            q: "čokolada",
            chain: "spar",
            food: "known",
            maxPrice: "2.5",
            sort: "price",
        });
});

test("the next and previous pages", async () => {
    const searches = fakePriceApi({ total: 120 });
    const { actions } = renderApp(<Prices />, {
        user: null,
        route: "/prices?q=mlijeko",
    });
    await screen.findByText("Products found: 120 · page 1 of 3");
    expect(
        screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();

    await actions.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText("Products found: 120 · page 2 of 3");
    expect(searches.at(-1)).toEqual({ q: "mlijeko", page: "2" });
});

test("no products, and errors, are said so", async () => {
    fakePriceApi({ products: [] });
    renderApp(<Prices />, { user: null, route: "/prices?q=nothing" });
    expect(
        await screen.findByText("No products match these filters."),
    ).toBeInTheDocument();

    server.use(
        http.get("/api/prices/products", () =>
            apiError(429, "TOO_MANY_REQUESTS", { minutes: 3 }),
        ),
    );
    renderApp(<Prices />, { user: null, route: "/prices?q=again" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
        "Too many requests. Try again in 3 minutes.",
    );
});
