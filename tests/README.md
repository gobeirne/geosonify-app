# Tests

Run automatically on every push by GitHub Actions (`.github/workflows/tests.yml`); results are in the repository's **Actions** tab.

**`node tests/run-all.js`** runs every Node test: the frozen-format and core-profile reference vectors in `spec/`, the GeoJSON exporter, and the sky and Starpin self-tests. A few need test-only packages, installed (pinned) with

    npm install --no-save jsdom@24.1.3 geojson-vt@3.2.1 vt-pbf@3.1.3 @mapbox/vector-tile@1.3.1 pbf@3.3.0 geographiclib-geodesic@2.2.0 js-sha3@0.9.2

A test counts as passed only if it exits with status 0 and its last line reports a pass.

The H3 and rHEALPix passphrase format (gis-pass-v1, `spec/FROZEN-GIS-PASS-V1.md`) is checked three ways: `gis-pass-app.test.js` runs the app's own module, with the app's own frozen shuffle, against every frozen vector; `gis-pass-crosslang.test.js` has the app, the JavaScript oracle and the Python oracle (`python3`, standard library only) agree on 3,000 fixed pseudo-random cases at every resolution; and `gis-pass-exhaustive.test.js` keys every cell at resolutions 0 to 4 and checks the keyed codes are valid, one-to-one and decode back, and that H3 breaks at most 38 parent links per resolution.

**`python tests/smoke.py`** opens the app in headless Chromium at phone size and checks that the home page renders without script errors, that every point and path vector in the core profile decodes in the app to the same place as the reference decoder, that the Wikipedia landing appears, that a route's display link shows its length, and that every guided tour, at phone and desktop widths, finds every control it points at and ends back where it started. It needs `pip install playwright==1.48.0` and `python -m playwright install chromium`, and the network (the libraries load from their CDNs).

Nothing here is loaded by the site.
