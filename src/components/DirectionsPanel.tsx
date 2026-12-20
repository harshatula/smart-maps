'use client';

import {
  ArrowUpDown,
  Bike,
  Car,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Droplets,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  Wind,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { WeatherGlyph } from '@/components/WeatherGlyph';
import { formatDistance, formatDuration } from '@/lib/geo';
import {
  describeWeatherCode,
  formatDayLabel,
  formatHourLabel,
  formatLocalTime,
  SEVERITY_META,
} from '@/lib/weather';
import type {
  GeocodeResult,
  PlaceEndpoint,
  RoadRouteResponse,
  RouteCheckpointWeather,
  RouteWeatherSegment,
  TravelProfile,
  WeatherReport,
} from '@/types/maps';

interface DirectionsPanelProps {
  focusPlace: PlaceEndpoint | null;
  origin: PlaceEndpoint | null;
  destination: PlaceEndpoint | null;
  profile: TravelProfile;
  departOffsetHours: number;
  route: RoadRouteResponse | null;
  isLoadingRoute: boolean;
  checkpoints: RouteCheckpointWeather[];
  segments: RouteWeatherSegment[];
  isLoadingRouteWeather: boolean;
  selectedCheckpointIdx: number | null;
  cityWeather: WeatherReport | null;
  isLoadingCityWeather: boolean;
  isLocating: boolean;
  onProfileChange: (profile: TravelProfile) => void;
  onDepartOffsetChange: (hours: number) => void;
  onSetOrigin: (place: PlaceEndpoint) => void;
  onSetDestination: (place: PlaceEndpoint) => void;
  onSwapEndpoints: () => void;
  onUseMyLocation: () => void;
  onSelectCheckpoint: (idx: number) => void;
  onClose: () => void;
  isMobileSheet?: boolean;
  mobileExpanded?: boolean;
  onToggleMobileSheet?: () => void;
}

const PROFILES: { id: TravelProfile; label: string; title: string; icon: typeof Car }[] = [
  { id: 'driving', label: 'Drive', title: 'Car / four-wheeler', icon: Car },
  { id: 'bike', label: 'Bike', title: 'Motorcycle / two-wheeler', icon: Bike },
  { id: 'foot', label: 'Walk', title: 'Walking (~4.8 km/h)', icon: Footprints },
];

const DEPART_OPTIONS = [
  { label: 'Now', hours: 0 },
  { label: '+1h', hours: 1 },
  { label: '+3h', hours: 3 },
  { label: '+6h', hours: 6 },
  { label: '+12h', hours: 12 },
];

function EndpointInput({
  label,
  value,
  placeholder,
  badge,
  onSelectPlace,
  trailingAction,
}: {
  label: string;
  value: string;
  placeholder: string;
  badge: 'A' | 'B';
  onSelectPlace: (place: PlaceEndpoint) => void;
  trailingAction?: React.ReactNode;
}) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    setText(value);
  }, [value]);

  useEffect(() => {
    const q = text.trim();
    if (!focused || q.length < 3 || q === value) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { results: GeocodeResult[] };
        if (!controller.signal.aborted) setResults(data.results.slice(0, 4));
      } catch {
        // Ignore abort
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 240);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, focused, value]);

  return (
    <div className="relative flex items-center gap-2">
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
          badge === 'A'
            ? 'border border-white/40 bg-canvas text-ink'
            : 'bg-route text-canvas'
        }`}
      >
        {badge}
      </span>

      <div className="relative flex-1">
        <label className="sr-only">{label}</label>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 160)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-line bg-canvas px-3 py-2 pr-9 text-xs text-ink placeholder:text-ink-subtle focus:border-route/60 focus:outline-none"
        />
        {trailingAction && (
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailingAction}</div>
        )}

        {focused && (searching || results.length > 0) && (
          <div className="map-surface custom-scroll absolute left-0 right-0 top-[38px] z-[1200] max-h-44 overflow-y-auto rounded-xl p-1 shadow-popover">
            {searching && (
              <div className="flex items-center gap-2 px-2.5 py-2 text-[11px] text-ink-subtle">
                <Loader2 className="h-3 w-3 animate-spin text-route" />
                Searching…
              </div>
            )}
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setText(r.name);
                  setFocused(false);
                  setResults([]);
                  onSelectPlace({
                    name: r.name,
                    displayName: r.displayName,
                    coordinates: { lat: r.lat, lng: r.lng },
                  });
                }}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-surface-hover"
              >
                <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-route" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{r.name}</p>
                  <p className="truncate text-[10px] text-ink-subtle">{r.displayName}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function summarizeConditions(checkpoints: RouteCheckpointWeather[]): {
  label: string;
  tone: 'clear' | 'cloudy' | 'rain' | 'severe';
} {
  if (checkpoints.length === 0) return { label: '', tone: 'clear' };
  const severe = checkpoints.filter((c) => c.severity === 'severe');
  const rain = checkpoints.filter((c) => c.severity === 'rain');
  const cloudy = checkpoints.filter((c) => c.severity === 'cloudy');

  if (severe.length > 0) {
    return {
      label: `Severe weather near ${formatDistance(severe[0].distanceKm)}`,
      tone: 'severe',
    };
  }
  if (rain.length > 0) {
    return {
      label: `Rain expected near ${formatDistance(rain[0].distanceKm)} (${rain[0].precipitationProbability}% chance)`,
      tone: 'rain',
    };
  }
  if (cloudy.length > checkpoints.length / 2) {
    return { label: 'Mostly cloudy along route', tone: 'cloudy' };
  }
  return { label: 'Clear conditions along route', tone: 'clear' };
}

export function DirectionsPanel({
  focusPlace,
  origin,
  destination,
  profile,
  departOffsetHours,
  route,
  isLoadingRoute,
  checkpoints,
  segments,
  isLoadingRouteWeather,
  selectedCheckpointIdx,
  cityWeather,
  isLoadingCityWeather,
  isLocating,
  onProfileChange,
  onDepartOffsetChange,
  onSetOrigin,
  onSetDestination,
  onSwapEndpoints,
  onUseMyLocation,
  onSelectCheckpoint,
  onClose,
  isMobileSheet = false,
  mobileExpanded = true,
  onToggleMobileSheet,
}: DirectionsPanelProps) {
  const [stepsExpanded, setStepsExpanded] = useState(false);

  const summary = summarizeConditions(checkpoints);
  const totalRouteKm = route?.totalDistanceKm ?? 1;

  return (
    <div
      className={`map-surface flex h-full flex-col overflow-hidden ${
        isMobileSheet ? 'rounded-t-2xl border-b-0 shadow-sheet' : 'rounded-2xl shadow-floating'
      }`}
    >
      {/* Mobile handle */}
      {isMobileSheet && (
        <button
          type="button"
          onClick={onToggleMobileSheet}
          className="flex w-full shrink-0 flex-col items-center justify-center py-2.5 active:opacity-75"
          aria-expanded={mobileExpanded}
          aria-label={mobileExpanded ? 'Collapse directions' : 'Expand directions'}
        >
          <span className="h-1 w-9 rounded-full bg-white/25" />
        </button>
      )}

      {/* Compact Top Controls */}
      <div className="shrink-0 space-y-2.5 border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div
            className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-canvas p-1"
            role="tablist"
            aria-label="Travel mode"
          >
            {PROFILES.map((item) => {
              const Icon = item.icon;
              const active = profile === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={item.title}
                  onClick={() => onProfileChange(item.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                    active ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface-hover hover:text-ink"
            aria-label="Close directions"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Origin / Destination inputs */}
        <div className="relative space-y-2 pr-8">
          <EndpointInput
            label="Starting point"
            value={origin?.name ?? ''}
            placeholder="Starting point or GPS…"
            badge="A"
            onSelectPlace={onSetOrigin}
            trailingAction={
              <button
                type="button"
                onClick={onUseMyLocation}
                disabled={isLocating}
                className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-route disabled:opacity-50"
                title="Use my location"
                aria-label="Use my location"
              >
                {isLocating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-route" />
                ) : (
                  <Crosshair className="h-3.5 w-3.5" />
                )}
              </button>
            }
          />

          <EndpointInput
            label="Destination"
            value={destination?.name ?? ''}
            placeholder="Destination…"
            badge="B"
            onSelectPlace={onSetDestination}
          />

          <button
            type="button"
            onClick={onSwapEndpoints}
            disabled={!origin && !destination}
            className="absolute right-0 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-surface-raised text-ink-muted transition hover:text-ink disabled:opacity-35"
            aria-label="Swap starting point and destination"
            title="Swap endpoints"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="custom-scroll flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-4">
        {/* Route Mode: ETA + Google-Maps-Traffic-Style Weather Strip + Checkpoints */}
        {origin && destination ? (
          <>
            {/* Departure Offset Selector */}
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                <Clock className="h-3.5 w-3.5" />
                Depart
              </span>
              <div className="inline-flex items-center gap-0.5 rounded-full bg-canvas p-0.5">
                {DEPART_OPTIONS.map((opt) => (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => onDepartOffsetChange(opt.hours)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium tabular-nums transition ${
                      departOffsetHours === opt.hours
                        ? 'bg-surface-raised text-ink'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Big ETA + Distance + Traffic-Style Proportional Weather Bar */}
            {isLoadingRoute ? (
              <div className="flex items-center gap-2 rounded-xl bg-canvas/80 px-3.5 py-4 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-route" />
                Finding best route…
              </div>
            ) : route ? (
              <div className="space-y-2.5 rounded-xl border border-line bg-canvas/75 p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span className="text-2xl font-semibold tabular-nums text-white">
                      {formatDuration(route.totalDurationMinutes)}
                    </span>
                    <span className="ml-2 text-xs tabular-nums text-ink-muted">
                      {formatDistance(route.totalDistanceKm)}
                    </span>
                  </div>
                  <span
                    className="text-[11px] text-ink-subtle"
                    title={
                      route.source === 'osrm'
                        ? 'OSRM road path with practical real-world speed calibration'
                        : 'Estimated distance & practical travel speed'
                    }
                  >
                    {route.source === 'osrm' ? 'Est. ETA · road' : 'Estimate'}
                  </span>
                </div>

                {/* Proportional Weather-Along-the-Route Bar (mirrors map polyline colors) */}
                {segments.length > 0 ? (
                  <div className="space-y-1.5">
                    <div
                      className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-surface-raised"
                      role="img"
                      aria-label={summary.label}
                    >
                      {segments.map((seg) => {
                        const pct = Math.max(
                          6,
                          ((seg.endKm - seg.startKm) / Math.max(totalRouteKm, 0.1)) * 100
                        );
                        return (
                          <div
                            key={seg.id}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: SEVERITY_META[seg.severity].color,
                            }}
                            title={`${formatDistance(seg.startKm)}–${formatDistance(seg.endKm)}: ${SEVERITY_META[seg.severity].label}`}
                          />
                        );
                      })}
                    </div>
                    <p
                      className="text-xs font-medium"
                      style={{ color: SEVERITY_META[summary.tone].text }}
                    >
                      {summary.label}
                    </p>
                  </div>
                ) : isLoadingRouteWeather ? (
                  <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
                    <Loader2 className="h-3 w-3 animate-spin text-route" />
                    Checking weather along route…
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Weather Along the Way Checkpoints Timeline */}
            {checkpoints.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-medium text-ink-muted">Weather along the way</h3>
                <div className="divide-y divide-line/60 rounded-xl border border-line bg-canvas/55">
                  {checkpoints.map((cp, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === checkpoints.length - 1;
                    const label = isFirst
                      ? origin.name
                      : isLast
                        ? destination.name
                        : `${formatDistance(cp.distanceKm)} mark`;
                    const desc = describeWeatherCode(cp.weatherCode);
                    const meta = SEVERITY_META[cp.severity];
                    const selected = selectedCheckpointIdx === cp.index;

                    return (
                      <button
                        key={cp.index}
                        type="button"
                        onClick={() => onSelectCheckpoint(cp.index)}
                        className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${
                          selected ? 'bg-route/[0.09]' : 'hover:bg-surface-hover/70'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-ink">{label}</p>
                          <p className="mt-0.5 text-[11px] tabular-nums text-ink-subtle">
                            {formatLocalTime(cp.arrivalTimeIso)}
                            {' · '}
                            {desc.shortLabel}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 text-right">
                          <WeatherGlyph code={cp.weatherCode} className="h-4 w-4" />
                          <div>
                            <p className="text-xs font-semibold tabular-nums text-ink">
                              {cp.temperatureC}°C
                            </p>
                            <p className="inline-flex items-center gap-1 text-[10px] tabular-nums text-ink-subtle">
                              <Droplets className="h-2.5 w-2.5 text-route" />
                              {cp.precipitationProbability}%
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Turn-by-turn steps (collapsed cleanly by default so weather stays primary) */}
            {route && route.steps.length > 0 && (
              <div className="border-t border-line pt-2.5">
                <button
                  type="button"
                  onClick={() => setStepsExpanded((v) => !v)}
                  className="flex w-full items-center justify-between py-1 text-xs font-medium text-ink"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Navigation className="h-3.5 w-3.5 text-route" />
                    Turn-by-turn directions ({route.steps.length})
                  </span>
                  {stepsExpanded ? (
                    <ChevronUp className="h-4 w-4 text-ink-subtle" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-ink-subtle" />
                  )}
                </button>

                {stepsExpanded && (
                  <ol className="mt-1.5 divide-y divide-line/60">
                    {route.steps.map((step, idx) => (
                      <li key={`${step.instruction}-${idx}`} className="flex items-start gap-2.5 py-2">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-raised text-[10px] tabular-nums text-ink-muted">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs leading-snug text-ink">{step.instruction}</p>
                          <p className="mt-0.5 text-[11px] tabular-nums text-ink-subtle">
                            {step.distanceKm > 0 ? formatDistance(step.distanceKm) : 'Start'}
                            {step.durationMinutes > 0 ? ` · ${formatDuration(step.durationMinutes)}` : ''}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </>
        ) : focusPlace ? (
          /* Single-City Weather View (while waiting for Starting Point / GPS) */
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-canvas/75 p-3.5 text-xs">
              <p className="font-medium text-ink">Route weather to {focusPlace.name}</p>
              <p className="mt-1 text-ink-muted">
                Enter a starting point above or tap GPS to draw the weather-colored route.
              </p>
              <button
                type="button"
                onClick={onUseMyLocation}
                disabled={isLocating}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-route px-3 py-1.5 text-xs font-semibold text-canvas transition hover:bg-route-hover disabled:opacity-50"
              >
                <Crosshair className="h-3.5 w-3.5" />
                {isLocating ? 'Locating…' : 'Use my location'}
              </button>
            </div>

            {isLoadingCityWeather && !cityWeather ? (
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-route" />
                Loading weather for {focusPlace.name}…
              </div>
            ) : cityWeather ? (
              <div className="space-y-3.5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs text-ink-muted">{focusPlace.name}</p>
                    <p className="mt-0.5 text-3xl font-semibold tabular-nums text-white">
                      {cityWeather.current.temperatureC}°C
                    </p>
                    <p className="text-xs text-ink-muted">
                      {describeWeatherCode(cityWeather.current.weatherCode).label}
                    </p>
                  </div>
                  <WeatherGlyph
                    code={cityWeather.current.weatherCode}
                    isDay={cityWeather.current.isDay}
                    className="h-9 w-9"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-canvas/80 px-2.5 py-2">
                    <span className="text-[10px] text-ink-subtle">Feels</span>
                    <p className="font-semibold tabular-nums text-ink">
                      {cityWeather.current.feelsLikeC}°C
                    </p>
                  </div>
                  <div className="rounded-xl bg-canvas/80 px-2.5 py-2">
                    <span className="text-[10px] text-ink-subtle">Humidity</span>
                    <p className="font-semibold tabular-nums text-ink">
                      {cityWeather.current.humidityPercent}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-canvas/80 px-2.5 py-2">
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-ink-subtle">
                      <Wind className="h-2.5 w-2.5" />
                      Wind
                    </span>
                    <p className="font-semibold tabular-nums text-ink">
                      {cityWeather.current.windSpeedKmh} km/h
                    </p>
                  </div>
                </div>

                {cityWeather.hourly.length > 0 && (
                  <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
                    {cityWeather.hourly.slice(0, 8).map((pt, i) => (
                      <div
                        key={pt.time}
                        className="flex min-w-[52px] shrink-0 flex-col items-center gap-1 rounded-xl bg-canvas/70 px-2 py-2"
                      >
                        <span className="text-[10px] text-ink-subtle">
                          {i === 0 ? 'Now' : formatHourLabel(pt.time)}
                        </span>
                        <WeatherGlyph code={pt.weatherCode} className="h-3.5 w-3.5" />
                        <span className="text-xs font-medium tabular-nums text-ink">
                          {pt.temperatureC}°
                        </span>
                        <span className="text-[10px] tabular-nums text-route">
                          {pt.precipitationProbability}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {cityWeather.daily.length > 0 && (
                  <div className="divide-y divide-line/60 rounded-xl bg-canvas/60 px-3">
                    {cityWeather.daily.map((d, i) => (
                      <div key={d.date} className="flex items-center justify-between py-2 text-xs">
                        <span className="w-12 font-medium text-ink">
                          {formatDayLabel(d.date, i)}
                        </span>
                        <WeatherGlyph code={d.weatherCode} className="h-4 w-4" />
                        <span className="w-10 text-right tabular-nums text-route">
                          {d.precipitationProbabilityMax}%
                        </span>
                        <span className="w-16 text-right tabular-nums text-ink-muted">
                          {d.tempMinC}° / <span className="text-ink">{d.tempMaxC}°</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
