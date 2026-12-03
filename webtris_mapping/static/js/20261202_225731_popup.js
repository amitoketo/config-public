/**
 * Popups: the site details popup, and the chooser for a stack of sites that
 * share one location.
 *
 * The live site's popup (createInfoWindow) also carries the report type, date
 * pickers, "View Report" and "Add to Batch". Those are out of scope here; the
 * popup keeps the site details and the availability heatmap.
 *
 * Content is built as DOM nodes rather than concatenated HTML, so a site
 * description can never inject markup. The map adapter shows it in a Leaflet
 * popup or a Google InfoWindow (20261203_122258_map_adapter.js).
 */

import { fetchMonthlyQuality } from "./20261202_225731_api.js";
import { openDailyDialog } from "./20261202_225731_daily_dialog.js";
import { drawMonthlyHeatmap, legendHtml } from "./20261202_225731_heatmap.js";
import { siteSwatch } from "./20261202_225731_markers.js";
import { SITE_TYPES } from "./20261202_225731_config.js";

/** Small helper: create an element with a class and optional text. */
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/**
 * Open the details popup for one site.
 *
 * The popup is attached to the map at the site's position rather than to its
 * marker, because markers come and go as clusters redraw.
 *
 * @param {Object} adapter map adapter
 * @param {import("./20261202_225731_sites.js").Site} site
 * @param {{onClose?: () => void}} [options]
 * @returns {{refresh: () => void, close: () => void}}
 */
export function openSitePopup(adapter, site, { onClose } = {}) {
    const type = SITE_TYPES[site.typeId];
    const root = el("div", "site-card");

    // Header: reference, then type and state.
    const header = el("header", "site-card__header");
    header.appendChild(el("h3", "site-card__title", site.name || `Site ${site.id}`));
    const meta = el("div", "site-card__meta");
    meta.innerHTML = siteSwatch(site.typeId, site.active);
    meta.appendChild(document.createTextNode(` ${type.name} · ${site.active ? "Active" : "Inactive"}`));
    header.appendChild(meta);
    root.appendChild(header);

    root.appendChild(el("p", "site-card__description", site.description));

    // Identifiers and position. The live popup cut coordinates to 8 characters
    // with substring(); here they are rounded to 5 decimal places (about 1 m).
    const facts = el("dl", "site-card__facts");
    for (const [label, value] of [
        ["SiteID", String(site.id)],
        ["Lat", site.lat.toFixed(5)],
        ["Long", site.lon.toFixed(5)],
    ]) {
        const item = el("div");
        item.append(el("dt", "", label), el("dd", "", value));
        facts.appendChild(item);
    }
    root.appendChild(facts);

    // Monthly availability, loaded once the popup is open.
    const section = el("section", "site-card__availability");
    const heading = el("div", "site-card__section-head");
    heading.appendChild(el("h4", "", "Monthly availability"));
    const dailyButton = el("button", "link-button", "Daily detail");
    dailyButton.type = "button";
    dailyButton.addEventListener("click", () => openDailyDialog(site));
    heading.appendChild(dailyButton);
    section.appendChild(heading);
    const grid = el("div", "site-card__heatmap");
    grid.appendChild(el("p", "muted", "Loading…"));
    section.appendChild(grid);
    section.insertAdjacentHTML("beforeend", legendHtml());
    root.appendChild(section);

    // Cancel the request if the popup closes before it answers.
    const controller = new AbortController();
    const popup = adapter.openPopup([site.lat, site.lon], root, {
        title: site.name || `Site ${site.id}`,
        onClose: () => {
            controller.abort();
            onClose?.();
        },
    });
    fetchMonthlyQuality(site.id, controller.signal)
        .then((rows) => {
            drawMonthlyHeatmap(grid, rows, { onClick: () => openDailyDialog(site) });
            popup.refresh(); // content height changed; let the popup re-measure
        })
        .catch((err) => {
            if (err.name === "AbortError") return;
            grid.replaceChildren(el("p", "error", "Availability could not be loaded."));
            console.error(err);
        });

    return popup;
}

/**
 * Open a list of the sites at one location; picking one calls `onPick(site)`.
 * @returns {{refresh: () => void, close: () => void}}
 */
export function openStackPopup(adapter, stack, onPick) {
    const title = `${stack.sites.length} sites at this location`;
    const root = el("div", "site-card");
    root.appendChild(el("h3", "site-card__title", title));
    const list = el("ul", "stack-list");
    for (const site of stack.sites) {
        const button = el("button", "stack-list__item");
        button.type = "button";
        button.innerHTML = siteSwatch(site.typeId, site.active);
        const text = el("span", "stack-list__text");
        text.append(
            el("span", "stack-list__name", site.name || `Site ${site.id}`),
            el("span", "stack-list__sub", `${SITE_TYPES[site.typeId].name} · ${site.active ? "Active" : "Inactive"} · SiteID ${site.id}`),
        );
        button.appendChild(text);
        button.addEventListener("click", () => onPick(site));
        const item = el("li");
        item.appendChild(button);
        list.appendChild(item);
    }
    root.appendChild(list);
    return adapter.openPopup([stack.lat, stack.lon], root, { title });
}
