# Changelog

All notable changes to **Smart Maps** are documented in this file.

## 2026-12-20 — Smart Departure Windows, Advisories & Shareable Routes

- **Best Time to Leave (Zero Extra API Calls)**: Scored `Now`, `+1h`, `+3h`, `+6h`, `+12h`, and `+24h` departure windows directly from the existing 72-hour batched Open-Meteo request, adding colored status dots under every `Depart` button and a one-click nudge when a clearer window is available.
- **Road Hints & Lazy Town Lookup**: Extracted nearest highway/road names from OSRM steps onto intermediate checkpoints (e.g., `NH65 · 78 km`), and added `/api/reverse-geocode` called lazily only on checkpoint click to resolve nearest town names without risking Nominatim rate limits.
- **Rider-Aware Weather Advisories & ETA Buffer**: Added `wind_gusts_10m` and `uv_index` to `/api/route-weather`, added modest weather slowdown buffers to total ETA during rain/fog/severe conditions, and surfaced concise advisories for storms, fog, crosswinds, rain, heat, and UV tailored to `Drive` vs `Bike`/`Walk`.
- **Shareable URLs & Recent Routes**: Synced `from`, `to`, `mode`, and `depart` into the URL with a one-click copy-link button in `DirectionsPanel`, and stored up to 3 recent custom routes locally inside `SearchBar`.
- **UI & Polish Fixes**: Added hover-synced highlighting between the weather bar/timeline and map segments, visible inline weather error states, `suppressOpenRef` guard so `SearchBar` closes reliably on `Enter` and `Escape`, and `updateWhenIdle={false}` on the Esri place-labels overlay to reduce mid-zoom stretch blur.

## 2026-12-20 — Initial Focused Release

- **Satellite-First Map**: Default launch on **Esri World Imagery** with toggleable **Place Labels**, **Dark**, and **Light** map styles.
- **Traffic-Style Weather Along the Route**:
  - Samples checkpoints along actual **OSRM** road polylines.
  - Fetches arrival-hour forecasts in one batched **Open-Meteo** request (`/api/route-weather`) with **Now / +1h / +3h / +6h / +12h** departure shifting.
  - Renders color-coded route stretches (**Clear** green, **Cloudy** blue, **Rain** amber, **Severe** red), proportional weather bar, interactive checkpoint pills, tooltips, popups, and legend.
- **Practical ETA Calibration**:
  - Models **Bike** as a motorcycle/two-wheeler sharing the road network (instead of OSRM's `15 km/h` bicycle profile) and calibrates **Drive** and **Bike** speeds for urban, ghat, and highway conditions with proportional turn-step duration scaling.
  - Verified ETAs: Vizag Stn → Kailasagiri (`24m` Drive / `20m` Bike), Vizag → Araku (`2h 12m` / `2h 23m`), Mumbai → Pune (`2h 45m` / `3h 4m`), Hyderabad → Vijayawada (`4h 34m` / `5h 11m`).
- **Live Rain Radar & Single-City Forecast**: Added one-click **RainViewer** radar overlay (`/api/radar`), live city weather (`/api/weather`), **Nominatim** autocomplete (`/api/geocode`), GPS starting point, and responsive GPU-composited mobile bottom sheet.
- **Focused Scope**: Stripped unused itinerary, AI, saved-trip, Firebase, and export code/dependencies (`104` packages removed; `/` JS bundle `13.8 kB`).
