# Local WebTRIS site map

A locally hosted rebuild of the map page at <https://webtris.nationalhighways.co.uk/>: the UK map,
site markers grouped into clusters, and the site popup with its availability heatmap. The report
pickers, batch selection, area search, filter menu and help/news dialogs are left out on purpose.

```bash
make deps                # once: python-dotenv into .venv/ (uv)
make serve               # serves http://127.0.0.1:8790/
make smoke               # with the server running: headless checks on both engines + screenshots in tmp/
```

`http://127.0.0.1:8790/?site=616` opens a site directly, as `/marker/616` does on the live site.

## Two map engines: Leaflet and Google Maps

`?map=leaflet` (keyless tiles) or `?map=google` (Google Maps JavaScript API). Without the parameter
the page uses `WEBTRIS_MAP_ENGINE` from `.env` (default `leaflet`). If Google fails to start (missing
or rejected key) the page says so and falls back to Leaflet.

Google needs `WEBTRIS_MAP_GOOGLE_API_KEY` in the project `.env` (never in source) and a Map ID
(`WEBTRIS_MAP_GOOGLE_MAP_ID`, default Google's testing ID `DEMO_MAP_ID`). Advanced markers will not
render without a Map ID. The demo ID uses Google's default style, with shop and pub icons. A Map ID of
your own, styled in Google Cloud Console (Map management → Map styles), can hide those. The `styles`
map option is ignored once a Map ID is set.

**Only the adapter knows which engine is running.** Markers, clusters, popups and the legend build
plain DOM elements and pass them to an adapter with one small interface (documented at the top of
`static/js/map_adapter.js`):

| File | Engine |
|---|---|
| `static/js/map_adapter.js` | interface + loader (loads the chosen engine on demand) |
| `static/js/map_leaflet.js` | Leaflet: `L.map`, `L.marker` + `L.divIcon`, `L.popup`, `L.Control` |
| `static/js/map_google.js` | Google: `Map`, `AdvancedMarkerElement`, `InfoWindow`, `map.controls` |

### Porting the Google version to a page of its own

Keep `map_google.js` and drop `map_leaflet.js`. Every other module is used unchanged:

1. Load the Maps API the way `map_google.js` does (`loading=async` + `google.maps.importLibrary`),
   replacing the `<script ...&callback=initMap>` tag. Create a Map ID for the site.
2. Point `api.js` at `/MapLayer/GetMapLayer` and `/quality/...` directly when served from the same
   origin (no proxy needed).
3. Include `vendor/supercluster.min.js` and `vendor/d3.min.js` (d3 v7 replaces the bundled v4.9.1).
4. Remove MarkerClusterer v1 and the `markers`/`setVisible` code from the bundle; `ClusterLayer` does
   that job.

Clustering stays Supercluster driven by `ClusterLayer` on both engines rather than switching to
`@googlemaps/markerclusterer`. That library uses Supercluster too, through `SuperClusterAlgorithm`,
but it rebuilds every marker on each `idle`. `ClusterLayer` keeps markers that did not change, and the
smoke test checks it on both engines.

**One Google-specific trap, handled in CSS.** An advanced marker sits on its bottom centre, so the
element is shifted down by half its height to centre it. The `<gmp-advanced-marker>` host keeps its
unshifted box, and that box swallowed clicks meant for the marker below it. The host has
`pointer-events: none`; only the visible element takes events.

## How it fits together

The browser cannot call WebTRIS from localhost: its endpoints send no CORS headers. A small Python
server serves the page and fetches the four endpoints the map needs on its behalf. It is an
allowlist, not an open proxy, and it caches responses on disk (`cache/`, 24 h for sites, 6 h for
quality), so the map keeps working offline after one load.

| Local route | Live endpoint | Content |
|---|---|---|
| `/api/layer/<1-4>` | `/MapLayer/GetMapLayer?Id=` | sites per layer: 1 MIDAS, 2 TAME, 3 TMU, 4 Legacy |
| `/api/quality/monthly/<SiteID>` | `/quality/GetMonthlyQuality?siteId=` | 11 years × 12 months, % |
| `/api/quality/daily/<SiteID>` | `/quality/GetLargeHeatMap?siteId=` | per day, same 11 years |
| `/api/config` | none | basemap list from `.env` |

| File | Concern |
|---|---|
| `server.py` | entry point, loads `.env`, starts the server |
| `settings.py` | every setting, from the environment |
| `upstream.py` | allowlisted fetches + disk cache |
| `handler.py` | routing: static files and `/api/*` |
| `static/js/..._config.js` | map view, site types and colours, cluster settings, availability bands |
| `static/js/..._api.js` | `fetch` calls to the proxy |
| `static/js/..._sites.js` | payload → site objects (was `hydrate`); co-located sites → stacks |
| `static/js/..._markers.js` | **individual site markers** (one location) |
| `static/js/..._clusters.js` | **aggregation**: Supercluster index, ring icons, viewport reconcile |
| `static/js/..._popup.js` | site popup and the stack chooser |
| `static/js/..._heatmap.js` | monthly grid and daily calendar (d3) |
| `static/js/..._daily_dialog.js` | the daily calendar dialog |
| `static/js/..._legend.js`, `..._ui.js` | legend; loading overlay and messages |
| `static/js/..._main.js` | picks the engine, wires the above together |
| `static/js/tooltip.js` | the one hover tooltip, and keyboard/click handling for marker elements |
| `static/js/map_*.js` | map adapters, see above |
| `static/vendor/` | Leaflet 1.9.4, Supercluster 8.0.1, d3 7.9.0, verbatim, original names |

Markers and clusters are separate modules: `clusters.js` never draws a site. It takes a
`createPointMarker` function from `main.js`, so either side can change on its own. Neither touches a
mapping library: both return `{lat, lon, element, zIndex}` for the adapter to place.

## What changed from the live code, and why

| Live site | Here | Reason |
|---|---|---|
| Google Maps JS API, `callback=initMap` | Google (async `importLibrary`) or Leaflet, behind an adapter | Leaflet needs no key locally; the Google adapter is the WebTRIS version |
| `google.maps.Marker` + PNG pins | `AdvancedMarkerElement` (Google) / `L.marker` (Leaflet), inline SVG | `Marker` deprecated Feb 2024; colours now come from config |
| MarkerClusterer v1 (2010) | Supercluster | deprecated; caused the zoom artefacts (below) |
| d3 4.9.1 | d3 7.9.0 | event handlers now take `(event, datum)` |
| `$.get` / `$.parseJSON` | `fetch`, cancellable | `$.parseJSON` deprecated in jQuery 3; jQuery dropped entirely |
| jQuery UI dialog | native `<dialog>` | no dependency |
| popup HTML built by string concatenation | DOM nodes | a description can't inject markup |
| coordinates cut with `substring(0, 8)` | rounded to 5 dp | truncation, not rounding |
| a year missing from the daily data → 0 → red | "No data" | it isn't 0 % |

**The cluster artefacts.** The live page creates every marker on the map itself (`map: map`), toggles
visibility separately with `setVisible`, *and* hands the same markers to MarkerClusterer v1, which
rebuilds clusters incrementally on `idle` from the markers in view. Three things are deciding what
is drawn, so cluster icons from one zoom can outlive the redraw and markers show through clusters.
Here Supercluster builds the full hierarchy for every zoom once, and each `moveend` reconciles the
map against its answer for the current view: what is not in the answer is removed, what is new is
added, nothing else touches the map. The smoke test checks after every zoom step (animated, and a
rapid burst) that the DOM holds exactly the markers the layer meant to draw, and that at UK zoom
the clusters account for all 20,076 sites once.

**Stacks.** 1,066 locations hold 2-9 sites at the same coordinates. No zoom separates them, so on the
live site all but the top pin are unreachable. They are drawn as one dot with a count badge that
opens a list.

## Colours

Checked with the dataviz palette validator, not by eye.

- **Site types**: MIDAS `#2a78d6`, TMU `#eb6834`, TAME `#1baf7a`, TRADS Legacy `#4a3aa7`. They pass
  colour-blindness separation over *all* pairs (worst CVD ΔE 9.2, normal-vision ΔE 16.3), since any
  two can sit next to each other on a map. Active = filled dot, inactive = hollow ring, so state is
  never colour-only.
- **Clusters**: a ring split by site-type share, with the count in the middle. Size grows with the log
  of the count. MarkerClusterer's blue/yellow/red only repeated the count.
- **Availability**: the live bands are kept (0-25, 26-40, 41-75, 76-100 %), recoloured as one blue
  ramp, darker = better, plus a light grey for no data. The live red/orange/yellow/green can't be
  told apart by red-green colour-blind readers.

## Notes

- CARTO's basemaps now return an "API KEY REQUIRED" watermark, so the light default is Esri World
  Light Gray. Check each provider's terms before using these tiles beyond local, low-volume use;
  replace them via `WEBTRIS_MAP_TILES_*` in `.env`.
- Availability figures are exactly what the public endpoints return; gaps there show as gaps here.
- `window.webtrisMap` exposes `{map, clusters, sites}` for the console and the smoke test.
- Smoke test browser: playwright's cached headless shell is used when the installed playwright wants
  another build. On this machine it was missing five system libraries; `apt-get download` +
  `dpkg-deb -x` into `/tmp/chromelibs` and `LD_LIBRARY_PATH=/tmp/chromelibs/root/usr/lib/x86_64-linux-gnu`
  works without root (libatk1.0-0t64, libatk-bridge2.0-0t64, libxdamage1, libasound2t64,
  libatspi2.0-0t64, libxres1).
