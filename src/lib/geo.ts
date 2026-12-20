import type { Coordinates, RouteCheckpointInput, TurnStep } from '@/types/maps';

const EARTH_RADIUS_KM = 6371.0088;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_KM * c;
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(km >= 10 ? 0 : 1)} km`;
}

export function formatDuration(minutes: number): string {
  const rounded = Math.max(1, Math.round(minutes));
  if (rounded < 60) return `${rounded} min`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function buildCurvedSegment(a: Coordinates, b: Coordinates, segments = 16): [number, number][] {
  const pts: [number, number][] = [];
  const dLat = b.lat - a.lat;
  const dLng = b.lng - a.lng;
  const dist = Math.hypot(dLat, dLng);
  const curvature = Math.min(dist * 0.08, 0.015);
  const nx = dist > 0 ? -dLng / dist : 0;
  const ny = dist > 0 ? dLat / dist : 0;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const arch = Math.sin(Math.PI * t) * curvature;
    pts.push([a.lat + dLat * t + nx * arch, a.lng + dLng * t + ny * arch]);
  }
  return pts;
}

/**
 * Evenly samples road checkpoints along the actual OSRM polyline and optionally
 * attaches the nearest road/highway name from turn-by-turn steps.
 */
export function sampleRouteCheckpoints(
  polyline: [number, number][],
  totalDistanceKm: number,
  totalDurationMinutes: number,
  steps?: TurnStep[]
): RouteCheckpointInput[] {
  if (polyline.length < 2) return [];

  const cumulative: number[] = [0];
  for (let i = 1; i < polyline.length; i++) {
    const prev = { lat: polyline[i - 1][0], lng: polyline[i - 1][1] };
    const curr = { lat: polyline[i][0], lng: polyline[i][1] };
    cumulative.push(cumulative[i - 1] + haversineKm(prev, curr));
  }
  const polyTotal = cumulative[cumulative.length - 1];

  const targetCount =
    totalDistanceKm < 8
      ? 3
      : totalDistanceKm < 35
        ? 4
        : totalDistanceKm < 120
          ? 6
          : totalDistanceKm < 350
            ? 8
            : 10;

  const namedSteps = (steps ?? []).filter((s) => Boolean(s.roadName && s.roadName.trim().length > 1));

  const findNearestRoad = (coord: Coordinates): string | undefined => {
    if (namedSteps.length === 0) return undefined;
    let bestName: string | undefined;
    let bestDist = Infinity;
    for (const s of namedSteps) {
      const d = haversineKm(coord, s.location);
      if (d < bestDist) {
        bestDist = d;
        bestName = s.roadName?.trim();
      }
    }
    return bestDist <= Math.max(25, totalDistanceKm * 0.28) ? bestName : undefined;
  };

  const checkpoints: RouteCheckpointInput[] = [];
  let lastPolyIdx = 0;

  for (let i = 0; i < targetCount; i++) {
    const fraction = i / (targetCount - 1);
    let polyIdx = 0;

    if (i === 0) {
      polyIdx = 0;
    } else if (i === targetCount - 1) {
      polyIdx = polyline.length - 1;
    } else {
      const targetDist = polyTotal * fraction;
      let idx = lastPolyIdx;
      while (idx < cumulative.length - 2 && cumulative[idx] < targetDist) {
        idx++;
      }
      polyIdx = Math.max(lastPolyIdx + 1, Math.min(idx, polyline.length - 2));
    }

    if (i > 0 && polyIdx <= lastPolyIdx && i < targetCount - 1) {
      continue;
    }

    lastPolyIdx = polyIdx;
    const pt = polyline[polyIdx];
    const coord = { lat: Number(pt[0].toFixed(4)), lng: Number(pt[1].toFixed(4)) };
    const scaledDistance =
      polyTotal > 0 ? (cumulative[polyIdx] / polyTotal) * totalDistanceKm : totalDistanceKm * fraction;
    const etaOffset =
      totalDistanceKm > 0
        ? Math.round((scaledDistance / totalDistanceKm) * totalDurationMinutes)
        : 0;

    checkpoints.push({
      index: checkpoints.length,
      coordinates: coord,
      polylineIndex: polyIdx,
      distanceKm: Number(scaledDistance.toFixed(1)),
      etaOffsetMinutes: etaOffset,
      roadHint: i > 0 && i < targetCount - 1 ? findNearestRoad(coord) : undefined,
    });
  }

  return checkpoints;
}
