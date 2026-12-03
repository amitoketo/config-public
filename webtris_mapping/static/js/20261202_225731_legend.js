/**
 * Map legend: what the site colours, dot shapes and cluster rings mean.
 * The live site had no legend; the colours were only explained in its filter menu.
 */

import { ENABLED_LAYERS, SHOW_INACTIVE, SITE_TYPES } from "./20261202_225731_config.js";
import { siteSwatch } from "./20261202_225731_markers.js";

/**
 * Add the legend to the map, bottom left.
 * @param {Object} adapter map adapter
 * @param {Object<number, number>} counts sites per layer id, shown beside each type
 */
export function addLegend(adapter, counts) {
    const div = document.createElement("div");
    div.className = "map-legend";
    const types = ENABLED_LAYERS.map((id) => ({ id, ...SITE_TYPES[id] })).sort((a, b) => a.order - b.order);
    const rows = types
        .map(
            (t) =>
                `<li>${siteSwatch(t.id, true)}<span>${t.name}</span>` +
                `<span class="map-legend__count">${(counts[t.id] ?? 0).toLocaleString()}</span></li>`,
        )
        .join("");
    div.innerHTML =
        `<h4>Sites</h4><ul>${rows}</ul>` +
        (SHOW_INACTIVE ? `<p class="map-legend__note">${siteSwatch(1, true)} active &nbsp; ${siteSwatch(1, false)} inactive</p>` : "") +
        `<p class="map-legend__note">Rings show the mix of site types in a group; click a group to zoom in.</p>`;
    adapter.addControl(div, "bottomleft");
}
