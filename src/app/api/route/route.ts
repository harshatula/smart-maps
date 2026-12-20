import { NextResponse } from 'next/server';
import { buildCurvedSegment, haversineKm } from '@/lib/geo';
import type { Coordinates, RoadRouteResponse, TravelProfile, TurnStep } from '@/types/maps';

export const runtime = 'nodejs';

interface OsrmStep {
  distance: number;
  duration: number;
  name?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
    location?: [number, number];
  };
}

function isCoord(val: unknown): val is Coordinates {
  if (!val || typeof val !== 'object') return false;
  const c = val as { lat?: unknown; lng?: unknown };
  return (
    typeof c.lat === 'number' &&
    typeof c.lng === 'number' &&
    Number.isFinite(c.lat) &&
    Number.isFinite(c.lng) &&
    c.lat >= -90 &&
    c.lat <= 90 &&
    c.lng >= -180 &&
    c.lng <= 180
  );
}

function formatManeuver(step: OsrmStep): string {
  const type = step.maneuver?.type ?? 'continue';
  const modifier = step.maneuver?.modifier;
  const road = step.name?.trim();
  const onto = road ? ` onto ${road}` : '';

  if (type === 'depart') {
    return road ? `Head ${modifier ?? 'forward'} on ${road}` : `Depart ${modifier ?? ''}`.trim();
  }
  if (type === 'arrive') {
    return modifier ? `Arrive at destination (${modifier})` : 'Arrive at destination';
  }
  if (type === 'turn' || type === 'end of road') {
    return `Turn ${modifier ?? 'ahead'}${onto}`;
  }
  if (type === 'roundabout' || type === 'rotary') {
    return `Enter roundabout${onto}`;
  }
  if (type === 'fork') {
    return `Keep ${modifier ?? 'straight'} at fork${onto}`;
  }
  if (type === 'merge') {
    return `Merge ${modifier ?? ''}${onto}`.trim();
  }
  if (type === 'new name' || type === 'continue') {
    return road ? `Continue onto ${road}` : `Continue ${modifier ?? 'straight'}`;
  }
  return `${type.replace(/_/g, ' ')}${onto}`.replace(/^./, (c) => c.toUpperCase());
}

/**
 * Practical real-world ETA calibration.
 * Public OSRM uses optimistic free-flow car speeds (e.g. 76 km/h nonstop) and
 * treats `bike` as a 15 km/h bicycle. Here we model `bike` as a practical
 * two-wheeler/motorcycle sharing the road network with cars, scaled gently by
 * OSRM's road-character speed so twisty/urban roads remain slower than highways.
 */
function calculatePracticalDurationMinutes(
  distanceKm: number,
  rawOsrmDurationSec: number | null,
  profile: TravelProfile
): number {
  if (distanceKm <= 0.1) return 1;

  if (profile === 'foot') {
    const walkMinutes = (distanceKm / 4.8) * 60;
    return Math.max(1, Math.round(walkMinutes));
  }

  // Distance-based baseline speed (km/h): urban traffic -> highway cruising with tolls/stops
  const baseSpeedKmh =
    profile === 'driving'
      ? distanceKm <= 10
        ? 25
        : distanceKm <= 30
          ? 25 + ((distanceKm - 10) / 20) * 15 // 25 -> 40 km/h
          : distanceKm <= 150
            ? 40 + ((distanceKm - 30) / 120) * 15 // 40 -> 55 km/h
            : Math.min(60, 55 + ((distanceKm - 150) / 350) * 5) // 55 -> 60 km/h
      : // Practical two-wheeler / motorcycle: slightly nimbler in city, slightly steadier on highways
        distanceKm <= 10
        ? 29
        : distanceKm <= 30
          ? 29 + ((distanceKm - 10) / 20) * 10 // 29 -> 39 km/h
          : distanceKm <= 150
            ? 39 + ((distanceKm - 30) / 120) * 9 // 39 -> 48 km/h
            : Math.min(52, 48 + ((distanceKm - 150) / 350) * 4); // 48 -> 52 km/h

  // Preserve real road character (twisty ghat vs straight expressway) via bounded OSRM ratio
  let roadFactor = 1;
  if (rawOsrmDurationSec && rawOsrmDurationSec > 0) {
    const rawAvgKmh = distanceKm / (rawOsrmDurationSec / 3600);
    const referenceKmh = distanceKm <= 25 ? 45 : 70;
    roadFactor = Math.max(0.76, Math.min(1.1, rawAvgKmh / referenceKmh));
  }

  const adjustedSpeed = Math.max(15, baseSpeedKmh * roadFactor);
  // Add small realistic buffer for urban starts/stops
  const startStopBuffer = profile === 'driving' ? Math.min(8, Math.max(2, distanceKm * 0.08)) : Math.min(5, Math.max(1, distanceKm * 0.05));
  return Math.max(2, Math.round((distanceKm / adjustedSpeed) * 60 + startStopBuffer));
}

