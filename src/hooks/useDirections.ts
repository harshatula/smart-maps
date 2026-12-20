'use client';

import { useEffect, useMemo, useState } from 'react';
import type { PlaceEndpoint, RoadRouteResponse, TravelProfile } from '@/types/maps';

const cache = new Map<string, RoadRouteResponse>();

export function useDirections(
  origin: PlaceEndpoint | null,
  destination: PlaceEndpoint | null,
  profile: TravelProfile
) {
  const [entry, setEntry] = useState<{ key: string; data: RoadRouteResponse } | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const key = useMemo(() => {
    if (!origin || !destination) return '';
    return `${profile}:${origin.coordinates.lat.toFixed(4)},${origin.coordinates.lng.toFixed(4)}>${destination.coordinates.lat.toFixed(4)},${destination.coordinates.lng.toFixed(4)}`;
  }, [origin, destination, profile]);

  useEffect(() => {
    if (!origin || !destination || !key) {
      setEntry(null);
      setIsLoading(false);
      return;
    }

    const cached = cache.get(key);
    if (cached) {
      setEntry({ key, data: cached });
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    fetch('/api/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: origin.coordinates,
        destination: destination.coordinates,
        profile,
      }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as RoadRouteResponse;
      })
      .then((data) => {
        if (controller.signal.aborted || !data) return;
        cache.set(key, data);
        setEntry({ key, data });
      })
      .catch(() => {
        // Ignore abort/offline cleanly
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Strictly keyed so stale polylines from a previous city pair never leak
  const route = entry && entry.key === key ? entry.data : null;

  return { route, isLoading };
}
