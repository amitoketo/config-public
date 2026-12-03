/**
 * Leaflet adapter (see 20261203_122258_map_adapter.js for the interface).
 * Used locally: keyless background tiles, no Google account needed.
 */

const LEAFLET_JS = "/static/vendor/leaflet/leaflet.js";
const LEAFLET_CSS = "/static/vendor/leaflet/leaflet.css";

/** Load a script once; resolves when it has run. */
function loadScript(src) {
    return new Promise((resolve, reject) => {
        const tag = document.createElement("script");
        tag.src = src;
        tag.onload = resolve;
        tag.onerror = () => reject(new Error(`could not load ${src}`));
        document.head.appendChild(tag);
    });
}

/** Load a stylesheet once; resolves when it has applied. */
function loadCss(href) {
    return new Promise((resolve, reject) => {
        const tag = document.createElement("link");
        tag.rel = "stylesheet";
        tag.href = href;
        tag.onload = resolve;
        tag.onerror = () => reject(new Error(`could not load ${href}`));
        document.head.appendChild(tag);
    });
}

/**
 * @param {HTMLElement} container
 * @param {{view: Object, basemaps: Object[]}} options
 */
export async function createLeafletMap(container, { view, basemaps = [] }) {
    if (!window.L) await Promise.all([loadCss(LEAFLET_CSS), loadScript(LEAFLET_JS)]);

    const map = L.map(container, {
        center: view.center,
        zoom: view.zoom,
        minZoom: view.minZoom,
        maxZoom: view.maxZoom,
        maxBounds: view.maxBounds,
        maxBoundsViscosity: 0.8,
        zoomControl: false, // re-added on the right, where the live site has it
    });
    L.control.zoom({ position: "topright" }).addTo(map);
    L.control.scale({ position: "bottomright" }).addTo(map);

    // Background maps from /api/config; tiles past a provider's deepest zoom
    // are scaled up rather than left blank.
    const layers = {};
    basemaps.forEach((b, i) => {
        const options = { attribution: b.attribution, maxZoom: view.maxZoom, maxNativeZoom: b.max_native_zoom };
        const base = L.tileLayer(b.url, options);
        // A base with a separate labels layer is switched as one unit.
        layers[b.name] = b.labels_url ? L.layerGroup([base, L.tileLayer(b.labels_url, { ...options, attribution: "" })]) : base;
        if (i === 0) layers[b.name].addTo(map);
    });
    if (basemaps.length > 1) L.control.layers(layers, null, { position: "topright" }).addTo(map);

    return {
        engine: "leaflet",
        container,
        getZoom: () => map.getZoom(),
        getMaxZoom: () => map.getMaxZoom(),
        getBounds(pad = 0) {
            const b = map.getBounds().pad(pad);
            return { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
        },
        setView: (latlng, zoom, { animate = true } = {}) => map.setView(latlng, zoom, { animate }),
        setZoom: (zoom) => map.setZoom(zoom),
        // "moveend" fires after every pan and every zoom, once the animation ends.
        onViewChanged: (callback) => map.on("moveend", callback),

        addMarker({ lat, lon, element, zIndex = 0 }) {
            // A zero-size host at the point; the wrapper centres the element on it.
            const anchor = document.createElement("div");
            anchor.className = "wt-anchor wt-anchor--leaflet";
            anchor.appendChild(element);
            const icon = L.divIcon({ className: "wt-marker-host", html: anchor, iconSize: [0, 0], iconAnchor: [0, 0] });
            // interactive: Leaflet only lets pointer events reach interactive markers.
            // keyboard: false, because the element is focusable itself.
            return L.marker([lat, lon], { icon, interactive: true, keyboard: false, zIndexOffset: zIndex }).addTo(map);
        },
        removeMarker: (marker) => marker.remove(),

        openPopup(latlng, element, { onClose } = {}) {
            const popup = L.popup({
                className: "site-popup",
                minWidth: 290,
                maxWidth: 320,
                autoPanPaddingTopLeft: [20, 70],
                autoPanPaddingBottomRight: [20, 20],
            })
                .setLatLng(latlng)
                .setContent(element)
                .openOn(map); // closes any other popup first, which fires its "remove"
            popup.on("remove", () => onClose?.());
            return { refresh: () => popup.update(), close: () => map.closePopup(popup) };
        },

        addControl(element, position) {
            const Control = L.Control.extend({
                options: { position },
                onAdd() {
                    // Clicks and scrolls on the control must not move the map.
                    L.DomEvent.disableClickPropagation(element);
                    L.DomEvent.disableScrollPropagation(element);
                    return element;
                },
            });
            new Control().addTo(map);
        },
    };
}
