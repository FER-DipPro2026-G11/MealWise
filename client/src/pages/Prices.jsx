import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { fetchPriceStatus, formatPrice, searchProducts } from "../api/prices";
import ErrorMessage from "../components/ErrorMessage";

// The URL's query parameters, the same as the API's (GET /api/prices/products).
const FILTERS = ["q", "chain", "minPrice", "maxPrice", "food", "sort", "page"];

// Products and their prices, searchable and filterable. The filters live in
// the URL, so a search can be bookmarked or shared, and Back goes back to it.
export default function Prices() {
    const { t, i18n } = useTranslation();
    const [searchParams, setSearchParams] = useSearchParams();
    const filters = Object.fromEntries(
        FILTERS.map((name) => [name, searchParams.get(name) ?? ""]),
    );
    const price = (cents) => formatPrice(cents, i18n.resolvedLanguage);

    const status = useQuery({
        queryKey: ["prices", "status"],
        queryFn: fetchPriceStatus,
    });
    const results = useQuery({
        queryKey: ["prices", "products", filters],
        queryFn: ({ signal }) => searchProducts(filters, { signal }),
        placeholderData: keepPreviousData, // no flicker between pages
    });

    // A new search starts again on the first page.
    function search(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const next = new URLSearchParams();
        for (const name of FILTERS) {
            const value = String(form.get(name) ?? "").trim();
            if (value) next.set(name, value);
        }
        setSearchParams(next);
    }

    function goToPage(page) {
        const next = new URLSearchParams(searchParams);
        next.set("page", String(page));
        setSearchParams(next);
    }

    const data = results.data;
    const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
    const chains = status.data?.chains ?? [];

    return (
        <div className="grid gap-6">
            <h1>{t("prices.title")}</h1>
            <p>{t("prices.description")}</p>

            <details>
                <summary>{t("prices.imported")}</summary>
                <ErrorMessage error={status.error} />
                {status.data && chains.length === 0 && (
                    <p>{t("prices.nothingImported")}</p>
                )}
                {chains.length > 0 && (
                    <div className="table-scroll">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>{t("prices.chain")}</th>
                                    <th>{t("prices.pricesFor")}</th>
                                    <th>{t("prices.stores")}</th>
                                    <th>{t("prices.products")}</th>
                                    <th>{t("prices.prices")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {chains.map((c) => (
                                    <tr key={c.chain}>
                                        <td>{c.chain}</td>
                                        <td>{c.archiveDate}</td>
                                        <td>{c.stores}</td>
                                        <td>{c.products}</td>
                                        <td>{c.prices}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </details>

            <form
                key={searchParams.toString()} // shows the URL's filters after Back
                onSubmit={search}
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
                <label>
                    {t("prices.search")}
                    <input
                        type="search"
                        name="q"
                        defaultValue={filters.q}
                        placeholder={t("prices.searchPlaceholder")}
                    />
                </label>
                <label>
                    {t("prices.chain")}
                    <select name="chain" defaultValue={filters.chain}>
                        <option value="">{t("prices.allChains")}</option>
                        {chains.map((c) => (
                            <option key={c.chain} value={c.chain}>
                                {c.chain}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    {t("prices.category")}
                    <select name="food" defaultValue={filters.food}>
                        <option value="">{t("prices.allProducts")}</option>
                        <option value="known">{t("prices.knownFood")}</option>
                        <option value="unknown">
                            {t("prices.unknownFood")}
                        </option>
                    </select>
                </label>
                <label>
                    {t("prices.minPrice")}
                    <input
                        type="number"
                        name="minPrice"
                        min="0"
                        step="0.01"
                        defaultValue={filters.minPrice}
                    />
                </label>
                <label>
                    {t("prices.maxPrice")}
                    <input
                        type="number"
                        name="maxPrice"
                        min="0"
                        step="0.01"
                        defaultValue={filters.maxPrice}
                    />
                </label>
                <label>
                    {t("prices.sort")}
                    <select name="sort" defaultValue={filters.sort}>
                        <option value="">{t("prices.sortName")}</option>
                        <option value="price">{t("prices.sortPrice")}</option>
                        <option value="-price">
                            {t("prices.sortPriceDesc")}
                        </option>
                        <option value="stores">{t("prices.sortStores")}</option>
                    </select>
                </label>
                <div>
                    <button type="submit" className="button-primary">
                        {t("prices.submit")}
                    </button>
                </div>
            </form>

            <ErrorMessage error={results.error} />
            {results.isPending && <p role="status">{t("common.loading")}</p>}

            {data && (
                <section className="grid gap-4" aria-busy={results.isFetching}>
                    <p role="status">
                        {t("prices.results", {
                            total: data.total,
                            page: data.page,
                            pages,
                        })}
                    </p>
                    {data.products.length === 0 ? (
                        <p>{t("prices.noResults")}</p>
                    ) : (
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>{t("prices.product")}</th>
                                        <th>{t("prices.brand")}</th>
                                        <th>{t("prices.quantity")}</th>
                                        <th>{t("prices.barcode")}</th>
                                        <th>{t("prices.category")}</th>
                                        <th>{t("prices.lowest")}</th>
                                        <th>{t("prices.highest")}</th>
                                        <th>{t("prices.stores")}</th>
                                        <th>{t("prices.byChain")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.products.map((p) => (
                                        <tr key={p.id}>
                                            <td>{p.name}</td>
                                            <td>{p.brand}</td>
                                            <td>
                                                {[p.quantity, p.unit]
                                                    .filter(Boolean)
                                                    .join(" ")}
                                            </td>
                                            <td>{p.barcode}</td>
                                            <td>
                                                {p.categoryKnown
                                                    ? t("prices.knownFood")
                                                    : t("prices.unknownFood")}
                                            </td>
                                            <td>{price(p.minPriceCents)}</td>
                                            <td>{price(p.maxPriceCents)}</td>
                                            <td>{p.stores}</td>
                                            <td>
                                                <ul>
                                                    {p.chains.map((c) => (
                                                        <li key={c.chain}>
                                                            {c.chain}:{" "}
                                                            {price(
                                                                c.minPriceCents,
                                                            )}
                                                            {c.maxPriceCents >
                                                                c.minPriceCents &&
                                                                ` – ${price(c.maxPriceCents)}`}{" "}
                                                            ({c.stores})
                                                        </li>
                                                    ))}
                                                </ul>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    <div className="flex flex-wrap gap-3">
                        <button
                            type="button"
                            disabled={data.page <= 1}
                            onClick={() => goToPage(data.page - 1)}
                        >
                            {t("prices.previous")}
                        </button>
                        <button
                            type="button"
                            disabled={data.page >= pages}
                            onClick={() => goToPage(data.page + 1)}
                        >
                            {t("prices.next")}
                        </button>
                    </div>
                </section>
            )}
        </div>
    );
}
