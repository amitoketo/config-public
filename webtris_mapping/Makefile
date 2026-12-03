# Local WebTRIS map. README: 20261202_225731_README.md
.PHONY: deps serve smoke

# Install python-dotenv into .venv/ (uv).
deps:
	uv sync

# Serve http://127.0.0.1:8790/ (?map=google needs WEBTRIS_MAP_GOOGLE_API_KEY in .env).
serve:
	uv run python 20261202_225731_server.py

# With `make serve` running: headless checks on both engines, screenshots in tmp/.
smoke:
	for e in leaflet google; do uv run --with playwright python 20261202_225731_smoke_test.py $$e || exit 1; done
