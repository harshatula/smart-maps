'use client';

import { useEffect, useMemo, useState } from 'react';
import { sampleRouteCheckpoints } from '@/lib/geo';
import { SEVERITY_RANK } from '@/lib/weather';
import type {
  Coordinates,
  DepartureWindowSummary,
  RoadRouteResponse,
  RouteCheckpointWeather,
  RouteWeatherResponse,
  RouteWeatherSegment,
  WeatherReport,
} from '@/types/maps';

const cityWeatherCache = new Map<string, { data: WeatherReport; expiresAt: number }>();
const routeWeatherCache = new Map<string, { data: RouteWeatherResponse; expiresAt: number }>();
const reverseCache = new Map<string, string | null>();

export function useCityWeather(coords: Coordinates | null) {
  const [entry, setEntry] = useState<{ key: string; data: WeatherReport } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const key = coords ? `${coords.lat.toFixed(2)},${coords.lng.toFixed(2)}` : '';

  useEffect(() => {
    if (!coords || !key) {
      setEntry(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    const cached = cityWeatherCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      setEntry({ key, data: cached.data });
      setIsLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    fetch(`/api/weather?lat=${coords.lat.toFixed(4)}&lng=${coords.lng.toFixed(4)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          setError('Live weather unavailable right now.');
          return null;
        }
        return (await res.json()) as WeatherReport;
      })
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        cityWeatherCache.set(key, { data, expiresAt: Date.now() + 10 * 60 * 1000 });
        setEntry({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not reach weather service.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const weather = entry && entry.key === key ? entry.data : null;
  return { weather, isLoading, error };
}

export function useRouteWeatherAlongWay(
  route: RoadRouteResponse | null,
  departOffsetHours: number
) {
  const sampled = useMemo(() => {
    if (!route || route.polyline.length < 2) return [];
    return sampleRouteCheckpoints(
      route.polyline,
      route.totalDistanceKm,
      route.totalDurationMinutes,
      route.steps
    );
  }, [route]);

  const routeKey = useMemo(() => {
    if (!route || sampled.length < 2) return '';
    const first = sampled[0].coordinates;
    const last = sampled[sampled.length - 1].coordinates;
    return `${route.profile}:${departOffsetHours}:${first.lat.toFixed(3)},${first.lng.toFixed(3)}>${last.lat.toFixed(3)},${last.lng.toFixed(3)}:${sampled.length}`;
  }, [route, sampled, departOffsetHours]);

  const [entry, setEntry] = useState<{ key: string; data: RouteWeatherResponse } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!routeKey || sampled.length === 0) {
      setEntry(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    const cached = routeWeatherCache.get(routeKey);
    if (cached && cached.expiresAt > Date.now()) {
      setEntry({ key: routeKey, data: cached.data });
      setIsLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    const nowMs = Date.now();
    const baseTimeIso = new Date(nowMs).toISOString();
    const departureTimeIso = new Date(nowMs + departOffsetHours * 3600 * 1000).toISOString();

    fetch('/api/route-weather', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkpoints: sampled, departureTimeIso, baseTimeIso }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          setError('Live route weather unavailable.');
          return null;
        }
        return (await res.json()) as RouteWeatherResponse;
      })
      .then((data) => {
        if (controller.signal.aborted || !data?.checkpoints) return;
        routeWeatherCache.set(routeKey, { data, expiresAt: Date.now() + 5 * 60 * 1000 });
        setEntry({ key: routeKey, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not reach route weather service.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkpoints = useMemo<RouteCheckpointWeather[]>(
    () => (entry && entry.key === routeKey ? entry.data.checkpoints : []),
    [entry, routeKey]
  );

  const departureWindows = useMemo<DepartureWindowSummary[]>(
    () => (entry && entry.key === routeKey ? entry.data.departureWindows ?? [] : []),
    [entry, routeKey]
  );

  const bestWindowOffsetHours =
    entry && entry.key === routeKey ? entry.data.bestWindowOffsetHours : 0;

  const segments = useMemo<RouteWeatherSegment[]>(() => {
    if (!route || checkpoints.length < 2) return [];
    const list: RouteWeatherSegment[] = [];

    for (let i = 0; i < checkpoints.length - 1; i++) {
      const a = checkpoints[i];
      const b = checkpoints[i + 1];
      const start = Math.max(0, Math.min(a.polylineIndex, route.polyline.length - 2));
      const end = Math.max(start + 1, Math.min(b.polylineIndex, route.polyline.length - 1));
      const positions = route.polyline.slice(start, end + 1);
      if (positions.length < 2) continue;

      const worst = SEVERITY_RANK[b.severity] > SEVERITY_RANK[a.severity] ? b : a;
      list.push({
        id: `seg-${i}-${a.polylineIndex}-${b.polylineIndex}`,
        fromIndex: a.index,
        toIndex: b.index,
        startKm: a.distanceKm,
        endKm: b.distanceKm,
        positions,
        severity: worst.severity,
        temperatureC: worst.temperatureC,
        weatherCode: worst.weatherCode,
        precipitationProbability: worst.precipitationProbability,
        windSpeedKmh: worst.windSpeedKmh,
        windGustsKmh: worst.windGustsKmh,
        arrivalTimeIso: worst.arrivalTimeIso,
        roadHint: a.roadHint ?? b.roadHint,
      });
    }

    return list;
  }, [route, checkpoints]);

  return { checkpoints, segments, departureWindows, bestWindowOffsetHours, isLoading, error };
}

export async function lookupCheckpointTown(coords: Coordinates): Promise<string | null> {
  const key = `${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`;
  if (reverseCache.has(key)) return reverseCache.get(key) ?? null;
  try {
    const res = await fetch(
      `/api/reverse-geocode?lat=${coords.lat.toFixed(4)}&lng=${coords.lng.toFixed(4)}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { label: string | null };
    reverseCache.set(key, data.label ?? null);
    return data.label ?? null;
  } catch {
    return null;
  }
}
