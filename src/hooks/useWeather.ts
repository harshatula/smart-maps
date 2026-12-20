'use client';

import { useEffect, useMemo, useState } from 'react';
import { sampleRouteCheckpoints } from '@/lib/geo';
import type {
  Coordinates,
  RoadRouteResponse,
  RouteCheckpointWeather,
  RouteWeatherResponse,
  RouteWeatherSegment,
  WeatherReport,
  WeatherSeverity,
} from '@/types/maps';

const cityWeatherCache = new Map<string, { data: WeatherReport; expiresAt: number }>();
const routeWeatherCache = new Map<string, { data: RouteCheckpointWeather[]; expiresAt: number }>();

const SEVERITY_RANK: Record<WeatherSeverity, number> = {
  clear: 0,
  cloudy: 1,
  rain: 2,
  severe: 3,
};

export function useCityWeather(coords: Coordinates | null) {
  const [entry, setEntry] = useState<{ key: string; data: WeatherReport } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const key = coords ? `${coords.lat.toFixed(2)},${coords.lng.toFixed(2)}` : '';

  useEffect(() => {
    if (!coords || !key) {
      setEntry(null);
      setIsLoading(false);
      return;
    }

    const cached = cityWeatherCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      setEntry({ key, data: cached.data });
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    fetch(`/api/weather?lat=${coords.lat.toFixed(4)}&lng=${coords.lng.toFixed(4)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as WeatherReport;
      })
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        cityWeatherCache.set(key, { data, expiresAt: Date.now() + 10 * 60 * 1000 });
        setEntry({ key, data });
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const weather = entry && entry.key === key ? entry.data : null;
  return { weather, isLoading };
}

/**
 * Samples evenly spaced road points along the real OSRM polyline, fetches
 * arrival-hour Open-Meteo forecasts in ONE batch request, and slices the road
 * polyline into traffic-style weather-colored segments.
 */
export function useRouteWeatherAlongWay(
  route: RoadRouteResponse | null,
  departOffsetHours: number
) {
  const sampled = useMemo(() => {
    if (!route || route.polyline.length < 2) return [];
    return sampleRouteCheckpoints(
      route.polyline,
      route.totalDistanceKm,
      route.totalDurationMinutes
    );
  }, [route]);

  const routeKey = useMemo(() => {
    if (!route || sampled.length < 2) return '';
    const first = sampled[0].coordinates;
    const last = sampled[sampled.length - 1].coordinates;
    return `${route.profile}:${departOffsetHours}:${first.lat.toFixed(3)},${first.lng.toFixed(3)}>${last.lat.toFixed(3)},${last.lng.toFixed(3)}:${sampled.length}`;
  }, [route, sampled, departOffsetHours]);

  const [entry, setEntry] = useState<{ key: string; data: RouteCheckpointWeather[] } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!routeKey || sampled.length === 0) {
      setEntry(null);
      setIsLoading(false);
      return;
    }

    const cached = routeWeatherCache.get(routeKey);
    if (cached && cached.expiresAt > Date.now()) {
      setEntry({ key: routeKey, data: cached.data });
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    const departureTimeIso = new Date(Date.now() + departOffsetHours * 3600 * 1000).toISOString();

    fetch('/api/route-weather', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkpoints: sampled, departureTimeIso }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as RouteWeatherResponse;
      })
      .then((data) => {
        if (controller.signal.aborted || !data?.checkpoints) return;
        routeWeatherCache.set(routeKey, {
          data: data.checkpoints,
          expiresAt: Date.now() + 5 * 60 * 1000,
        });
        setEntry({ key: routeKey, data: data.checkpoints });
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkpoints = useMemo<RouteCheckpointWeather[]>(
    () => (entry && entry.key === routeKey ? entry.data : []),
    [entry, routeKey]
  );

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

      // Color each road stretch by the worse of its two bounding checkpoints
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
        arrivalTimeIso: worst.arrivalTimeIso,
      });
    }

    return list;
  }, [route, checkpoints]);

  return { checkpoints, segments, isLoading };
}
