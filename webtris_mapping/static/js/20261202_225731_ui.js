/**
 * Page chrome outside the map: the loading overlay and short messages.
 * (The live site used a jQuery UI dialog with a progress bar for loading.)
 */

const loading = document.getElementById("loading");
const loadingText = loading.querySelector(".loading__text");
const toastEl = document.getElementById("toast");
let toastTimer = null;

/** Show the loading overlay with a message. */
export function showLoading(text) {
    loadingText.textContent = text;
    loading.hidden = false;
}

/** Hide the loading overlay. */
export function hideLoading() {
    loading.hidden = true;
}

/** Show a message at the top of the page for a few seconds. */
export function toast(message, ms = 6000) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), ms);
}
