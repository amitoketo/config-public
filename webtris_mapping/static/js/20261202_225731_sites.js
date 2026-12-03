/**
 * Site data: turns WebTRIS layer payloads into site objects, and groups sites
 * that share a location into stacks.
 *
 * The live site converted each payload into GeoJSON (`hydrate`), loaded it into
 * `map.data`, and created a Google marker per feature from the `addfeature`
 * event. Here the payload goes straight to plain objects; no hidden data layer.
 */

import { CLUSTER, SHOW_INACTIVE } from "./20261202_225731_config.js";

/**
 * @typedef {Object} Site
 * @property {number} id          WebTRIS SiteID (the number the reports use)
 * @property {string} name        site reference, e.g. "M4/2295A2"
 * @property {string} description WebTRIS description
 * @property {number} lat
 * @property {number} lon
 * @property {boolean} active
 * @property {number} typeId      layer id: 1 MIDAS, 2 TAME, 3 TMU, 4 Legacy
 */

/**
 * Convert one column-wise layer payload into Site objects (was `hydrate`).
 * Rows without usable coordinates are dropped.
 * @returns {Site[]}
 */
export function parseLayer(result, typeId) {
    const sites = [];
    for (let i = 0; i < result.Id.length; i++) {
        const lat = Number(result.Lattitude[i]); // sic: the upstream field is spelt "Lattitude"
        const lon = Number(result.Longitude[i]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue;
        const active = result.Active[i] === true || result.Active[i] === "True";
        if (!active && !SHOW_INACTIVE) continue;
        sites.push({
            id: Number(result.Id[i]),
            name: String(result.SiteId[i] ?? ""),
            description: String(result.Description[i] ?? ""),
            lat,
            lon,
            active,
            typeId,
        });
    }
    return sites;
}

/**
 * Group sites whose coordinates agree to CLUSTER.stackDecimals places.
 *
 * About 1,000 locations hold two to nine sites at the same point. No zoom level
 * separates those, so on the live site all but the top pin are unreachable.
 * Each group becomes one map point carrying all its sites.
 *
 * @param {Site[]} sites
 * @returns {{lat:number, lon:number, sites:Site[]}[]}
 */
export function groupIntoStacks(sites) {
    const byKey = new Map();
    for (const site of sites) {
        const key = `${site.lat.toFixed(CLUSTER.stackDecimals)},${site.lon.toFixed(CLUSTER.stackDecimals)}`;
        let stack = byKey.get(key);
        if (!stack) {
            stack = { lat: site.lat, lon: site.lon, sites: [] };
            byKey.set(key, stack);
        }
        stack.sites.push(site);
    }
    // Active sites first, then by reference, so lists read consistently.
    for (const stack of byKey.values()) {
        stack.sites.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
    }
    return [...byKey.values()];
}

/** Look up a site by its WebTRIS id. */
export function findSite(sites, id) {
    return sites.find((s) => s.id === id) ?? null;
}
