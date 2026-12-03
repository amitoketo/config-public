/**
 * Calls to the local proxy. Each returns the `Result` part of WebTRIS's
 * `{ "Success": "True", "Result": ... }` envelope, or throws.
 *
 * Replaces the live site's `$.get` + `$.parseJSON` calls (`$.parseJSON` is
 * deprecated in jQuery 3) with `fetch`, and lets a caller cancel a request
 * it no longer needs (e.g. the popup closes before the heatmap arrives).
 */

/**
 * Fetch a proxy URL and unwrap the WebTRIS envelope.
 * @param {string} url
 * @param {AbortSignal} [signal]
 */
async function getResult(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) {
        throw new Error(`${url}: HTTP ${response.status}`);
    }
    const body = await response.json();
    if (body.Success !== "True") {
        throw new Error(`${url}: WebTRIS reported failure`);
    }
    return body.Result;
}

/** Sites in one layer, column-wise: { Id[], SiteId[], Description[], Longitude[], Lattitude[], Active[] }. */
export const fetchLayer = (layerId, signal) => getResult(`/api/layer/${layerId}`, signal);

/** Monthly availability: one array of 12 values (or null) per year, oldest year first. */
export const fetchMonthlyQuality = (siteId, signal) => getResult(`/api/quality/monthly/${siteId}`, signal);

/** Daily availability: [{ year: "2016", values: [one per day of the year] }, ...]. */
export const fetchDailyQuality = (siteId, signal) => getResult(`/api/quality/daily/${siteId}`, signal);
