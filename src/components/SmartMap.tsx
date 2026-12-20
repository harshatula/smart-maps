'use client';

import L from 'leaflet';
import { CloudRain, LocateFixed, Minus, Plus } from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { LayersPopover } from '@/components/LayersPopover';
import { formatDistance } from '@/lib/geo';
import { describeWeatherCode, formatLocalTime, SEVERITY_META } from '@/lib/weather';
import type {
  MapStyle,
  PlaceEndpoint,
  RadarFrame,
  RoadRouteResponse,
  RouteCheckpointWeather,
  RouteWeatherSegment,
  WeatherSeverity,
} from '@/types/maps';

interface SmartMapProps {
  hasPanelOpen: boolean;
  mapStyle: MapStyle;
  showLabels: boolean;
  showRadar: boolean;
  radarFrame: RadarFrame | null;
  focusPlace: PlaceEndpoint | null;
  origin: PlaceEndpoint | null;
  destination: PlaceEndpoint | null;
  route: RoadRouteResponse | null;
  checkpoints: RouteCheckpointWeather[];
  segments: RouteWeatherSegment[];
  townNames: Record<number, string>;
  hoveredSegmentIdx: number | null;
  selectedCheckpointIdx: number | null;
  focusToken: number;
  onSelectCheckpoint: (idx: number) => void;
  onMapStyleChange: (style: MapStyle) => void;
  onToggleLabels: () => void;
  onToggleRadar: () => void;
}

const CUSTOM_TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL?.trim() || '';
const CUSTOM_TILE_ATTR =
  process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION?.trim() ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const EXPLORE_CENTER: [number, number] = [20.9, 79.4];

function createEndpointIcon(label: string, variant: 'origin' | 'dest') {
  return L.divIcon({
    html: `<div class="smart-endpoint-pin smart-endpoint-pin--${variant}">${label}</div>`,
    className: 'smart-marker-wrap',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -16],
  });
}

function createCheckpointIcon(tempC: number, severity: WeatherSeverity, active: boolean) {
  const color = SEVERITY_META[severity].color;
  return L.divIcon({
    html: `<div class="wx-chip ${active ? 'wx-chip--active' : ''}" style="border-color:${active ? '#ffffff' : color};"><span class="wx-dot" style="background:${color};"></span><span>${tempC}°</span></div>`,
    className: 'smart-marker-wrap',
    iconSize: [48, 22],
    iconAnchor: [24, 11],
    popupAnchor: [0, -14],
  });
}

function getBoundsPadding(hasPanelOpen: boolean): {
  paddingTopLeft: [number, number];
  paddingBottomRight: [number, number];
} {
  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
  return {
    paddingTopLeft: isDesktop && hasPanelOpen ? [430, 82] : [28, 86],
    paddingBottomRight: isDesktop ? [80, 74] : [28, 178],
  };
}

