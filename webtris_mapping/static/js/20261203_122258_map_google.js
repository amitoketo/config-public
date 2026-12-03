/**
 * Google Maps adapter (see 20261203_122258_map_adapter.js for the interface).
 * This is the version to take back to the live WebTRIS site.
 *
 * Replaces the live site's deprecated pieces:
 *   google.maps.Marker (deprecated Feb 2024)  -> google.maps.marker.AdvancedMarkerElement
 *   <script ...&callback=initMap>             -> async load + google.maps.importLibrary()
 *   MarkerClusterer v1 (2010)                 -> Supercluster, driven by ClusterLayer
 *
 * AdvancedMarkerElement needs a Map ID as well as an API key. Google's
 * "DEMO_MAP_ID" works for testing; WebTRIS should create its own in Google
 * Cloud Console (Map management) and set WEBTRIS_MAP_GOOGLE_MAP_ID.
 */

/** Map ControlPosition names used by the page -> Google's constants. */
const POSITIONS = {
    topleft: "LEFT_TOP",
    topright: "RIGHT_TOP",
    bottomleft: "LEFT_BOTTOM",
    bottomright: "RIGHT_BOTTOM",
};

/**
 * Load the Maps JavaScript API once, asynchronously (`loading=async`, the
 * current recommended way), and resolve when `google.maps.importLibrary` is
 * available. A rejected key is reported through Google's gm_authFailure hook.
 */
function loadGoogleMaps(apiKey) {
    if (window.google?.maps?.importLibrary) return Promise.resolve();
    return new Promise((resolve, reject) => {
        window.__webtrisGoogleReady = resolve;
        window.gm_authFailure = () => reject(new Error("Google Maps rejected the API key (check its restrictions and enabled APIs)"));
        const params = new URLSearchParams({ key: apiKey, v: "weekly", loading: "async", callback: "__webtrisGoogleReady" });
        const tag = document.createElement("script");
        tag.src = `https://maps.googleapis.com/maps/api/js?${params}`;
        tag.async = true;
        tag.onerror = () => reject(new Error("could not load the Google Maps JavaScript API"));
        document.head.appendChild(tag);
    });
}

/**
 * @param {HTMLElement} container
 * @param {{view: Object, google: {apiKey: string, mapId: string}}} options
 */
export async function createGoogleMap(container, { view, google: settings }) {
    if (!settings?.apiKey) throw new Error("no Google Maps API key (set WEBTRIS_MAP_GOOGLE_API_KEY in .env)");
    await loadGoogleMaps(settings.apiKey);
    const { Map, InfoWindow } = await google.maps.importLibrary("maps");
    const { AdvancedMarkerElement } = await google.maps.importLibrary("marker");
    const { ControlPosition } = google.maps;

    const [[south, west], [north, east]] = view.maxBounds;
    const map = new Map(container, {
        center: { lat: view.center[0], lng: view.center[1] },
        zoom: view.zoom,
        minZoom: view.minZoom,
        maxZoom: view.maxZoom,
        mapId: settings.mapId || "DEMO_MAP_ID",
        restriction: { latLngBounds: { north, south, east, west }, strictBounds: false },
        gestureHandling: "greedy", // scroll-wheel zoom without Ctrl, as on the live site
        clickableIcons: false, // Google's own points of interest would compete with sites
        // Control positions as on the live site.
        mapTypeControl: true,
        mapTypeControlOptions: { position: ControlPosition.RIGHT_BOTTOM },
        zoomControl: true,
        zoomControlOptions: { position: ControlPosition.RIGHT_CENTER },
        streetViewControl: true,
        streetViewControlOptions: { position: ControlPosition.RIGHT_CENTER },
        scaleControl: true,
        fullscreenControl: false,
    });
    // getBounds() is undefined until the first render.
    await new Promise((resolve) => google.maps.event.addListenerOnce(map, "idle", resolve));

    let openWindow = null; // { infoWindow, fireClose }

    return {
        engine: "google",
        container,
        getZoom: () => map.getZoom(),
        getMaxZoom: () => view.maxZoom,
        getBounds(pad = 0) {
            const b = map.getBounds();
            const ne = b.getNorthEast();
            const sw = b.getSouthWest();
            const dLat = (ne.lat() - sw.lat()) * pad;
            const dLng = (ne.lng() - sw.lng()) * pad;
            return { west: sw.lng() - dLng, south: sw.lat() - dLat, east: ne.lng() + dLng, north: ne.lat() + dLat };
        },
        setView([lat, lon], zoom, { animate = true } = {}) {
            if (animate) {
                map.panTo({ lat, lng: lon });
                map.setZoom(zoom);
            } else {
                map.moveCamera({ center: { lat, lng: lon }, zoom });
            }
        },
        setZoom: (zoom) => map.setZoom(zoom),
        // "idle" fires once the camera has stopped after a pan or zoom.
        onViewChanged: (callback) => map.addListener("idle", callback),

        addMarker({ lat, lon, element, zIndex = 0 }) {
            // Advanced markers sit on the point by their bottom centre; the
            // wrapper shifts the element down by half so it is centred instead.
            const anchor = document.createElement("div");
            anchor.className = "wt-anchor wt-anchor--google";
            anchor.appendChild(element);
            return new AdvancedMarkerElement({ map, position: { lat, lng: lon }, content: anchor, zIndex });
        },
        removeMarker: (marker) => {
            marker.map = null;
        },

        openPopup([lat, lon], element, { title, onClose } = {}) {
            // One popup at a time, as in Leaflet: close the current one first.
            openWindow?.infoWindow.close();
            openWindow?.fireClose();

            // The InfoWindow header carries the title next to its close button,
            // so the card's own title is hidden (CSS: .wt-has-header).
            let header;
            if (title) {
                header = document.createElement("h3");
                header.className = "site-card__title wt-infowindow-title";
                header.textContent = title;
                element.classList.add("wt-has-header");
            }
            const infoWindow = new InfoWindow({
                content: element,
                headerContent: header,
                position: { lat, lng: lon },
                minWidth: 304, // the Leaflet popup's 290 plus the card's right padding
                maxWidth: 344,
            });
            let closed = false;
            const fireClose = () => {
                if (closed) return;
                closed = true;
                if (openWindow?.infoWindow === infoWindow) openWindow = null;
                onClose?.();
            };
            infoWindow.addListener("close", fireClose);
            infoWindow.addListener("closeclick", fireClose);
            infoWindow.open({ map, shouldFocus: false });
            openWindow = { infoWindow, fireClose };
            return {
                // Re-setting the same node makes the window re-measure its content.
                refresh: () => infoWindow.setContent(element),
                close: () => {
                    infoWindow.close();
                    fireClose();
                },
            };
        },

        addControl(element, position) {
            element.classList.add("wt-control--google"); // Google controls have no outer margin
            map.controls[ControlPosition[POSITIONS[position] ?? "LEFT_BOTTOM"]].push(element);
        },
    };
}
