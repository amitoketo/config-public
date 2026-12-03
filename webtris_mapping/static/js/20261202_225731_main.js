/**
 * Entry point: creates the map, loads the sites, and wires markers, clusters,
 * popups and the legend together. Each of those lives in its own module.
 *
 * Flow (the live site's initMap + loadLayers + displayLayer):
 *   1. pick the map engine and create the map through its adapter
 *   2. fetch the four site layers in parallel
 *   3. group sites sharing a location into stacks, build the cluster index
 *   4. redraw on every pan/zoom (ClusterLayer)
 *   5. clicking a site opens its popup; ?site=<id> opens one on load
 *
 * Engine: `?map=google` or `?map=leaflet` in the URL, otherwise
 * WEBTRIS_MAP_ENGINE from .env (default leaflet). Only the adapter differs.
 */

import { ENABLED_LAYERS, MAP_VIEW, SITE_FOCUS_ZOOM, SITE_TYPES } from "./20261202_225731_config.js";
import { fetchLayer } from "./20261202_225731_api.js";
import { findSite, groupIntoStacks, parseLayer } from "./20261202_225731_sites.js";
import { createPointMarker, markSelected } from "./20261202_225731_markers.js";
import { ClusterLayer } from "./20261202_225731_clusters.js";
import { openSitePopup, openStackPopup } from "./20261202_225731_popup.js";
import { addLegend } from "./20261202_225731_legend.js";
import { hideLoading, showLoading, toast } from "./20261202_225731_ui.js";
import { createMapAdapter } from "./20261203_122258_map_adapter.js";
import { hideTooltip } from "./20261203_122258_tooltip.js";

// ---------------------------------------------------------------------------
// 1. Map
// ---------------------------------------------------------------------------

/** Server settings: basemaps for Leaflet, key and Map ID for Google, default engine. */
async function loadConfig() {
    try {
        return await (await fetch("/api/config")).json();
    } catch (err) {
        console.error(err);
        toast("Map settings could not be loaded.");
        return { engine: "leaflet", basemaps: [], google: {} };
    }
}

/** Create the map for the requested engine; fall back to Leaflet if Google fails. */
async function createMap(config) {
    const requested = new URLSearchParams(window.location.search).get("map") || config.engine || "leaflet";
    const container = document.getElementById("map");
    const options = { view: MAP_VIEW, basemaps: config.basemaps, google: config.google };
    try {
        return await createMapAdapter(requested, container, options);
    } catch (err) {
        if (requested === "leaflet") throw err;
        console.error(err);
        toast(`Google Maps could not start (${err.message}); showing the Leaflet map instead.`, 10000);
        container.replaceChildren();
        return createMapAdapter("leaflet", container, options);
    }
}

// ---------------------------------------------------------------------------
// Selection: which site is highlighted and has its popup open.
// ---------------------------------------------------------------------------

let adapter = null;
let selectedId = null;

/** Open a site's popup, highlight its marker and record it in the URL. */
function selectSite(site) {
    selectedId = site.id;
    markSelected(adapter.container, site.id);
    setUrlSite(site.id);
    openSitePopup(adapter, site, {
        // Only clear if this popup still belongs to the selected site (opening
        // another site closes this popup first).
        onClose: () => {
            if (selectedId === site.id) clearSelection();
        },
    });
}

function clearSelection() {
    selectedId = null;
    markSelected(adapter.container, null);
    setUrlSite(null);
}

/** Keep ?site=<id> in the address bar, so a view can be shared or reloaded. */
function setUrlSite(id) {
    const url = new URL(window.location.href);
    if (id == null) url.searchParams.delete("site");
    else url.searchParams.set("site", id);
    history.replaceState(null, "", url);
}

// ---------------------------------------------------------------------------
// 2. Sites
// ---------------------------------------------------------------------------

/** Fetch every enabled layer in parallel; a failed layer is reported, not fatal. */
async function loadSites() {
    let done = 0;
    showLoading(`Loading sites (0 of ${ENABLED_LAYERS.length} layers)…`);
    const results = await Promise.allSettled(
        ENABLED_LAYERS.map(async (id) => {
            const sites = parseLayer(await fetchLayer(id), id);
            showLoading(`Loading sites (${++done} of ${ENABLED_LAYERS.length} layers)…`);
            return sites;
        }),
    );
    const sites = [];
    const counts = {};
    results.forEach((r, i) => {
        const id = ENABLED_LAYERS[i];
        if (r.status === "fulfilled") {
            sites.push(...r.value);
            counts[id] = r.value.length;
        } else {
            console.error(r.reason);
            toast(`${SITE_TYPES[id].name} sites could not be loaded.`);
        }
    });
    return { sites, counts };
}

// ---------------------------------------------------------------------------
// 3-5. Start up
// ---------------------------------------------------------------------------

async function start() {
    showLoading("Loading map…");
    const config = await loadConfig();
    // Map and site data load in parallel.
    const [map, { sites, counts }] = await Promise.all([createMap(config), loadSites()]);
    adapter = map;

    // 3-4. Clusters and markers; the layer redraws itself on every view change.
    const clusters = new ClusterLayer(adapter, (stack) =>
        createPointMarker(stack, {
            onSiteSelect: selectSite,
            onStackSelect: (s) => openStackPopup(adapter, s, selectSite),
            selectedId,
        }),
    );
    clusters.setData(groupIntoStacks(sites));
    addLegend(adapter, counts);
    // Markers already on the map keep their old highlight unless redrawn; this
    // keeps it correct after a cluster splits into points. A tooltip whose
    // marker has just been removed would otherwise stay on screen.
    adapter.onViewChanged(() => {
        markSelected(adapter.container, selectedId);
        hideTooltip();
    });
    hideLoading();
    // Handles for the browser console and the smoke test; nothing reads them.
    window.webtrisMap = { adapter, clusters, sites, engine: adapter.engine };

    // 5. Open the site named in the URL, if any (the live site's /marker/<id>).
    const requested = Number(new URLSearchParams(window.location.search).get("site"));
    if (requested) {
        const site = findSite(sites, requested);
        if (site) {
            adapter.setView([site.lat, site.lon], SITE_FOCUS_ZOOM, { animate: false });
            selectSite(site);
        } else {
            toast(`Site ${requested} was not found.`);
        }
    }
}

start().catch((err) => {
    console.error(err);
    hideLoading();
    toast(`The map could not start: ${err.message}`, 15000);
});
