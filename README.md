# Smart Maps

Satellite-first directions map that renders **live arrival-hour weather directly along your route** — color-coded stretch by stretch just like traffic on Google Maps.

![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=next.js)
![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9-199900?style=flat-square&logo=leaflet&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=flat-square&logo=vercel)

- **Repository:** [github.com/harshatula/smart-maps](https://github.com/harshatula/smart-maps)
- **Live Demo:** `[Add Vercel URL after importing repo]`

---

## Features

- **Satellite-First Map**: Opens directly on **Esri World Imagery** with toggleable **Place Labels** (`World_Boundaries_and_Places`), plus `Dark` and `Light` map styles inside **Layers**. Zero API keys required.
- **Weather Along the Route (Traffic-Style Polyline)**:
  - Samples checkpoints evenly along the actual **OSRM** road polyline (adaptive by trip distance) and attaches nearest highway/road hints from turn-by-turn steps.
  - Fetches **72 hours of hourly weather** (`temperature`, `feels like`, `rain probability`, `precipitation`, `wind speed`, `wind gusts`, `UV index`) in **one batched Open-Meteo call** (`/api/route-weather`) matched to each checkpoint's exact ETA.
  - **Best Time to Leave**: Scores **Now / +1h / +3h / +6h / +12h / +24h** departure windows from that same response, rendering colored status dots under every `Depart` option and nudging you when a later/earlier window is meaningfully clearer.
  - Colors every road stretch directly on the map with a dark outer casing for satellite contrast:
    - **Green (`Clear`)** — clear / mostly clear
    - **Blue (`Cloudy`)** — overcast or mild precipitation chance (`≥ 20%`)
    - **Amber (`Rain`)** — drizzle, rain, snow, `≥ 45%` rain probability, wind `≥ 30 km/h`, or gusts `≥ 45 km/h`
    - **Red (`Severe`)** — thunderstorm, heavy rain, fog, wind `≥ 42 km/h`, or gusts `≥ 60 km/h`
  - Includes a **proportional weather summary bar** with hover-synced map highlighting, **weather-buffered ETA** when rain/fog slows the trip, **profile-aware advisories** (e.g., crosswinds, rain gear, or peak heat/UV for `Bike`/`Walk`), interactive checkpoint temperature pills, lazy nearest-town lookup on click (`/api/reverse-geocode`), and a compact `Clear · Cloudy · Rain · Severe` legend.
- **Practical Calibrated ETAs (`Drive`, `Bike`, `Walk`)**:
  - Public OSRM treats `bike` as a `15 km/h` bicycle and returns optimistic free-flow highway car speeds. Smart Maps routes **Bike** (motorcycle/two-wheeler) on the road network and applies a distance-based real-world speed curve bounded by OSRM's road-character ratio (`0.76–1.10`) so urban, ghat, and highway ETAs are realistic.
  - Turn-by-turn step durations scale proportionally to match the calibrated total ETA.
- **Live Rain Radar Overlay**: One-click **RainViewer** past precipitation tile layer (`maxNativeZoom: 7`, hash-based path format) right on the map toolbar.
- **Shareable Routes & Recent History**: Routes sync cleanly into the URL (`?from=&to=&mode=&depart=`) with a one-click **Share** button; up to 3 recent custom routes are stored locally for quick recall inside the search bar.
- **Global Search & Single-City Weather**: Supports `"A to B"` / `"from A to B"` route queries, live **OpenStreetMap Nominatim** autocomplete, device GPS (`Use my location`), endpoint swapping, and single-city lookup with live current conditions, 8-hour strip, and 5-day forecast.
- **Zero API Keys Required**: Runs out of the box locally and on Vercel.

---

## Verified ETA Calibration Examples

Measured against live `/api/route` responses:

| Route | Distance | Drive (Car) | Bike (Two-wheeler) | Walk |
| --- | ---: | ---: | ---: | ---: |
| Vizag Station → Kailasagiri | 10.0 km | **24m** | **20m** | 2h 5m |
| Vizag → Araku Valley | 114.9 km | **2h 12m** | **2h 23m** | 23h 57m |
| Mumbai → Pune | 145.1 km | **2h 45m** | **3h 4m** | 30h 14m |
| Hyderabad → Vijayawada | 273.3 km | **4h 34m** | **5h 11m** | 56h 56m |

---

## Architecture

```mermaid
flowchart LR
    U["User (Browser)"] --> UI["SmartMapsApp\n(Next.js 15 Client)"]
    UI --> MAP["SmartMap\n(React-Leaflet v5 + Esri Satellite)"]
    UI -->|GET /api/geocode| GEO["Nominatim Proxy"]
    UI -->|POST /api/route| ROUTE["OSRM Proxy +\nPractical ETA Calibrator"]
    UI -->|POST /api/route-weather| RW["Batched Open-Meteo\n(ETA-Matched Hourly Forecast)"]
    UI -->|GET /api/weather| W["Open-Meteo City Forecast"]
    UI -->|GET /api/radar| RAD["RainViewer Radar Feed"]
```

### API Routes

| Endpoint | Method | Upstream Source | Purpose |
| --- | --- | --- | --- |
| `/api/geocode?q=...` | `GET` | OpenStreetMap Nominatim | Place/city autocomplete and lookup |
| `/api/reverse-geocode?lat=&lng=` | `GET` | OpenStreetMap Nominatim | Lazy nearest town name when clicking a checkpoint |
| `/api/route` | `POST` | OSRM (`driving` / `foot`) | Road geometry, turn-by-turn steps, calibrated Drive/Bike/Walk ETAs |
| `/api/route-weather` | `POST` | Open-Meteo (batch) | Arrival-hour weather, gusts, UV & 6 departure window scores |
| `/api/weather?lat=&lng=` | `GET` | Open-Meteo | Single-city current, hourly, and 5-day forecast |
| `/api/radar` | `GET` | RainViewer | Latest past precipitation radar tile frame |

---

## Project Structure

```text
src/
├── app/
│   ├── layout.tsx                  # DM Sans + DM Mono fonts, metadata, ToastProvider
│   ├── globals.css                 # Matte dark theme, tile-pane filter, marker styles
│   ├── page.tsx                    # App entry point
│   └── api/
│       ├── geocode/route.ts        # OpenStreetMap Nominatim place search
│       ├── reverse-geocode/route.ts # Lazy nearest-town lookup for clicked checkpoints
│       ├── route/route.ts          # OSRM geometry, steps & practical ETA calibration
│       ├── route-weather/route.ts  # Batched 72h Open-Meteo route & departure scoring
│       ├── weather/route.ts        # Single-location Open-Meteo forecast
│       └── radar/route.ts          # RainViewer latest radar tile frame
├── components/
│   ├── SmartMapsApp.tsx            # Root app state, keyboard `/` shortcut, responsive shell
│   ├── SmartMap.tsx                # Satellite map, colored weather polyline & checkpoints
│   ├── SearchBar.tsx               # Floating search bar, live suggestions & route presets
│   ├── DirectionsPanel.tsx         # Drive/Bike/Walk, Depart offset, weather bar & steps
│   ├── LayersPopover.tsx           # Map style, place labels & rain radar controls
│   ├── WeatherGlyph.tsx            # WMO weather condition icon mapper
│   └── ToastProvider.tsx           # Minimal pill notifications
├── hooks/
│   ├── useDirections.ts            # Keyed OSRM route fetching (prevents stale polylines)
│   └── useWeather.ts               # City forecast & polyline weather segmentation
├── lib/
│   ├── geo.ts                      # Haversine math & road checkpoint sampler
│   ├── weather.ts                  # WMO labels & 4-tier severity classifier
│   └── routes-presets.ts           # Example routes & "A to B" parser
└── types/
    └── maps.ts                     # Shared TypeScript interfaces
```

---

## Local Setup

```bash
git clone https://github.com/harshatula/smart-maps.git
cd smart-maps
npm install
npm run dev      # http://localhost:3000
```

### Verification Commands

```bash
npm run typecheck
npm run build
npm run start
```

### Optional Environment Variables

No API keys are required. Copy `.env.example` to `.env.local` only if you want to override the dark-mode tile layer (`NEXT_PUBLIC_MAP_TILE_URL`, `NEXT_PUBLIC_MAP_TILE_ATTRIBUTION`).

---

## Deployment (Vercel)

1. Import `harshatula/smart-maps` in [Vercel](https://vercel.com/new) (Next.js auto-detected via `vercel.json`).
2. Leave Environment Variables empty (zero keys required) and click **Deploy**.

> **Note on public APIs:** OSRM's public demo router, Nominatim, Open-Meteo, and RainViewer's free tier have rate limits suited for demos and personal use. Route geometry automatically falls back to Haversine curved estimates if OSRM is unreachable.

---

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for release notes and updates.
