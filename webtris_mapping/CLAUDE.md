# WebTRIS mapping — project notes

A standalone, locally hosted map of WebTRIS traffic sites, built only on the public endpoints of
<https://webtris.nationalhighways.co.uk/>: markers, clusters, site popup, monthly + daily
availability heatmaps, on Leaflet or Google Maps. Full design notes in `20261202_225731_README.md`.

Published as the `webtris_mapping/` folder of a **public** GitHub repo. `.env` (holds the Google
Maps key) and `cache/` are gitignored and must stay out.

## Commands

```bash
make deps     # uv sync (python-dotenv)
make serve    # http://127.0.0.1:8790/  (?map=google, ?site=616)
make smoke    # with serve running: playwright checks on both engines, screenshots in tmp/
```

## Structure

```
20261202_225731_server.py      entry point, loads .env
20261202_225731_settings.py    every setting from the environment
20261202_225731_upstream.py    allowlisted fetches to the public WebTRIS endpoints + disk cache (cache/)
20261202_225731_handler.py     routing: static files and /api/*
20261202_225731_smoke_test.py  headless checks (playwright)
static/                        index.html, css, js modules, vendor (Leaflet, Supercluster, d3)
```

Env vars: `WEBTRIS_SITE_BASE`, `WEBTRIS_MAP_*` — see `.env.example`.
