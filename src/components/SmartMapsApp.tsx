'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Compass } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DirectionsPanel } from '@/components/DirectionsPanel';
import { SearchBar } from '@/components/SearchBar';
import { useToast } from '@/components/ToastProvider';
import { useDirections } from '@/hooks/useDirections';
import { lookupCheckpointTown, useCityWeather, useRouteWeatherAlongWay } from '@/hooks/useWeather';
import { parseSearchQuery, PRESET_ROUTES } from '@/lib/routes-presets';
import type {
  GeocodeResult,
  MapStyle,
  PlaceEndpoint,
  PresetRoute,
  RadarFrame,
  TravelProfile,
} from '@/types/maps';

const RECENT_STORAGE_KEY = 'smart_maps_recent_routes_v1';

const SmartMap = dynamic(() => import('@/components/SmartMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-canvas">
      <div className="flex items-center gap-2 text-xs text-ink-muted">
        <Compass className="h-4 w-4 animate-spin text-route" />
        Loading satellite map…
      </div>
    </div>
  ),
});

async function geocodeFirst(query: string): Promise<PlaceEndpoint | null> {
  const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
  if (!res.ok) return null;
  const data = (await res.json()) as { results: GeocodeResult[] };
  const first = data.results[0];
  if (!first) return null;
  return {
    name: first.name,
    displayName: first.displayName,
    coordinates: { lat: first.lat, lng: first.lng },
  };
}

function encodeEndpoint(ep: PlaceEndpoint): string {
  return `${ep.coordinates.lat.toFixed(4)},${ep.coordinates.lng.toFixed(4)},${ep.name}`;
}

function decodeEndpoint(raw: string | null): PlaceEndpoint | null {
  if (!raw) return null;
  const parts = raw.split(',');
  if (parts.length < 3) return null;
  const lat = Number.parseFloat(parts[0]);
  const lng = Number.parseFloat(parts[1]);
  const name = parts.slice(2).join(',').trim();
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !name) return null;
  return { name, coordinates: { lat, lng } };
}

function loadRecentRoutes(): PresetRoute[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
}