function MapCameraController({
  hasPanelOpen,
  focusPlace,
  origin,
  destination,
  route,
  checkpoints,
  selectedCheckpointIdx,
  focusToken,
  markerRefs,
  onRegisterFit,
}: {
  hasPanelOpen: boolean;
  focusPlace: PlaceEndpoint | null;
  origin: PlaceEndpoint | null;
  destination: PlaceEndpoint | null;
  route: RoadRouteResponse | null;
  checkpoints: RouteCheckpointWeather[];
  selectedCheckpointIdx: number | null;
  focusToken: number;
  markerRefs: React.MutableRefObject<Map<number, L.Marker>>;
  onRegisterFit: (fn: () => void) => void;
}) {
  const map = useMap();
  const lastKeyRef = useRef('');

  useEffect(() => {
    const container = map.getContainer();
    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => map.invalidateSize({ animate: false }));
    });
    observer.observe(container);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [map]);

  const fitCurrent = useCallback(() => {
    map.stop();
    const padding = getBoundsPadding(hasPanelOpen);

    if (hasPanelOpen && origin && destination) {
      const pts: [number, number][] =
        route && route.polyline.length >= 2
          ? route.polyline
          : [
              [origin.coordinates.lat, origin.coordinates.lng],
              [destination.coordinates.lat, destination.coordinates.lng],
            ];
      map.fitBounds(L.latLngBounds(pts), { ...padding, maxZoom: 14, animate: true, duration: 0.55 });
      return;
    }

    if (hasPanelOpen && focusPlace) {
      const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
      const z = 11;
      if (isDesktop) {
        const proj = map.project([focusPlace.coordinates.lat, focusPlace.coordinates.lng], z);
        map.flyTo(map.unproject(proj.subtract([185, 0]), z), z, { duration: 0.6 });
      } else {
        map.flyTo([focusPlace.coordinates.lat, focusPlace.coordinates.lng], z, { duration: 0.6 });
      }
      return;
    }

    const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
    map.flyTo(EXPLORE_CENTER, isNarrow ? 4 : 5, { duration: 0.6 });
  }, [hasPanelOpen, origin, destination, route, focusPlace, map]);

  useEffect(() => {
    onRegisterFit(fitCurrent);
  }, [fitCurrent, onRegisterFit]);

  useEffect(() => {
    const key = !hasPanelOpen
      ? 'explore'
      : origin && destination
        ? `dir:${origin.coordinates.lat.toFixed(3)},${origin.coordinates.lng.toFixed(3)}>${destination.coordinates.lat.toFixed(3)},${destination.coordinates.lng.toFixed(3)}`
        : focusPlace
          ? `place:${focusPlace.coordinates.lat.toFixed(3)},${focusPlace.coordinates.lng.toFixed(3)}`
          : 'idle';

    if (lastKeyRef.current === key) return;
    lastKeyRef.current = key;
    fitCurrent();
  }, [hasPanelOpen, origin, destination, focusPlace, fitCurrent]);

  // Pan cleanly to checkpoint when selected from the panel
  useEffect(() => {
    if (selectedCheckpointIdx === null || focusToken === 0) return;
    const cp = checkpoints.find((c) => c.index === selectedCheckpointIdx);
    if (!cp) return;
    const zoom = Math.max(map.getZoom(), 9);
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    map.stop();
    if (isDesktop) {
      const proj = map.project([cp.coordinates.lat, cp.coordinates.lng], zoom);
      map.flyTo(map.unproject(proj.subtract([185, 0]), zoom), zoom, { duration: 0.5 });
    } else {
      map.flyTo([cp.coordinates.lat, cp.coordinates.lng], zoom, { duration: 0.5 });
    }
    const marker = markerRefs.current.get(cp.index);
    if (marker) {
      setTimeout(() => marker.openPopup(), 240);
    }
  }, [selectedCheckpointIdx, focusToken, checkpoints, map, markerRefs]);

  return null;
}

function RightMapControls({
  onFit,
  hasPanelOpen,
  mapStyle,
  onMapStyleChange,
  showLabels,
  onToggleLabels,
  showRadar,
  onToggleRadar,
  radarTimeLabel,
}: {
  onFit: () => void;
  hasPanelOpen: boolean;
  mapStyle: MapStyle;
  onMapStyleChange: (style: MapStyle) => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  showRadar: boolean;
  onToggleRadar: () => void;
  radarTimeLabel?: string | null;
}) {
  const map = useMap();

  return (
    <div
      className={`pointer-events-auto absolute right-4 z-[900] flex flex-col gap-2 transition-transform duration-200 ${
        hasPanelOpen ? 'bottom-[178px] md:bottom-14' : 'bottom-8'
      }`}
    >
      <div className="map-surface flex flex-col overflow-hidden rounded-xl shadow-floating">
        <button
          type="button"
          onClick={() => map.zoomIn()}
          className="flex h-10 w-10 items-center justify-center text-ink-muted transition hover:bg-surface-hover hover:text-ink active:scale-95"
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus className="h-[18px] w-[18px]" />
        </button>
        <div className="h-px bg-line" />
        <button
          type="button"
          onClick={() => map.zoomOut()}
          className="flex h-10 w-10 items-center justify-center text-ink-muted transition hover:bg-surface-hover hover:text-ink active:scale-95"
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus className="h-[18px] w-[18px]" />
        </button>
      </div>

      <button
        type="button"
        onClick={onFit}
        className="map-surface flex h-10 w-10 items-center justify-center rounded-xl text-ink-muted shadow-floating transition hover:bg-surface-hover hover:text-ink active:scale-95"
        aria-label={hasPanelOpen ? 'Fit route' : 'Reset map view'}
        title={hasPanelOpen ? 'Fit route' : 'Reset view'}
      >
        <LocateFixed className="h-[18px] w-[18px]" />
      </button>

      <button
        type="button"
        onClick={onToggleRadar}
        className={`map-surface relative flex h-10 w-10 items-center justify-center rounded-xl shadow-floating transition hover:bg-surface-hover active:scale-95 ${
          showRadar ? 'border-route/60 bg-route-soft text-route' : 'text-ink-muted hover:text-ink'
        }`}
        aria-label={showRadar ? 'Hide rain radar' : 'Show rain radar'}
        aria-pressed={showRadar}
        title={showRadar ? 'Hide rain radar' : 'Live rain radar'}
      >
        <CloudRain className="h-[18px] w-[18px]" />
      </button>

      <LayersPopover
        mapStyle={mapStyle}
        onMapStyleChange={onMapStyleChange}
        showLabels={showLabels}
        onToggleLabels={onToggleLabels}
        showRadar={showRadar}
        onToggleRadar={onToggleRadar}
        radarTimeLabel={radarTimeLabel}
      />
    </div>
  );
}