function buildEstimateFallback(origin: Coordinates, dest: Coordinates, profile: TravelProfile): RoadRouteResponse {
  const straight = haversineKm(origin, dest);
  const totalDistanceKm = Number((straight * 1.28).toFixed(2));
  const totalDurationMinutes = calculatePracticalDurationMinutes(totalDistanceKm, null, profile);

  return {
    polyline: buildCurvedSegment(origin, dest, 24),
    steps: [],
    totalDistanceKm,
    totalDurationMinutes,
    source: 'estimate',
    profile,
  };
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request.' }, { status: 400 });
  }

  const raw = body as { origin?: unknown; destination?: unknown; profile?: unknown };
  if (!isCoord(raw.origin) || !isCoord(raw.destination)) {
    return NextResponse.json({ error: 'Valid origin and destination coordinates are required.' }, { status: 400 });
  }

  const profile: TravelProfile =
    raw.profile === 'bike' || raw.profile === 'foot' ? raw.profile : 'driving';

  // Motorcycles/two-wheelers share the road network with cars; walking uses foot paths
  const osrmProfile = profile === 'foot' ? 'foot' : 'driving';
  const coordsParam = `${raw.origin.lng.toFixed(5)},${raw.origin.lat.toFixed(5)};${raw.destination.lng.toFixed(5)},${raw.destination.lat.toFixed(5)}`;
  const osrmUrl = `https://router.project-osrm.org/route/v1/${osrmProfile}/${coordsParam}?overview=full&geometries=geojson&steps=true`;

  try {
    const res = await fetch(osrmUrl, {
      headers: {
        'User-Agent': 'SmartMaps/3.0 (directions-route-weather)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5500),
      next: { revalidate: 3600 },
    });

    if (!res.ok) {
      return NextResponse.json(buildEstimateFallback(raw.origin, raw.destination, profile));
    }

    const data = (await res.json()) as {
      code?: string;
      routes?: {
        distance: number;
        duration: number;
        geometry?: { coordinates?: [number, number][] };
        legs?: { steps?: OsrmStep[] }[];
      }[];
    };

    const route = data.routes?.[0];
    const rawCoords = route?.geometry?.coordinates;
    if (data.code !== 'Ok' || !route || !rawCoords || rawCoords.length < 2) {
      return NextResponse.json(buildEstimateFallback(raw.origin, raw.destination, profile));
    }

    const polyline: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng]);
    const steps: TurnStep[] = [];
    for (const leg of route.legs ?? []) {
      for (const step of leg.steps ?? []) {
        if (step.distance < 15 && step.maneuver?.type !== 'arrive' && step.maneuver?.type !== 'depart') {
          continue;
        }
        const loc = step.maneuver?.location;
        steps.push({
          instruction: formatManeuver(step),
          roadName: step.name?.trim() || undefined,
          distanceKm: Number((step.distance / 1000).toFixed(2)),
          durationMinutes: Math.max(0, Math.round(step.duration / 60)),
          maneuverType: step.maneuver?.type ?? 'continue',
          modifier: step.maneuver?.modifier,
          location: loc ? { lat: loc[1], lng: loc[0] } : raw.origin,
        });
      }
    }

    const totalDistanceKm = Number((route.distance / 1000).toFixed(2));
    const totalDurationMinutes = calculatePracticalDurationMinutes(
      totalDistanceKm,
      route.duration,
      profile
    );

    // Scale individual turn-step durations proportionally so they match the calibrated ETA
    const scaleFactor =
      route.duration > 0 ? (totalDurationMinutes * 60) / route.duration : 1;
    for (const step of steps) {
      step.durationMinutes =
        step.distanceKm > 0.05
          ? Math.max(0, Math.round(step.durationMinutes * scaleFactor))
          : 0;
    }

    const response: RoadRouteResponse = {
      polyline,
      steps,
      totalDistanceKm,
      totalDurationMinutes,
      source: 'osrm',
      profile,
    };

    return NextResponse.json(response);
  } catch {
    return NextResponse.json(buildEstimateFallback(raw.origin, raw.destination, profile));
  }
}
