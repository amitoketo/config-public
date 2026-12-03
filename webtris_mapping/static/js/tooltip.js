/**
 * One hover tooltip for the whole page: markers, clusters and heatmap cells.
 * It is a plain fixed-position element, so it looks the same on Leaflet and on
 * Google Maps (which has no marker tooltip of its own).
 */

let tooltipEl = null;

function tooltip() {
    if (!tooltipEl) {
        tooltipEl = document.createElement("div");
        tooltipEl.className = "wt-tooltip";
        tooltipEl.setAttribute("role", "tooltip");
        tooltipEl.hidden = true;
        document.body.appendChild(tooltipEl);
    }
    return tooltipEl;
}

/** Place the tooltip at (x, y) in viewport pixels, kept inside the window. */
function place(html, x, y) {
    const el = tooltip();
    el.innerHTML = html;
    el.hidden = false;
    const box = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(x - box.width / 2, window.innerWidth - box.width - 8))}px`;
    el.style.top = `${Math.max(8, y - box.height - 8)}px`;
}

/** Show the tooltip above the mouse pointer (heatmap cells). */
export function showTooltip(event, html) {
    place(html, event.clientX, event.clientY - 4);
}

/** Show the tooltip centred above an element (markers and clusters). */
export function showTooltipAbove(element, html) {
    const r = element.getBoundingClientRect();
    place(html, r.left + r.width / 2, r.top);
}

export function hideTooltip() {
    if (tooltipEl) tooltipEl.hidden = true;
}

/**
 * Make a map marker element behave like a button: hover/focus shows its
 * tooltip, click or Enter/Space calls `onActivate`. Works the same whichever
 * engine places the element.
 */
export function makeInteractive(element, { label, tooltipHtml, onActivate }) {
    element.tabIndex = 0;
    element.setAttribute("role", "button");
    element.setAttribute("aria-label", label);
    const show = () => showTooltipAbove(element, tooltipHtml);
    element.addEventListener("mouseenter", show);
    element.addEventListener("focus", show);
    element.addEventListener("mouseleave", hideTooltip);
    element.addEventListener("blur", hideTooltip);
    element.addEventListener("click", (event) => {
        event.stopPropagation(); // the map should not also treat it as a map click
        hideTooltip();
        onActivate();
    });
    element.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            hideTooltip();
            onActivate();
        }
    });
}
