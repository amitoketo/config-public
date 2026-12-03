/**
 * Individual site markers. This module draws a single location: one site, or a
 * stack of sites sharing the same coordinates. It knows nothing about clusters
 * (see 20261202_225731_clusters.js), which call `createPointMarker` for every
 * location that is not aggregated at the current zoom.
 *
 * It returns a marker *spec* - a position and a DOM element - rather than a
 * library marker, so the same code serves Leaflet and Google Maps. The map
 * adapter places the element (see 20261203_122258_map_adapter.js).
 *
 * The live site used `google.maps.Marker` with PNG pins per type. That class has
 * been deprecated since February 2024; the element below is what goes into its
 * replacement, `AdvancedMarkerElement`, as `content`.
 */

import { INK, SITE_TYPES } from "./20261202_225731_config.js";
import { makeInteractive } from "./20261203_122258_tooltip.js";

/** Marker geometry, in CSS pixels. The hit area is larger than the dot. */
const DOT = 14; // site dot diameter
const STACK_DOT = 18; // stack dot diameter
const HIT = 26; // clickable box around either

/**
 * Inline SVG for one site: a filled dot when active, a hollow ring when
 * inactive (state is carried by shape as well as colour).
 */
function siteSvg(site) {
    const colour = SITE_TYPES[site.typeId].colour;
    const r = DOT / 2;
    const c = HIT / 2;
    const body = site.active
        ? `<circle cx="${c}" cy="${c}" r="${r}" fill="${colour}" stroke="${INK.surface}" stroke-width="2"/>`
        : `<circle cx="${c}" cy="${c}" r="${r - 1}" fill="${INK.surface}" stroke="${colour}" stroke-width="3"/>`;
    return `<svg width="${HIT}" height="${HIT}" viewBox="0 0 ${HIT} ${HIT}" aria-hidden="true">${body}</svg>`;
}

/**
 * Inline SVG for a stack: a larger dot in the sites' type colour (dark grey if
 * the types are mixed; hollow if none is active) with a count badge.
 */
function stackSvg(stack) {
    const types = new Set(stack.sites.map((s) => s.typeId));
    const colour = types.size === 1 ? SITE_TYPES[[...types][0]].colour : INK.mixed;
    const anyActive = stack.sites.some((s) => s.active);
    const r = STACK_DOT / 2;
    const c = HIT / 2;
    const dot = anyActive
        ? `<circle cx="${c}" cy="${c}" r="${r}" fill="${colour}" stroke="${INK.surface}" stroke-width="2"/>`
        : `<circle cx="${c}" cy="${c}" r="${r - 1}" fill="${INK.surface}" stroke="${colour}" stroke-width="3"/>`;
    return `<svg width="${HIT}" height="${HIT}" viewBox="0 0 ${HIT} ${HIT}" aria-hidden="true">${dot}</svg>` +
        `<span class="stack-badge">${stack.sites.length}</span>`;
}

/** Text for the hover tooltip and the marker's accessible name. */
function describe(stack) {
    if (stack.sites.length === 1) {
        const s = stack.sites[0];
        return `${s.name || "Site " + s.id} · ${SITE_TYPES[s.typeId].name} · ${s.active ? "active" : "inactive"}`;
    }
    return `${stack.sites.length} sites at this location`;
}

/**
 * Build the marker for one location.
 *
 * @param {{lat:number, lon:number, sites:import("./20261202_225731_sites.js").Site[]}} stack
 * @param {Object} handlers
 * @param {(site) => void} handlers.onSiteSelect   a single site was clicked
 * @param {(stack) => void} handlers.onStackSelect a stack was clicked
 * @param {number|null} handlers.selectedId        currently selected site, if any
 * @returns {{lat:number, lon:number, element:HTMLElement, zIndex:number}} spec for MapAdapter.addMarker
 */
export function createPointMarker(stack, { onSiteSelect, onStackSelect, selectedId }) {
    const single = stack.sites.length === 1;
    const selected = selectedId != null && stack.sites.some((s) => s.id === selectedId);

    const element = document.createElement("div");
    element.className = `site-marker${single ? "" : " site-marker--stack"}${selected ? " is-selected" : ""}`;
    element.innerHTML = single ? siteSvg(stack.sites[0]) : stackSvg(stack);
    element.dataset.wtMarker = ""; // every marker element carries this, for the smoke test
    element.dataset.siteIds = stack.sites.map((s) => s.id).join(" "); // read by markSelected()
    element.dataset.siteCount = String(stack.sites.length);

    const label = describe(stack);
    makeInteractive(element, {
        label,
        tooltipHtml: label,
        onActivate: () => (single ? onSiteSelect(stack.sites[0]) : onStackSelect(stack)),
    });
    // Active sites draw above inactive ones where they overlap.
    return { lat: stack.lat, lon: stack.lon, element, zIndex: stack.sites.some((s) => s.active) ? 100 : 0 };
}

/**
 * Highlight the marker holding `siteId` and clear any other highlight. Works on
 * the markers currently in the DOM; markers created later pick the state up
 * from `selectedId` in createPointMarker.
 */
export function markSelected(mapContainer, siteId) {
    for (const el of mapContainer.querySelectorAll(".site-marker.is-selected")) {
        el.classList.remove("is-selected");
    }
    if (siteId == null) return;
    for (const el of mapContainer.querySelectorAll(".site-marker[data-site-ids]")) {
        if (el.dataset.siteIds.split(" ").includes(String(siteId))) el.classList.add("is-selected");
    }
}

/** A small dot in a site's style, for lists and the legend (HTML string). */
export function siteSwatch(typeId, active) {
    const colour = SITE_TYPES[typeId].colour;
    return active
        ? `<svg class="swatch" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="${colour}"/></svg>`
        : `<svg class="swatch" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4" fill="${INK.surface}" stroke="${colour}" stroke-width="2.5"/></svg>`;
}
