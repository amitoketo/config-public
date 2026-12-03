/**
 * Marker aggregation: groups nearby locations into clusters and keeps the map
 * in step with the current view. Drawing an individual location is delegated
 * to a `createPointMarker` function passed in (see 20261202_225731_markers.js),
 * so the two concerns stay separate.
 *
 * No mapping library is used here: markers go on the map through the adapter
 * (20261203_122258_map_adapter.js), so this file runs unchanged on Leaflet and
 * on Google Maps. On Google this replaces MarkerClusterer outright; it does the
 * same job as @googlemaps/markerclusterer with its SuperClusterAlgorithm, but
 * reconciles markers instead of re-creating them all on every "idle".
 *
 * Why this replaces the live site's MarkerClusterer
 * -------------------------------------------------
 * The live site bundles Google's original MarkerClusterer (v1, 2010; long
 * deprecated, succeeded by @googlemaps/markerclusterer). It works incrementally:
 * clusters are rebuilt on "idle" from the markers inside the viewport, while
 * every marker is also created on the map itself (`map: map`) and has its
 * visibility toggled separately (`setVisible`). Cluster icons drawn for one zoom
 * can outlive the redraw, and markers can show through clusters, which is the
 * artefact seen when zooming in and out.
 *
 * Here Supercluster builds the whole cluster hierarchy once, for every zoom
 * level, when the data loads. Each redraw asks it for the clusters inside the
 * view at the current zoom and reconciles them with what is on the map: anything
 * not in the answer is removed, anything new is added. Nothing is ever placed on
 * the map outside that reconcile step, so nothing can be left behind.
 */

import { CLUSTER, INK, SITE_TYPES } from "./20261202_225731_config.js";
import { makeInteractive } from "./20261203_122258_tooltip.js";

/** Site types in display order, used for counts and ring segments. */
const TYPE_ORDER = Object.entries(SITE_TYPES)
    .map(([id, t]) => ({ id: Number(id), ...t }))
    .sort((a, b) => a.order - b.order);

/**
 * Build the Supercluster index over a list of stacks.
 *
 * `map` turns one location into running totals per site type; `reduce` adds
 * those totals together as locations merge, so every cluster knows its mix of
 * types without walking its members.
 */
export function buildClusterIndex(stacks) {
    const index = new Supercluster({
        radius: CLUSTER.radius,
        maxZoom: CLUSTER.maxZoom,
        minPoints: CLUSTER.minPoints,
        map: ({ stack }) => {
            const totals = { sites: stack.sites.length, active: 0 };
            for (const t of TYPE_ORDER) totals[t.key] = 0;
            for (const s of stack.sites) {
                totals[SITE_TYPES[s.typeId].key] += 1;
                if (s.active) totals.active += 1;
            }
            return totals;
        },
        reduce: (acc, props) => {
            acc.sites += props.sites;
            acc.active += props.active;
            for (const t of TYPE_ORDER) acc[t.key] += props[t.key];
        },
    });
    index.load(
        stacks.map((stack) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [stack.lon, stack.lat] },
            properties: { stack },
        })),
    );
    return index;
}

