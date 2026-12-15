import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { fetchLocations, fetchPriceStatus } from "../api/prices";
import ErrorMessage from "../components/ErrorMessage";

// New points appear as the price import geocodes addresses (about one a
// second during the first import), so the map asks for them again this often.
const REFRESH_MS = 60 * 1000;
const ZAGREB = [45.815, 15.982];
const COLOR_STORES = "#1d4ed8";
const COLOR_NO_STORES = "#9ca3af";

// The popup of an address: text only, as addresses come from the chains.
function popupContent(location, noStoresText) {
    const content = document.createElement("div");
    const line = (text) => {
        const element = document.createElement("div");
        element.textContent = text;
        content.append(element);
    };
    line(location.address);
    line([location.zipcode, location.city].filter(Boolean).join(" "));
    if (location.county) line(location.county);
    if (location.stores.length === 0) line(noStoresText);
    for (const store of location.stores) {
        line(
            `${store.chain} ${store.code}${store.type ? ` (${store.type})` : ""}`,
        );
    }
    return content;
}

// Every geocoded store address on an OpenStreetMap map, to see the price
// import's geocoding at work. Addresses with imported stores are blue; grey
// ones have none (outside PRICE_REGIONS, or their chain isn't imported yet).
export default function PriceMap() {
    const { t } = useTranslation();
    const element = useRef(null);
    const map = useRef(null); // { leaflet, markers }

    const locations = useQuery({
        queryKey: ["prices", "locations"],
        queryFn: fetchLocations,
        refetchInterval: REFRESH_MS,
    });
    const status = useQuery({
        queryKey: ["prices", "status"],
        queryFn: fetchPriceStatus,
        refetchInterval: REFRESH_MS,
    });

    // The map, made once.
    useEffect(() => {
        const leaflet = L.map(element.current).setView(ZAGREB, 10);
        // Without Leaflet's own credit ("Leaflet" and a flag) before the
        // map's. OpenStreetMap's credit stays: its licence and tile policy
        // require it.
        leaflet.attributionControl.setPrefix(false);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(leaflet);
        map.current = { leaflet, markers: L.layerGroup().addTo(leaflet) };
        return () => {
            leaflet.remove();
            map.current = null;
        };
    }, []);

    // The points, drawn again whenever new ones come.
    const noStoresText = t("map.noStores");
    useEffect(() => {
        if (!map.current || !locations.data) return;
        const { markers } = map.current;
        markers.clearLayers();
        for (const location of locations.data) {
            const hasStores = location.stores.length > 0;
            L.circleMarker([location.latitude, location.longitude], {
                radius: hasStores ? 7 : 5,
                color: hasStores ? COLOR_STORES : COLOR_NO_STORES,
                weight: 1,
                fillOpacity: 0.7,
            })
                .bindPopup(() => popupContent(location, noStoresText))
                .addTo(markers);
        }
    }, [locations.data, noStoresText]);

    const counts = status.data?.locations;
    return (
        <div className="grid gap-4">
            <h1>{t("map.title")}</h1>
            <p>{t("map.description")}</p>
            {counts && (
                <p role="status">
                    {t("map.progress", {
                        total: counts.total,
                        lookedUp: counts.lookedUp,
                        withPoint: counts.withPoint,
                        waiting: counts.total - counts.lookedUp,
                    })}
                </p>
            )}
            <ul className="map-legend">
                <li>
                    <span style={{ background: COLOR_STORES }} />
                    {t("map.withStores")}
                </li>
                <li>
                    <span style={{ background: COLOR_NO_STORES }} />
                    {t("map.withoutStores")}
                </li>
            </ul>
            <ErrorMessage error={locations.error ?? status.error} />
            <div ref={element} className="store-map" />
        </div>
    );
}
