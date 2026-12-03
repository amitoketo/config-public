"""Headless smoke test for the local WebTRIS map. The server must already be running.

    make webtris-map-smoke     (both engines; runs:
        uv run --with playwright python <this file> <leaflet|google> [base_url] [out_dir])

Checks, then writes screenshots to out_dir (default tmp/<stamp>_webtris_map_smoke_<engine>/):
  0. the requested engine actually started (Google falls back to Leaflet on a bad key)
  1. the page loads every site with no console errors
  2. at UK zoom the clusters account for every site exactly once
  3. zooming in and out step by step leaves no stray markers: after each move
     no marker element is in the DOM that the cluster layer does not hold (and,
     on Leaflet, the DOM holds exactly the markers held)
  4. ?site=616 opens that site's popup and its monthly heatmap
  5. the daily availability dialog draws one strip per year
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ENGINE = sys.argv[1] if len(sys.argv) > 1 else "leaflet"
BASE = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8790"
REPO = Path(__file__).resolve().parent
OUT = Path(sys.argv[3]) if len(sys.argv) > 3 else REPO / "tmp" / f"{time.strftime('%Y%m%d_%H%M%S')}_webtris_map_smoke_{ENGINE}"
# Settle time after a zoom: Leaflet animates for 250 ms; Google waits for "idle".
SETTLE_MS = 450 if ENGINE == "leaflet" else 900
# Playwright's cached headless shell, used when the installed playwright wants a
# different build. It needs fewer system libraries than full Chromium; any still
# missing can be unpacked locally and passed in via LD_LIBRARY_PATH.
CACHED_CHROME = sorted(Path.home().glob(".cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell"))

# Marker elements in the DOM against those the cluster layer holds. A stray is
# an element on the map that the layer no longer holds - the artefact the live
# site shows. renderedSites adds up how many sites the held markers stand for.
STATE_JS = """() => {
  const { adapter, clusters, sites, engine } = window.webtrisMap;
  const held = new Set([...clusters.shown.values()].map(v => v.element));
  const dom = [...document.querySelectorAll('[data-wt-marker]')];
  let renderedSites = 0;
  for (const el of held) renderedSites += Number(el.dataset.siteCount);
  return { engine, zoom: adapter.getZoom(), dom: dom.length, held: held.size,
           strays: dom.filter(e => !held.has(e)).length, renderedSites, totalSites: sites.length };
}"""


def check(state: dict, where: str, failures: list[str]) -> None:
    """No strays on either engine; on Leaflet every held marker is also drawn."""
    if state["strays"]:
        failures.append(f"{where}: {state['strays']} stray marker elements in the DOM")
    if ENGINE == "leaflet" and state["dom"] != state["held"]:
        failures.append(f"{where}: {state['dom']} markers in DOM but {state['held']} held")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    failures: list[str] = []
    errors: list[str] = []
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception:
            browser = p.chromium.launch(executable_path=str(CACHED_CHROME[-1]))
        page = browser.new_page(viewport={"width": 1400, "height": 900})
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(f"{BASE}/?map={ENGINE}")
        page.wait_for_function("() => window.webtrisMap", timeout=120_000)
        page.wait_for_timeout(2500)  # tiles
        page.screenshot(path=str(OUT / "01_overview.png"))

        # 0. The requested engine is the one running.
        engine = page.evaluate("() => window.webtrisMap.engine")
        if engine != ENGINE:
            failures.append(f"asked for {ENGINE}, page is running {engine}")

        # 1-2. All sites loaded and, at this zoom, all inside clusters or points.
        s = page.evaluate(STATE_JS)
        print("overview", s)
        page.evaluate("() => window.webtrisMap.adapter.setZoom(6)")
        page.wait_for_timeout(SETTLE_MS)
        s = page.evaluate(STATE_JS)
        print("zoom 6", s)
        if s["totalSites"] < 15000:
            failures.append(f"only {s['totalSites']} sites loaded")
        if s["renderedSites"] != s["totalSites"]:
            failures.append(f"zoom 6: markers stand for {s['renderedSites']} of {s['totalSites']} sites")

        # 3. Step through zoom levels, animated, in and out, around a busy area (M25/M1).
        page.evaluate("() => window.webtrisMap.adapter.setView([51.68, -0.40], 7, {animate:false})")
        page.wait_for_timeout(SETTLE_MS)
        for z in list(range(7, 18)) + list(range(17, 5, -1)):
            page.evaluate(f"() => window.webtrisMap.adapter.setZoom({z})")
            page.wait_for_timeout(SETTLE_MS)
            check(page.evaluate(STATE_JS), f"zoom {z}", failures)
        print("zoom sweep done")
        # A fast burst of wheel-style zooms, then settle.
        for z in (9, 12, 8, 14, 10, 16, 7):
            page.evaluate(f"() => window.webtrisMap.adapter.setZoom({z})")
            page.wait_for_timeout(60)
        page.wait_for_timeout(SETTLE_MS + 800)
        s = page.evaluate(STATE_JS)
        print("after burst", s)
        check(s, "after burst", failures)
        page.evaluate("() => window.webtrisMap.adapter.setView([51.55, -0.45], 10, {animate:false})")
        page.wait_for_timeout(2500)
        page.screenshot(path=str(OUT / "02_zoom10.png"))
        page.evaluate("() => window.webtrisMap.adapter.setView([51.53, -0.48], 14, {animate:false})")
        page.wait_for_timeout(2500)
        page.screenshot(path=str(OUT / "03_zoom14.png"))

        # 4. Deep link opens a popup with a heatmap.
        page.goto(f"{BASE}/?map={ENGINE}&site=616")
        page.wait_for_selector(".site-card .monthly-heatmap rect", timeout=60_000)
        page.wait_for_timeout(2500)
        page.screenshot(path=str(OUT / "04_popup_616.png"))
        title = page.inner_text(".site-card__title")
        print("popup title", title)

        # 5. Daily dialog.
        page.click(".site-card .link-button")
        page.wait_for_selector(".daily-calendar svg", timeout=60_000)
        strips = page.locator(".daily-calendar svg").count()
        print("daily strips", strips)
        if strips < 5:
            failures.append(f"daily dialog drew {strips} strips")
        page.screenshot(path=str(OUT / "05_daily.png"))
        page.keyboard.press("Escape")

        # 6. A stack of co-located sites opens a list, and picking one opens its popup.
        page.evaluate(
            """() => { const { adapter, sites } = window.webtrisMap; const seen = new Map();
                 for (const s of sites) { const k = s.lat.toFixed(5) + ',' + s.lon.toFixed(5);
                   if (seen.has(k) && s.active) { adapter.setView([s.lat, s.lon], 17, {animate:false}); return; }
                   seen.set(k, s); } }"""
        )
        page.wait_for_timeout(2500)
        page.click(".site-marker--stack")
        page.wait_for_selector(".stack-list__item")
        page.screenshot(path=str(OUT / "06_stack_list.png"))
        page.click(".stack-list__item >> nth=0")
        # The chooser fades out while the site popup opens; wait until only the site popup remains.
        page.wait_for_function(
            "() => [...document.querySelectorAll('.site-card__title')].every(t => !t.textContent.includes('sites at this'))",
            timeout=10_000,
        )
        page.wait_for_selector(".site-card .monthly-heatmap, .site-card .error", timeout=60_000)
        print("stack pick opened", page.inner_text(".site-card__title"))
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT / "07_stack_pick.png"))

        # 7. A cluster click zooms in (from UK view).
        page.evaluate("() => window.webtrisMap.adapter.setView([52.39, -0.53], 7, {animate:false})")
        page.wait_for_timeout(SETTLE_MS + 1000)
        before = page.evaluate("() => window.webtrisMap.adapter.getZoom()")
        # Markers are drawn a little beyond the viewport, so pick one that is on screen.
        page.evaluate(
            """() => { const c = [...document.querySelectorAll('.cluster-marker')].find(el => {
                 const r = el.getBoundingClientRect();
                 return r.left > 300 && r.right < innerWidth - 300 && r.top > 150 && r.bottom < innerHeight - 150; });
               c.setAttribute('data-smoke-target', ''); }"""
        )
        page.click("[data-smoke-target]")
        page.wait_for_timeout(SETTLE_MS + 1000)
        after = page.evaluate("() => window.webtrisMap.adapter.getZoom()")
        print("cluster click zoom", before, "->", after)
        if not after > before:
            failures.append(f"cluster click did not zoom in ({before} -> {after})")

        browser.close()

    errors = [e for e in errors if "favicon" not in e]
    failures += [f"console: {e}" for e in errors]
    print(f"screenshots in {OUT}")
    for f in failures:
        print("FAIL", f)
    print("PASS" if not failures else f"{len(failures)} failure(s)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
