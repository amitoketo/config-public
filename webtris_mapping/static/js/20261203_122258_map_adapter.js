/**
 * Map adapter: the only place the page touches a mapping library.
 *
 * Markers, clusters, popups and the legend all build plain DOM elements and
 * hand them to an adapter, so the same code runs on Leaflet (local, keyless)
 * and on the Google Maps JavaScript API (what the live WebTRIS site uses).
 * Moving this to WebTRIS means keeping the Google adapter and dropping the
 * Leaflet one; nothing else changes.
 *
 * Every adapter returns an object with this shape:
 *
 *   engine                         "leaflet" | "google"
 *   container                      the map's DOM element
 *   getZoom() / getMaxZoom()       current / maximum zoom level
 *   getBounds(pad)                 { west, south, east, north } in degrees,
 *                                  grown by `pad` (a fraction) on every side
 *   setView([lat, lon], zoom, { animate })
 *   setZoom(zoom)                  zoom about the current centre
 *   onViewChanged(callback)        called once a pan or zoom has settled
 *   addMarker({ lat, lon, element, zIndex }) -> handle
 *                                  `element` is centred on the point; the
 *                                  element handles its own clicks and hover
 *   removeMarker(handle)
 *   openPopup([lat, lon], element, { title, onClose }) -> { refresh(), close() }
 *                                  at most one popup is open; opening another
 *                                  closes it and calls its onClose
 *   addControl(element, position)  "topleft" | "topright" | "bottomleft" | "bottomright"
 */

/**
 * Create the adapter for `engine`. Libraries are loaded on demand, so the
 * Google page never downloads Leaflet and the Leaflet page never needs a key.
 *
 * @param {"leaflet"|"google"} engine
 * @param {HTMLElement} container
 * @param {Object} options { view, basemaps, google: { apiKey, mapId } }
 */
export async function createMapAdapter(engine, container, options) {
    if (engine === "google") {
        const { createGoogleMap } = await import("./20261203_122258_map_google.js");
        return createGoogleMap(container, options);
    }
    const { createLeafletMap } = await import("./20261203_122258_map_leaflet.js");
    return createLeafletMap(container, options);
}
