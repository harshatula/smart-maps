'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Compass } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DirectionsPanel } from '@/components/DirectionsPanel';
import { SearchBar } from '@/components/SearchBar';
import { useToast } from '@/components/ToastProvider';
import { useDirections } from '@/hooks/useDirections';
import { useCityWeather, useRouteWeatherAlongWay } from '@/hooks/useWeather';
import { parseSearchQuery, PRESET_ROUTES } from '@/lib/routes-presets';
import type {
  GeocodeResult,
  MapStyle,
  PlaceEndpoint,
  PresetRoute,
  RadarFrame,
  TravelProfile,
} from '@/types/maps';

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

export function SmartMapsApp() {
  const { notify } = useToast();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Satellite + labels default
  const [mapStyle, setMapStyle] = useState<MapStyle>('satellite');
  const [showLabels, setShowLabels] = useState(true);
  const [showRadar, setShowRadar] = useState(false);
  const [radarFrame, setRadarFrame] = useState<RadarFrame | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [hasPanelOpen, setHasPanelOpen] = useState(false);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);

  // Directions & weather-along-the-route state
  const [focusPlace, setFocusPlace] = useState<PlaceEndpoint | null>(null);
  const [origin, setOrigin] = useState<PlaceEndpoint | null>(null);
  const [destination, setDestination] = useState<PlaceEndpoint | null>(null);
  const [profile, setProfile] = useState<TravelProfile>('driving');
  const [departOffsetHours, setDepartOffsetHours] = useState(0);
  const [isLocating, setIsLocating] = useState(false);
  const [selectedCheckpointIdx, setSelectedCheckpointIdx] = useState<number | null>(null);
  const [focusToken, setFocusToken] = useState(0);

  const { route, isLoading: isLoadingRoute } = useDirections(origin, destination, profile);
  const {
    checkpoints,
    segments,
    isLoading: isLoadingRouteWeather,
  } = useRouteWeatherAlongWay(route, departOffsetHours);

  const { weather: cityWeather, isLoading: isLoadingCityWeather } = useCityWeather(
    hasPanelOpen && focusPlace && !(origin && destination) ? focusPlace.coordinates : null
  );

  // Keyboard shortcut `/` focuses search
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
    [notify]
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

  const handleSelectCheckpoint = useCallback((idx: number) => {
    setSelectedCheckpointIdx(idx);
    setFocusToken((n) => n + 1);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileSheetExpanded(false);
    }
  }, []);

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
      isLoadingRouteWeather,
      selectedCheckpointIdx,
      cityWeather,
      isLoadingCityWeather,
      isLocating,
      onProfileChange: setProfile,
      onDepartOffsetChange: setDepartOffsetHours,
      onSetOrigin: (place: PlaceEndpoint) => {
        setOrigin(place);
        setSelectedCheckpointIdx(null);
      },
      onSetDestination: (place: PlaceEndpoint) => {
        setDestination(place);
        setFocusPlace(place);
        setSelectedCheckpointIdx(null);
      },
      onSwapEndpoints: handleSwapEndpoints,
      onUseMyLocation: handleUseMyLocation,
      onSelectCheckpoint: handleSelectCheckpoint,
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
      isLoadingRouteWeather,
      selectedCheckpointIdx,
      cityWeather,
      isLoadingCityWeather,
      isLocating,
      handleSwapEndpoints,
      handleUseMyLocation,
      handleSelectCheckpoint,
      handleClear,
    ]
  );

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-canvas">
      {/* Full-bleed Satellite Map */}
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
          selectedCheckpointIdx={selectedCheckpointIdx}
          focusToken={focusToken}
          onSelectCheckpoint={handleSelectCheckpoint}
          onMapStyleChange={setMapStyle}
          onToggleLabels={() => setShowLabels((v) => !v)}
          onToggleRadar={handleToggleRadar}
        />
      </div>

      {/* Minimal Search Bar + 3 One-Click Route Chips on Launch */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[1050] flex flex-col gap-2.5 md:inset-x-auto md:left-4 md:top-4 md:flex-row md:items-center">
        <div className="pointer-events-auto w-full md:w-[388px]">
          <SearchBar
            query={searchQuery}
            onQueryChange={setSearchQuery}
            isBusy={isSearching}
            hasPanelOpen={hasPanelOpen}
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

      {/* Desktop Directions & Route Weather Panel */}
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

      {/* Mobile GPU-Composited Bottom Sheet */}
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
