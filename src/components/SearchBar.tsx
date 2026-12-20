'use client';

import {
  Clock,
  CornerDownLeft,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PRESET_ROUTES } from '@/lib/routes-presets';
import type { GeocodeResult, PresetRoute } from '@/types/maps';

interface SearchBarProps {
  query: string;
  onQueryChange: (val: string) => void;
  isBusy: boolean;
  hasPanelOpen: boolean;
  recentRoutes: PresetRoute[];
  onSubmitQuery: (query: string) => void;
  onPickPlace: (place: GeocodeResult) => void;
  onPickPreset: (preset: PresetRoute) => void;
  onClear: () => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function SearchBar({
  query,
  onQueryChange,
  isBusy,
  hasPanelOpen,
  recentRoutes,
  onSubmitQuery,
  onPickPlace,
  onPickPreset,
  onClear,
  inputRef: externalRef,
}: SearchBarProps) {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const inputRef = externalRef ?? internalRef;
  const containerRef = useRef<HTMLDivElement>(null);
  const suppressOpenRef = useRef(false);

  const [isOpen, setIsOpen] = useState(false);
  const [places, setPlaces] = useState<GeocodeResult[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);

  const closeDropdown = () => {
    suppressOpenRef.current = true;
    setIsOpen(false);
    setPlaces([]);
    setSearchingPlaces(false);
    inputRef.current?.blur();
    setTimeout(() => {
      suppressOpenRef.current = false;
    }, 250);
  };

  useEffect(() => {
    if (isBusy) closeDropdown();
  }, [isBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        closeDropdown();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc, true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const trimmed = query.trim();
    const looksLikeRoute = /\bto\b/i.test(trimmed) || trimmed.includes('->') || trimmed.includes('→');
    if (!isOpen || trimmed.length < 3 || looksLikeRoute) {
      setPlaces([]);
      setSearchingPlaces(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchingPlaces(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { results: GeocodeResult[] };
        if (!controller.signal.aborted && !suppressOpenRef.current) {
          setPlaces(data.results.slice(0, 5));
        }
      } catch {
        // Ignore abort
      } finally {
        if (!controller.signal.aborted) setSearchingPlaces(false);
      }
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, isOpen]);

  const submitValue = (val: string) => {
    const cleaned = val.trim();
    if (!cleaned || isBusy) return;
    closeDropdown();
    onSubmitQuery(cleaned);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitValue(query);
        }}
        className={`map-surface flex h-12 w-full items-center gap-1 rounded-full pl-3.5 pr-1.5 shadow-floating transition-[border-color,box-shadow] duration-150 ${
          isOpen ? 'border-route/60 shadow-popover' : ''
        }`}
        role="search"
      >
        <Search className="h-[17px] w-[17px] shrink-0 text-ink-subtle" aria-hidden="true" />

        <label htmlFor="smart-maps-search" className="sr-only">
          Search a city or enter a route like Hyderabad to Vijayawada
        </label>
        <input
          ref={inputRef}
          id="smart-maps-search"
          type="text"
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            if (!suppressOpenRef.current && !isOpen) setIsOpen(true);
          }}
          onFocus={() => {
            if (!suppressOpenRef.current) setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Esc') {
              e.preventDefault();
              e.stopPropagation();
              closeDropdown();
            } else if (e.key === 'Enter') {
              closeDropdown();
            }
          }}
          placeholder="Search city or A to B…"
          autoComplete="off"
          maxLength={200}
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-[14px] text-ink placeholder:text-ink-subtle focus:outline-none"
        />

        {(query || hasPanelOpen) && (
          <button
            type="button"
            onClick={() => {
              if (query) {
                onQueryChange('');
                setPlaces([]);
                suppressOpenRef.current = false;
                inputRef.current?.focus();
              } else {
                closeDropdown();
                onClear();
              }
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition hover:bg-surface-hover hover:text-ink active:scale-95"
            aria-label={query ? 'Clear search' : 'Close directions'}
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <button
          type="submit"
          disabled={isBusy || !query.trim()}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${
            query.trim()
              ? 'bg-route text-canvas hover:bg-route-hover'
              : 'text-ink-subtle disabled:opacity-60'
          }`}
          aria-label="Get directions"
        >
          {isBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CornerDownLeft className="h-4 w-4" />
          )}
        </button>
      </form>

      {isOpen && (
        <div
          className="map-surface absolute left-0 right-0 top-[54px] z-[1200] overflow-hidden rounded-2xl py-2 shadow-popover"
          role="listbox"
          aria-label="Search suggestions"
        >
          {searchingPlaces && (
            <div className="flex items-center gap-2 px-3.5 py-2 text-xs text-ink-subtle">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-route" />
              Searching places…
            </div>
          )}

          {places.length > 0 && (
            <div className="mb-1.5 border-b border-line pb-1.5">
              {places.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    closeDropdown();
                    onQueryChange(place.name);
                    onPickPlace(place);
                  }}
                  className="flex w-full items-start gap-3 px-3.5 py-2 text-left transition hover:bg-surface-hover"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-route" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-ink">{place.name}</p>
                    <p className="truncate text-[11px] text-ink-subtle">{place.displayName}</p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {recentRoutes.length > 0 && query.trim().length === 0 && (
            <div className="mb-1.5 border-b border-line pb-1.5">
              <div className="px-3.5 pb-1 text-[11px] font-medium text-ink-subtle">Recent</div>
              {recentRoutes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    closeDropdown();
                    onQueryChange(item.label);
                    onPickPreset(item);
                  }}
                  className="flex w-full items-center gap-3 px-3.5 py-1.5 text-left text-[13px] text-ink transition hover:bg-surface-hover"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          )}

          <div className="px-3.5 pb-1 text-[11px] font-medium text-ink-subtle">
            Routes with live weather
          </div>
          {PRESET_ROUTES.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                closeDropdown();
                onQueryChange(preset.label);
                onPickPreset(preset);
              }}
              className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-[13px] text-ink transition hover:bg-surface-hover"
            >
              <Navigation className="h-3.5 w-3.5 shrink-0 text-route" />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
