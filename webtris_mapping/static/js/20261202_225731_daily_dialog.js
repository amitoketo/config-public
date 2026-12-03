/**
 * The daily availability dialog (a native <dialog>; the live site used a jQuery
 * UI dialog). Fetches the per-day values for one site and draws the calendar.
 */

import { fetchDailyQuality } from "./20261202_225731_api.js";
import { drawDailyHeatmap, legendHtml } from "./20261202_225731_heatmap.js";

const dialog = document.getElementById("daily-dialog");
const subtitle = dialog.querySelector(".daily-dialog__subtitle");
const body = dialog.querySelector(".daily-dialog__body");
let pending = null; // AbortController for the request in flight

dialog.querySelector(".daily-dialog__close").addEventListener("click", () => dialog.close());
// A click on the backdrop (outside the dialog box) closes it.
dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
});
dialog.addEventListener("close", () => pending?.abort());

/** Open the dialog for one site and load its calendar. */
export async function openDailyDialog(site) {
    pending?.abort();
    pending = new AbortController();
    subtitle.textContent = `${site.name || "Site"} · SiteID ${site.id}`;
    body.innerHTML = `<p class="muted">Loading daily availability…</p>`;
    dialog.showModal();
    try {
        const years = await fetchDailyQuality(site.id, pending.signal);
        body.innerHTML = legendHtml();
        const calendar = document.createElement("div");
        calendar.className = "daily-calendar";
        body.appendChild(calendar);
        drawDailyHeatmap(calendar, years);
    } catch (err) {
        if (err.name === "AbortError") return;
        body.innerHTML = `<p class="error">Daily availability could not be loaded.</p>`;
        console.error(err);
    }
}