/** 1234 -> "1.2k", 20076 -> "20k". */
function abbreviate(n) {
    if (n < 1000) return String(n);
    if (n < 10000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
    return Math.round(n / 1000) + "k";
}

/** Cluster diameter grows with the log of its size: 34 px for 2 sites, ~60 px for 20,000. */
function clusterSize(sites) {
    return Math.round(30 + 7 * Math.log10(Math.max(sites, 2)));
}

/**
 * Cluster element: a ring split by site type (segment length = share of sites),
 * with the site count in the middle. Replaces MarkerClusterer's blue/yellow/red
 * bubbles, whose colour only repeated the count.
 */
export function clusterElement(props) {
    const size = clusterSize(props.sites);
    const outer = size / 2;
    const inner = outer - Math.max(5, size * 0.16);
    const parts = TYPE_ORDER.filter((t) => props[t.key] > 0).map((t) => ({ colour: t.colour, value: props[t.key] }));
    // A 2 px gap between segments, expressed as an angle at the ring's mid radius.
    const pad = parts.length > 1 ? 2 / ((outer + inner) / 2) : 0;
    const arcs = d3.pie().sort(null).value((p) => p.value).padAngle(pad)(parts);
    const arc = d3.arc().innerRadius(inner).outerRadius(outer);
    const paths = arcs.map((a) => `<path d="${arc(a)}" fill="${a.data.colour}"/>`).join("");

    const element = document.createElement("div");
    element.className = "cluster-marker";
    element.style.width = element.style.height = `${size}px`;
    element.dataset.wtMarker = "";
    element.dataset.siteCount = String(props.sites);
    element.innerHTML =
        `<svg width="${size}" height="${size}" viewBox="${-outer} ${-outer} ${size} ${size}" aria-hidden="true">` +
        `<circle r="${inner}" fill="${INK.surface}"/>${paths}` +
        `<text text-anchor="middle" dominant-baseline="central" fill="${INK.text}" ` +
        `font-size="${size < 40 ? 11 : 12}" font-weight="600">${abbreviate(props.sites)}</text></svg>`;
    return element;
}

/** Hover text: total, then the count of each type present. */
function clusterLabel(props) {
    const parts = TYPE_ORDER.filter((t) => props[t.key] > 0).map((t) => `${t.name} ${props[t.key].toLocaleString()}`);
    return `${props.sites.toLocaleString()} sites (${props.active.toLocaleString()} active)<br>${parts.join(" · ")}`;
}

/**
 * Keeps clusters and individual markers on the map in step with the view.
 */
export class ClusterLayer {
    /**
     * @param {Object} adapter map adapter (20261203_122258_map_adapter.js)
     * @param {(stack) => {lat, lon, element, zIndex}} createPointMarker builds one un-aggregated location
     */
    constructor(adapter, createPointMarker) {
        this.adapter = adapter;
        this.createPointMarker = createPointMarker;
        this.index = null;
        /** key -> { handle, element } currently on the map; keys are stable, see _key(). */
        this.shown = new Map();
        adapter.onViewChanged(() => this.render());
    }

    /** Replace the data and redraw. */
    setData(stacks) {
        this.index = buildClusterIndex(stacks);
        this.clear();
        this.render();
    }

    /** Remove everything this layer has drawn. */
    clear() {
        for (const { handle } of this.shown.values()) this.adapter.removeMarker(handle);
        this.shown.clear();
    }

    /**
     * Reconcile the map with Supercluster's answer for the current view.
     * Markers already shown under the same key are left alone, so panning does
     * not flicker; everything else is removed or added.
     */
    render() {
        if (!this.index) return;
        const zoom = Math.round(this.adapter.getZoom());
        const b = this.adapter.getBounds(CLUSTER.bboxPadding);
        const features = this.index.getClusters([b.west, b.south, b.east, b.north], zoom);

        const wanted = new Map(features.map((f) => [this._key(f), f]));
        for (const [key, entry] of this.shown) {
            if (!wanted.has(key)) {
                this.adapter.removeMarker(entry.handle);
                this.shown.delete(key);
            }
        }
        for (const [key, feature] of wanted) {
            if (this.shown.has(key)) continue;
            const spec = feature.properties.cluster ? this._clusterMarker(feature) : this.createPointMarker(feature.properties.stack);
            this.shown.set(key, { handle: this.adapter.addMarker(spec), element: spec.element });
        }
    }

    /**
     * Stable identity for a feature. Supercluster cluster ids encode the zoom
     * level, so a cluster's key changes exactly when its membership can; a
     * location is keyed by its first site id.
     */
    _key(feature) {
        return feature.properties.cluster ? `c${feature.properties.cluster_id}` : `p${feature.properties.stack.sites[0].id}`;
    }

    /** One cluster: hover shows the type mix, click zooms in to split it. */
    _clusterMarker(feature) {
        const props = feature.properties;
        const [lon, lat] = feature.geometry.coordinates;
        const element = clusterElement(props);
        makeInteractive(element, {
            label: `${props.sites} sites, click to zoom in`,
            tooltipHtml: clusterLabel(props),
            onActivate: () => this._zoomInto(props.cluster_id, [lat, lon]),
        });
        return { lat, lon, element, zIndex: 1000 }; // clusters sit above loose markers
    }

    /**
     * Zoom to the level at which a cluster first splits. Supercluster stops
     * clustering after CLUSTER.maxZoom, so it never asks for more than one level
     * beyond that.
     */
    _zoomInto(clusterId, latlng) {
        const zoom = this.adapter.getZoom();
        const target = Math.min(this.index.getClusterExpansionZoom(clusterId), CLUSTER.maxZoom + 1, this.adapter.getMaxZoom());
        this.adapter.setView(latlng, Math.max(target, zoom + 1), { animate: true });
    }
}