export function SmartMapsApp() {
  const { notify } = useToast();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const hydratedRef = useRef(false);

  const [mapStyle, setMapStyle] = useState<MapStyle>('satellite');
  const [showLabels, setShowLabels] = useState(true);
  const [showRadar, setShowRadar] = useState(false);
  const [radarFrame, setRadarFrame] = useState<RadarFrame | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [hasPanelOpen, setHasPanelOpen] = useState(false);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);

  const [focusPlace, setFocusPlace] = useState<PlaceEndpoint | null>(null);
  const [origin, setOrigin] = useState<PlaceEndpoint | null>(null);
  const [destination, setDestination] = useState<PlaceEndpoint | null>(null);
  const [profile, setProfile] = useState<TravelProfile>('driving');
  const [departOffsetHours, setDepartOffsetHours] = useState(0);
  const [isLocating, setIsLocating] = useState(false);
  const [selectedCheckpointIdx, setSelectedCheckpointIdx] = useState<number | null>(null);
  const [hoveredSegmentIdx, setHoveredSegmentIdx] = useState<number | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const [townNames, setTownNames] = useState<Record<number, string>>({});
  const [recentRoutes, setRecentRoutes] = useState<PresetRoute[]>([]);

  const { route, isLoading: isLoadingRoute } = useDirections(origin, destination, profile);
  const {
    checkpoints,
    segments,
    departureWindows,
    bestWindowOffsetHours,
    isLoading: isLoadingRouteWeather,
    error: routeWeatherError,
  } = useRouteWeatherAlongWay(route, departOffsetHours);

  const {
    weather: cityWeather,
    isLoading: isLoadingCityWeather,
    error: cityWeatherError,
  } = useCityWeather(
    hasPanelOpen && focusPlace && !(origin && destination) ? focusPlace.coordinates : null
  );

  // Hydrate recent routes & shareable URL params once on client mount
  useEffect(() => {
    setRecentRoutes(loadRecentRoutes());
    if (hydratedRef.current || typeof window === 'undefined') return;
    hydratedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const parsedFrom = decodeEndpoint(params.get('from'));
    const parsedTo = decodeEndpoint(params.get('to'));
    const mode = params.get('mode');
    const depart = Number.parseInt(params.get('depart') ?? '0', 10);

    if (mode === 'driving' || mode === 'bike' || mode === 'foot') setProfile(mode);
    if ([0, 1, 3, 6, 12, 24].includes(depart)) setDepartOffsetHours(depart);

    if (parsedFrom && parsedTo) {
      setOrigin(parsedFrom);
      setDestination(parsedTo);
      setFocusPlace(parsedTo);
      setSearchQuery(`${parsedFrom.name} → ${parsedTo.name}`);
      setHasPanelOpen(true);
    } else if (parsedTo) {
      setDestination(parsedTo);
      setFocusPlace(parsedTo);
      setSearchQuery(parsedTo.name);
      setHasPanelOpen(true);
    }
  }, []);

  // Keep URL cleanly in sync so every route is reload-safe & shareable
  useEffect(() => {
    if (!hydratedRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams();
    if (hasPanelOpen && origin && destination) {
      params.set('from', encodeEndpoint(origin));
      params.set('to', encodeEndpoint(destination));
      if (profile !== 'driving') params.set('mode', profile);
      if (departOffsetHours > 0) params.set('depart', String(departOffsetHours));
    } else if (hasPanelOpen && destination) {
      params.set('to', encodeEndpoint(destination));
    }
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [hasPanelOpen, origin, destination, profile, departOffsetHours]);

  // Clear cached town labels when route endpoints change
  useEffect(() => {
    setTownNames({});
    setHoveredSegmentIdx(null);
  }, [origin, destination, profile]);

  // Save completed routes quietly into recent list (max 3, excludes presets)
  const recordRecentRoute = useCallback((orig: PlaceEndpoint, dest: PlaceEndpoint) => {
    if (orig.isUserLocation) return;
    const id = `${orig.name.toLowerCase()}->${dest.name.toLowerCase()}`;
    if (PRESET_ROUTES.some((p) => p.origin.name === orig.name && p.destination.name === dest.name)) {
      return;
    }
    const item: PresetRoute = {
      id,
      label: `${orig.name} → ${dest.name}`,
      origin: orig,
      destination: dest,
    };
    setRecentRoutes((prev) => {
      const next = [item, ...prev.filter((r) => r.id !== id)].slice(0, 3);
      try {
        window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleRadar = useCallback(async () => {
    if (showRadar) {
      setShowRadar(false);
      return;
    }
    setShowRadar(true);
    if (radarFrame) return;
    try {
      const res = await fetch('/api/radar');
      if (!res.ok) {
        notify('Live rain radar temporarily unavailable.', 'warning');
        setShowRadar(false);
        return;
      }
      const frame = (await res.json()) as RadarFrame;
      setRadarFrame(frame);
      notify('Rain radar overlay enabled', 'info');
    } catch {
      notify('Could not reach rain radar feed.', 'warning');
      setShowRadar(false);
    }
  }, [showRadar, radarFrame, notify]);

  const openPreset = useCallback((preset: PresetRoute) => {
    setOrigin(preset.origin);
    setDestination(preset.destination);
    setFocusPlace(preset.destination);
    setSearchQuery(preset.label);
    setSelectedCheckpointIdx(null);
    setHasPanelOpen(true);
    setMobileSheetExpanded(false);
  }, []);

  const handleSearchSubmit = useCallback(
    async (raw: string) => {
      const intent = parseSearchQuery(raw);

      if (intent.kind === 'route') {
        setIsSearching(true);
        try {
          const [origRes, destRes] = await Promise.all([
            geocodeFirst(intent.origin),
            geocodeFirst(intent.destination),
          ]);
          if (!origRes || !destRes) {
            notify('Could not find one or both locations.', 'warning');
            return;
          }
          setOrigin(origRes);
          setDestination(destRes);
          setFocusPlace(destRes);
          setSearchQuery(`${origRes.name} → ${destRes.name}`);
          setSelectedCheckpointIdx(null);
          setHasPanelOpen(true);
          setMobileSheetExpanded(false);
          recordRecentRoute(origRes, destRes);
        } catch {
          notify('Location search unavailable right now.', 'warning');
        } finally {
          setIsSearching(false);
        }
        return;
      }

      setIsSearching(true);
      try {
        const place = await geocodeFirst(intent.query);
        if (!place) {
          notify(`No results found for "${intent.query}".`, 'warning');
          return;
        }
        setFocusPlace(place);
        setDestination(place);
        setOrigin(null);
        setSearchQuery(place.name);
        setSelectedCheckpointIdx(null);
        setHasPanelOpen(true);
        setMobileSheetExpanded(false);
      } catch {
        notify('Location search unavailable right now.', 'warning');
      } finally {
        setIsSearching(false);
      }
    },
    [notify, recordRecentRoute]
  );

  const handlePickPlace = useCallback((place: GeocodeResult) => {
    const endpoint: PlaceEndpoint = {
      name: place.name,
      displayName: place.displayName,
      coordinates: { lat: place.lat, lng: place.lng },
    };
    setFocusPlace(endpoint);
    setDestination(endpoint);
    setOrigin(null);
    setSelectedCheckpointIdx(null);
    setHasPanelOpen(true);
    setMobileSheetExpanded(false);
  }, []);

  const handleUseMyLocation = useCallback(() => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      notify('Geolocation is not supported in this browser.', 'warning');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOrigin({
          name: 'My location',
          coordinates: {
            lat: Number(pos.coords.latitude.toFixed(5)),
            lng: Number(pos.coords.longitude.toFixed(5)),
          },
          isUserLocation: true,
        });
        setSelectedCheckpointIdx(null);
        setIsLocating(false);
      },
      () => {
        setIsLocating(false);
        notify('Location permission denied — type a starting city instead.', 'warning');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, [notify]);

  const handleSwapEndpoints = useCallback(() => {
    setOrigin(destination);
    setDestination(origin);
    setSelectedCheckpointIdx(null);
    if (origin) setFocusPlace(origin);
  }, [origin, destination]);

  const handleClear = useCallback(() => {
    setHasPanelOpen(false);
    setOrigin(null);
    setDestination(null);
    setFocusPlace(null);
    setSearchQuery('');
    setSelectedCheckpointIdx(null);
    setDepartOffsetHours(0);
    setMobileSheetExpanded(false);
  }, []);

  const handleSelectCheckpoint = useCallback(
    (idx: number) => {
      setSelectedCheckpointIdx(idx);
      setFocusToken((n) => n + 1);
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setMobileSheetExpanded(false);
      }
      // Lazily resolve town name for intermediate checkpoints only on click
      const cp = checkpoints.find((c) => c.index === idx);
      if (cp && idx > 0 && idx < checkpoints.length - 1 && !townNames[idx]) {
        lookupCheckpointTown(cp.coordinates).then((name) => {
          if (name) {
            setTownNames((prev) => ({ ...prev, [idx]: name }));
          }
        });
      }
    },
    [checkpoints, townNames]
  );

  const handleShareRoute = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      notify('Route link copied to clipboard', 'success');
    } catch {
      notify('Copy the URL from the address bar to share.', 'info');
    }
  }, [notify]);

  const panelProps = useMemo(
    () => ({
      focusPlace,
      origin,
      destination,
      profile,
      departOffsetHours,
      route,
      isLoadingRoute,
      checkpoints,
      segments,
      departureWindows,
      bestWindowOffsetHours,
      isLoadingRouteWeather,
      routeWeatherError,
      townNames,
      selectedCheckpointIdx,
      cityWeather,
      isLoadingCityWeather,
      cityWeatherError,
      isLocating,
      onProfileChange: setProfile,
      onDepartOffsetChange: setDepartOffsetHours,
      onSetOrigin: (place: PlaceEndpoint) => {
        setOrigin(place);
        setSelectedCheckpointIdx(null);
        if (destination) recordRecentRoute(place, destination);
      },
      onSetDestination: (place: PlaceEndpoint) => {
        setDestination(place);
        setFocusPlace(place);
        setSelectedCheckpointIdx(null);
        if (origin) recordRecentRoute(origin, place);
      },
      onSwapEndpoints: handleSwapEndpoints,
      onUseMyLocation: handleUseMyLocation,
      onSelectCheckpoint: handleSelectCheckpoint,
      onHoverSegment: setHoveredSegmentIdx,
      onShareRoute: handleShareRoute,
      onClose: handleClear,
    }),
    [
      focusPlace,
      origin,
      destination,
      profile,
      departOffsetHours,
      route,
      isLoadingRoute,
      checkpoints,
      segments,
      departureWindows,
      bestWindowOffsetHours,
      isLoadingRouteWeather,
      routeWeatherError,
      townNames,
      selectedCheckpointIdx,
      cityWeather,
      isLoadingCityWeather,
      cityWeatherError,
      isLocating,
      handleSwapEndpoints,
      handleUseMyLocation,
      handleSelectCheckpoint,
      handleShareRoute,
      handleClear,
      recordRecentRoute,
    ]
  );

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-canvas">
      <div className="absolute inset-0 z-0">
        <SmartMap
          hasPanelOpen={hasPanelOpen}
          mapStyle={mapStyle}
          showLabels={showLabels}
          showRadar={showRadar}
          radarFrame={radarFrame}
          focusPlace={focusPlace}
          origin={origin}
          destination={destination}
          route={route}
          checkpoints={checkpoints}
          segments={segments}
          townNames={townNames}
          hoveredSegmentIdx={hoveredSegmentIdx}
          selectedCheckpointIdx={selectedCheckpointIdx}
          focusToken={focusToken}
          onSelectCheckpoint={handleSelectCheckpoint}
          onMapStyleChange={setMapStyle}
          onToggleLabels={() => setShowLabels((v) => !v)}
          onToggleRadar={handleToggleRadar}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[1050] flex flex-col gap-2.5 md:inset-x-auto md:left-4 md:top-4 md:flex-row md:items-center">
        <div className="pointer-events-auto w-full md:w-[388px]">
          <SearchBar
            query={searchQuery}
            onQueryChange={setSearchQuery}
            isBusy={isSearching}
            hasPanelOpen={hasPanelOpen}
            recentRoutes={recentRoutes}
            onSubmitQuery={handleSearchSubmit}
            onPickPlace={handlePickPlace}
            onPickPreset={openPreset}
            onClear={handleClear}
            inputRef={searchInputRef}
          />
        </div>

        {!hasPanelOpen && (
          <div className="no-scrollbar pointer-events-auto flex items-center gap-2 overflow-x-auto pb-0.5 md:pb-0">
            {PRESET_ROUTES.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => openPreset(preset)}
                className="map-surface shrink-0 rounded-full px-3.5 py-2 text-[13px] font-medium text-ink shadow-floating transition hover:bg-surface-hover active:scale-95"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence>
        {hasPanelOpen && (
          <motion.aside
            key="desktop-directions"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="pointer-events-auto absolute bottom-4 left-4 top-[74px] z-[950] hidden w-[388px] md:block"
            aria-label="Directions and weather along the route"
          >
            <DirectionsPanel {...panelProps} />
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {hasPanelOpen && (
          <motion.div
            key="mobile-directions"
            initial={{ y: '100%' }}
            animate={{ y: mobileSheetExpanded ? '0%' : 'calc(100% - 152px)' }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
            className="pointer-events-auto fixed inset-x-0 bottom-0 z-[950] h-[78dvh] will-change-transform md:hidden"
            aria-label="Directions and weather sheet"
          >
            <DirectionsPanel
              {...panelProps}
              isMobileSheet
              mobileExpanded={mobileSheetExpanded}
              onToggleMobileSheet={() => setMobileSheetExpanded((v) => !v)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
