/**
 * Front-end configuration: map defaults, site types, colours, aggregation
 * settings and availability bands. Change behaviour here rather than in the
 * modules that use it.
 */

/** Initial view, the same centre and zoom as the live site's initMap(). */
export const MAP_VIEW = {
    center: [52.389259, -0.527695],
    zoom: 7,
    minZoom: 5,
    maxZoom: 19,
    // Panning is limited to a box around the UK and Ireland.
    maxBounds: [[48.5, -12.5], [61.5, 4.5]],
};

/** Zoom used when a site is opened from the URL (?site=<id>), as on the live site. */
export const SITE_FOCUS_ZOOM = 16;

/**
 * Site types, keyed by the live site's layer id (/MapLayer/GetMapLayer?Id=n).
 *
 * Colours are a categorical palette checked for colour-vision deficiency over
 * every pair (all four can sit side by side on a map): worst-pair CVD
 * difference ΔE 9.2, normal-vision ΔE 16.3. Active and inactive sites use the
 * same hue: active is a filled dot, inactive a hollow ring, so the state never
 * relies on colour alone.
 *
 * `order` fixes the legend order and the order of segments in a cluster ring.
 */
export const SITE_TYPES = {
    1: { key: "midas", name: "MIDAS", colour: "#2a78d6", order: 0 },
    3: { key: "tmu", name: "TMU", colour: "#eb6834", order: 1 },
    2: { key: "tame", name: "TAME", colour: "#1baf7a", order: 2 },
    4: { key: "legacy", name: "TRADS Legacy", colour: "#4a3aa7", order: 3 },
};

/** Layers fetched and shown. The live site shows all four, active and inactive. */
export const ENABLED_LAYERS = [1, 3, 2, 4];
export const SHOW_INACTIVE = true;

/** Neutral colours shared by markers, clusters and the popup. */
export const INK = {
    surface: "#ffffff",
    text: "#0b0b0b",
    textMuted: "#52514e",
    mixed: "#52514e", // a stack holding sites of more than one type
};

/**
 * Aggregation (Supercluster) settings.
 *   radius   - cluster radius in screen pixels (MarkerClusterer's gridSize was 60;
 *              at 60 the two carriageways of one road stayed merged to zoom 16)
 *   maxZoom  - the last zoom level that clusters; above it every site shows
 *              (MarkerClusterer used maxZoom 16)
 *   minPoints - fewest sites that form a cluster
 *   stackDecimals - sites whose coordinates agree to this many decimal places
 *              (about 1 m at 5) are one "stack"; zooming can never split them,
 *              so a stack opens a list instead.
 *   bboxPadding - fraction of the viewport rendered beyond each edge, so short
 *              pans don't reveal empty margins before the next redraw.
 */
export const CLUSTER = {
    radius: 50,
    maxZoom: 15,
    minPoints: 2,
    stackDecimals: 5,
    bboxPadding: 0.25,
};

/**
 * Availability bands. Same boundaries as the live site's `dataBoundaries`
 * (0-25, 26-40, 41-75, 76-100 %), recoloured as a single-hue ordinal ramp:
 * darker means better. The live site used red/orange/yellow/green, which
 * red-green colour-blind readers cannot tell apart. Ramp checked: monotone
 * lightness, visible steps, lightest step 2.06:1 against white.
 */
export const AVAILABILITY_BANDS = [
    { min: 76, max: 100, colour: "#0d366b", label: "76–100%" },
    { min: 41, max: 75, colour: "#1c5cab", label: "41–75%" },
    { min: 26, max: 40, colour: "#3987e5", label: "26–40%" },
    { min: 0, max: 25, colour: "#86b6ef", label: "0–25%" },
];
/** A month or day with no value (before the site existed, or in the future). */
export const NO_DATA = { colour: "#ebeae6", label: "No data" };

/** How many years the availability endpoints return (the live site shows 11). */
export const QUALITY_YEARS = 11;