export default function SmartMap({
  hasPanelOpen,
  mapStyle,
  showLabels,
  showRadar,
  radarFrame,
  focusPlace,
  origin,
  destination,
  route,
  checkpoints,
  segments,
  townNames,
  hoveredSegmentIdx,
  selectedCheckpointIdx,
  focusToken,
  onSelectCheckpoint,
  onMapStyleChange,
  onToggleLabels,
  onToggleRadar,
}: SmartMapProps) {
  const markerRefs = useRef<Map<number, L.Marker>>(new Map());
  const fitFnRef = useRef<() => void>(() => {});

  const handleRegisterFit = useCallback((fn: () => void) => {
    fitFnRef.current = fn;
  }, []);

  const tileConfig = useMemo(() => {
    if (mapStyle === 'satellite') {
      return {
        key: 'satellite',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
      };
    }
    if (mapStyle === 'light') {
      return {
        key: 'light',
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      };
    }
    if (CUSTOM_TILE_URL) {
      return { key: 'custom-dark', url: CUSTOM_TILE_URL, attribution: CUSTOM_TILE_ATTR };
    }
    return {
      key: 'osm-dark',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    };
  }, [mapStyle]);

  const useCssDarkFilter = mapStyle === 'dark' && !CUSTOM_TILE_URL;

  const radarTimeLabel = useMemo(() => {
    if (!radarFrame) return null;
    return new Date(radarFrame.timestamp * 1000).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [radarFrame]);

  const hasRoute = Boolean(hasPanelOpen && origin && destination && route && route.polyline.length >= 2);
  const intermediateCheckpoints = useMemo(
    () => (checkpoints.length > 2 ? checkpoints.slice(1, -1) : []),
    [checkpoints]
  );

  return (
    <div
      className={`relative h-full w-full bg-canvas ${
        useCssDarkFilter ? 'smart-map-mode-dark' : ''
      } ${hasPanelOpen ? 'has-mobile-sheet' : ''}`}
    >
      <MapContainer
        center={EXPLORE_CENTER}
        zoom={5}
        zoomControl={false}
        scrollWheelZoom
        className="h-full w-full"
      >
        <TileLayer
          key={tileConfig.key}
          url={tileConfig.url}
          attribution={tileConfig.attribution}
          maxZoom={19}
          keepBuffer={3}
          updateWhenZooming={false}
        />

        {mapStyle === 'satellite' && showLabels && (
          <TileLayer
            key="esri-labels"
            url="https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
            opacity={0.92}
            updateWhenIdle={false}
          />
        )}

        {showRadar && radarFrame && (
          <TileLayer
            key={`radar-${radarFrame.timestamp}`}
            url={radarFrame.tileUrl}
            attribution={radarFrame.attribution}
            opacity={0.62}
            maxNativeZoom={7}
            maxZoom={19}
          />
        )}

        <MapCameraController
          hasPanelOpen={hasPanelOpen}
          focusPlace={focusPlace}
          origin={origin}
          destination={destination}
          route={route}
          checkpoints={checkpoints}
          selectedCheckpointIdx={selectedCheckpointIdx}
          focusToken={focusToken}
          markerRefs={markerRefs}
          onRegisterFit={handleRegisterFit}
        />

        <RightMapControls
          onFit={() => fitFnRef.current()}
          hasPanelOpen={hasPanelOpen}
          mapStyle={mapStyle}
          onMapStyleChange={onMapStyleChange}
          showLabels={showLabels}
          onToggleLabels={onToggleLabels}
          showRadar={showRadar}
          onToggleRadar={onToggleRadar}
          radarTimeLabel={radarTimeLabel}
        />

        {/* Single city focus pin (when user searched a city without choosing origin yet) */}
        {hasPanelOpen && focusPlace && !(origin && destination) && (
          <Marker
            position={[focusPlace.coordinates.lat, focusPlace.coordinates.lng]}
            icon={createEndpointIcon('●', 'dest')}
          >
            <Popup closeButton>
              <div className="w-[210px] p-3 text-ink">
                <h3 className="text-sm font-semibold text-white">{focusPlace.name}</h3>
                {focusPlace.displayName && (
                  <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
                    {focusPlace.displayName}
                  </p>
                )}
              </div>
            </Popup>
          </Marker>
        )}

        {/* Base road casing + Google-Maps-Traffic-style Weather-Colored Route Segments */}
        {hasRoute && route && (
          <Fragment key="weather-route">
            {/* Dark outer road casing so colored stretches pop cleanly off Satellite imagery */}
            <Polyline
              positions={route.polyline}
              pathOptions={{
                color: '#0b0e13',
                weight: 9,
                opacity: 0.72,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />

            {segments.length > 0 ? (
              segments.map((seg, i) => {
                const meta = SEVERITY_META[seg.severity];
                const desc = describeWeatherCode(seg.weatherCode);
                const isHovered = hoveredSegmentIdx === i;
                return (
                  <Polyline
                    key={seg.id}
                    positions={seg.positions}
                    pathOptions={{
                      color: meta.color,
                      weight: isHovered ? 7.5 : 5,
                      opacity: hoveredSegmentIdx !== null && !isHovered ? 0.55 : 0.96,
                      dashArray: route.source === 'estimate' ? '8 8' : undefined,
                      lineCap: 'round',
                      lineJoin: 'round',
                    }}
                  >
                    <Tooltip sticky direction="top" opacity={0.96}>
                      <span className="font-sans text-xs font-medium">
                        {seg.roadHint ? `${seg.roadHint} · ` : ''}
                        {formatDistance(seg.startKm)}–{formatDistance(seg.endKm)}: {meta.label} ·{' '}
                        {seg.temperatureC}°C ({desc.shortLabel})
                      </span>
                    </Tooltip>
                    <Popup closeButton>
                      <div className="w-[218px] p-3 text-ink">
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span>{meta.label} stretch</span>
                        </div>
                        <p className="mt-1 text-xs tabular-nums text-ink-muted">
                          {seg.roadHint ? `${seg.roadHint} · ` : ''}
                          {formatDistance(seg.startKm)} to {formatDistance(seg.endKm)}
                        </p>
                        <p className="mt-2 text-sm font-semibold tabular-nums text-white">
                          {seg.temperatureC}°C · {desc.label}
                        </p>
                        <p className="mt-1 text-xs tabular-nums text-ink-muted">
                          ETA {formatLocalTime(seg.arrivalTimeIso)} · Rain {seg.precipitationProbability}%
                        </p>
                        <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                          Wind {seg.windSpeedKmh} km/h (gusts {seg.windGustsKmh})
                        </p>
                      </div>
                    </Popup>
                  </Polyline>
                );
              })
            ) : (
              /* Instant neutral blue line until Open-Meteo route batch resolves */
              <Polyline
                positions={route.polyline}
                pathOptions={{
                  color: '#4da6ff',
                  weight: 4.5,
                  opacity: 0.88,
                  dashArray: route.source === 'estimate' ? '8 8' : undefined,
                  lineCap: 'round',
                  lineJoin: 'round',
                }}
              />
            )}
          </Fragment>
        )}

        {/* Intermediate Checkpoint Temperature Pills */}
        {hasRoute &&
          intermediateCheckpoints.map((cp) => {
            const desc = describeWeatherCode(cp.weatherCode);
            const meta = SEVERITY_META[cp.severity];
            return (
              <Marker
                key={`cp-${cp.index}`}
                position={[cp.coordinates.lat, cp.coordinates.lng]}
                icon={createCheckpointIcon(
                  cp.temperatureC,
                  cp.severity,
                  selectedCheckpointIdx === cp.index
                )}
                zIndexOffset={selectedCheckpointIdx === cp.index ? 850 : 620}
                ref={(inst) => {
                  if (inst) markerRefs.current.set(cp.index, inst);
                  else markerRefs.current.delete(cp.index);
                }}
                eventHandlers={{ click: () => onSelectCheckpoint(cp.index) }}
              >
                <Popup closeButton>
                  <div className="w-[224px] p-3 text-ink">
                    <div className="flex items-center justify-between gap-2 pr-5 text-xs">
                      <span className="font-semibold" style={{ color: meta.text }}>
                        {meta.label}
                      </span>
                      <span className="tabular-nums text-ink-subtle">
                        {formatDistance(cp.distanceKm)}
                      </span>
                    </div>
                    {(townNames[cp.index] || cp.roadHint) && (
                      <p className="mt-1 truncate text-xs font-medium text-ink">
                        {townNames[cp.index] ?? cp.roadHint}
                      </p>
                    )}
                    <p className="mt-0.5 text-base font-semibold tabular-nums text-white">
                      {cp.temperatureC}°C · {desc.shortLabel}
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-ink-muted">
                      ETA {formatLocalTime(cp.arrivalTimeIso)} · Feels {cp.feelsLikeC}°C
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                      Rain {cp.precipitationProbability}% · Wind {cp.windSpeedKmh} km/h (gusts{' '}
                      {cp.windGustsKmh})
                    </p>
                    {cp.uvIndex >= 3 && (
                      <p className="mt-0.5 text-xs tabular-nums text-ink-subtle">
                        UV index {Math.round(cp.uvIndex)}
                      </p>
                    )}
                  </div>
                </Popup>
              </Marker>
            );
          })}

        {/* Origin A & Destination B Markers */}
        {hasPanelOpen && origin && (
          <Marker
            position={[origin.coordinates.lat, origin.coordinates.lng]}
            icon={createEndpointIcon('A', 'origin')}
            zIndexOffset={700}
            ref={(inst) => {
              if (inst) markerRefs.current.set(0, inst);
              else markerRefs.current.delete(0);
            }}
          >
            <Popup closeButton>
              <div className="w-[210px] p-3 text-ink">
                <p className="text-[11px] text-ink-subtle">Start</p>
                <h3 className="text-sm font-semibold text-white">{origin.name}</h3>
                {checkpoints[0] && (
                  <p className="mt-1 text-xs tabular-nums text-ink-muted">
                    {checkpoints[0].temperatureC}°C ·{' '}
                    {describeWeatherCode(checkpoints[0].weatherCode).shortLabel} · Rain{' '}
                    {checkpoints[0].precipitationProbability}%
                  </p>
                )}
              </div>
            </Popup>
          </Marker>
        )}

        {hasPanelOpen && destination && (
          <Marker
            position={[destination.coordinates.lat, destination.coordinates.lng]}
            icon={createEndpointIcon('B', 'dest')}
            zIndexOffset={750}
            ref={(inst) => {
              if (checkpoints.length > 1) {
                const lastIdx = checkpoints[checkpoints.length - 1].index;
                if (inst) markerRefs.current.set(lastIdx, inst);
                else markerRefs.current.delete(lastIdx);
              }
            }}
          >
            <Popup closeButton>
              <div className="w-[210px] p-3 text-ink">
                <p className="text-[11px] text-route">Destination</p>
                <h3 className="text-sm font-semibold text-white">{destination.name}</h3>
                {checkpoints.length > 1 && (
                  <p className="mt-1 text-xs tabular-nums text-ink-muted">
                    {checkpoints[checkpoints.length - 1].temperatureC}°C ·{' '}
                    {describeWeatherCode(checkpoints[checkpoints.length - 1].weatherCode).shortLabel}{' '}
                    · Rain {checkpoints[checkpoints.length - 1].precipitationProbability}%
                  </p>
                )}
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>

      {/* Subtle Google-Maps-Traffic-style Weather Legend (shown only when a route is plotted) */}
      {hasRoute && segments.length > 0 && (
        <div className="map-surface pointer-events-none fixed bottom-[180px] left-3 z-[880] flex items-center gap-2.5 rounded-full px-3 py-1.5 text-[11px] font-medium text-ink shadow-floating md:bottom-5 md:left-auto md:right-4 md:gap-3">
          {(['clear', 'cloudy', 'rain', 'severe'] as WeatherSeverity[]).map((sev) => (
            <span key={sev} className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: SEVERITY_META[sev].color }}
              />
              <span className="text-ink-muted">{SEVERITY_META[sev].label}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
