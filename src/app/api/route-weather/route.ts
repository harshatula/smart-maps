import { NextResponse } from 'next/server';
import { classifyRouteWeather } from '@/lib/weather';
import type {
  RouteCheckpointInput,
  RouteCheckpointWeather,
  RouteWeatherResponse,
} from '@/types/maps';

export const runtime = 'nodejs';

interface OpenMeteoHourlyPayload {
  hourly?: {
    time: string[];
    temperature_2m: (number | null)[];
    apparent_temperature: (number | null)[];
    precipitation_probability: (number | null)[];
    precipitation: (number | null)[];
    weather_code: (number | null)[];
    wind_speed_10m: (number | null)[];
  };
}

function isValidCheckpoint(item: unknown): item is RouteCheckpointInput {
  if (!item || typeof item !== 'object') return false;
  const c = item as RouteCheckpointInput;
  return (
    typeof c.index === 'number' &&
    typeof c.polylineIndex === 'number' &&
    typeof c.distanceKm === 'number' &&
    typeof c.etaOffsetMinutes === 'number' &&
    Boolean(c.coordinates) &&
    Number.isFinite(c.coordinates.lat) &&
    Number.isFinite(c.coordinates.lng) &&
    c.coordinates.lat >= -90 &&
    c.coordinates.lat <= 90 &&
    c.coordinates.lng >= -180 &&
    c.coordinates.lng <= 180
  );
}

function findClosestHourIndex(times: string[], targetMs: number): number {
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < times.length; i++) {
    // Open-Meteo returns YYYY-MM-DDTHH:MM in GMT when timezone=GMT
    const ms = Date.parse(`${times[i]}:00Z`);
    if (Number.isNaN(ms)) continue;
    const diff = Math.abs(ms - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request.' }, { status: 400 });
  }

  const raw = body as { checkpoints?: unknown; departureTimeIso?: unknown };
  if (!Array.isArray(raw.checkpoints) || raw.checkpoints.length === 0 || raw.checkpoints.length > 14) {
    return NextResponse.json({ error: 'Provide between 1 and 14 checkpoints.' }, { status: 400 });
  }

  const checkpoints = raw.checkpoints.filter(isValidCheckpoint);
  if (checkpoints.length === 0) {
    return NextResponse.json({ error: 'No valid checkpoints supplied.' }, { status: 400 });
  }

  const parsedDeparture =
    typeof raw.departureTimeIso === 'string' ? Date.parse(raw.departureTimeIso) : NaN;
  const departureMs = Number.isNaN(parsedDeparture) ? Date.now() : parsedDeparture;

  // Single batch request to Open-Meteo across all road checkpoints in UTC/GMT
  const lats = checkpoints.map((c) => c.coordinates.lat.toFixed(4)).join(',');
  const lngs = checkpoints.map((c) => c.coordinates.lng.toFixed(4)).join(',');

  const endpoint = new URL('https://api.open-meteo.com/v1/forecast');
  endpoint.searchParams.set('latitude', lats);
  endpoint.searchParams.set('longitude', lngs);
  endpoint.searchParams.set(
    'hourly',
    'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m'
  );
  endpoint.searchParams.set('timezone', 'GMT');
  endpoint.searchParams.set('forecast_days', '3');

  try {
    const res = await fetch(endpoint.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6500),
      next: { revalidate: 300 },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: 'Route weather service temporarily unavailable.' },
        { status: 502 }
      );
    }

    const json = (await res.json()) as OpenMeteoHourlyPayload | OpenMeteoHourlyPayload[];
    const list: OpenMeteoHourlyPayload[] = Array.isArray(json) ? json : [json];

    const results: RouteCheckpointWeather[] = checkpoints.map((cp, idx) => {
      const payload = list[idx] ?? list[0];
      const hourly = payload?.hourly;
      const arrivalMs = departureMs + cp.etaOffsetMinutes * 60 * 1000;
      const hIdx = hourly?.time ? findClosestHourIndex(hourly.time, arrivalMs) : 0;

      const temperatureC = Math.round(hourly?.temperature_2m?.[hIdx] ?? 0);
      const feelsLikeC = Math.round(hourly?.apparent_temperature?.[hIdx] ?? temperatureC);
      const precipitationProbability = Math.round(hourly?.precipitation_probability?.[hIdx] ?? 0);
      const precipitationMm = Number((hourly?.precipitation?.[hIdx] ?? 0).toFixed(1));
      const weatherCode = Math.round(hourly?.weather_code?.[hIdx] ?? 0);
      const windSpeedKmh = Math.round(hourly?.wind_speed_10m?.[hIdx] ?? 0);

      return {
        ...cp,
        arrivalTimeIso: new Date(arrivalMs).toISOString(),
        temperatureC,
        feelsLikeC,
        windSpeedKmh,
        precipitationMm,
        precipitationProbability,
        weatherCode,
        severity: classifyRouteWeather(
          weatherCode,
          precipitationProbability,
          precipitationMm,
          windSpeedKmh
        ),
      };
    });

    const response: RouteWeatherResponse = {
      checkpoints: results,
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(response);
  } catch {
    return NextResponse.json({ error: 'Could not reach live weather service.' }, { status: 502 });
  }
}
