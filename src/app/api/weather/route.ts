import { NextResponse } from 'next/server';
import type { WeatherReport } from '@/types/maps';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const lat = Number.parseFloat(searchParams.get('lat') ?? '');
  const lng = Number.parseFloat(searchParams.get('lng') ?? '');

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return NextResponse.json({ error: 'Valid lat and lng parameters are required.' }, { status: 400 });
  }

  const endpoint = new URL('https://api.open-meteo.com/v1/forecast');
  endpoint.searchParams.set('latitude', lat.toFixed(4));
  endpoint.searchParams.set('longitude', lng.toFixed(4));
  endpoint.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day'
  );
  endpoint.searchParams.set('hourly', 'temperature_2m,precipitation_probability,weather_code');
  endpoint.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset'
  );
  endpoint.searchParams.set('timezone', 'auto');
  endpoint.searchParams.set('forecast_days', '5');

  try {
    const res = await fetch(endpoint.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5500),
      next: { revalidate: 600 },
    });

    if (!res.ok) {
      return NextResponse.json({ error: 'Live weather unavailable.' }, { status: 502 });
    }

    const raw = (await res.json()) as {
      timezone?: string;
      current?: {
        time: string;
        temperature_2m: number;
        apparent_temperature: number;
        relative_humidity_2m: number;
        precipitation: number;
        wind_speed_10m: number;
        weather_code: number;
        is_day: number;
      };
      hourly?: {
        time: string[];
        temperature_2m: number[];
        precipitation_probability: (number | null)[];
        weather_code: number[];
      };
      daily?: {
        time: string[];
        weather_code: number[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
        precipitation_probability_max: (number | null)[];
        sunrise: string[];
        sunset: string[];
      };
    };

    if (!raw.current) {
      return NextResponse.json({ error: 'Incomplete weather response.' }, { status: 502 });
    }

    const hourlyTimes = raw.hourly?.time ?? [];
    const currentPrefix = raw.current.time.slice(0, 13);
    const startIdx = Math.max(0, hourlyTimes.findIndex((t) => t.startsWith(currentPrefix)));

    const report: WeatherReport = {
      coordinates: { lat, lng },
      timezone: raw.timezone ?? 'auto',
      fetchedAt: new Date().toISOString(),
      current: {
        temperatureC: Math.round(raw.current.temperature_2m),
        feelsLikeC: Math.round(raw.current.apparent_temperature),
        humidityPercent: Math.round(raw.current.relative_humidity_2m),
        precipitationMm: Number((raw.current.precipitation ?? 0).toFixed(1)),
        windSpeedKmh: Math.round(raw.current.wind_speed_10m ?? 0),
        weatherCode: raw.current.weather_code,
        isDay: raw.current.is_day === 1,
        time: raw.current.time,
      },
      hourly: hourlyTimes.slice(startIdx, startIdx + 12).map((time, offset) => {
        const idx = startIdx + offset;
        return {
          time,
          temperatureC: Math.round(raw.hourly?.temperature_2m[idx] ?? raw.current!.temperature_2m),
          precipitationProbability: Math.round(raw.hourly?.precipitation_probability[idx] ?? 0),
          weatherCode: raw.hourly?.weather_code[idx] ?? raw.current!.weather_code,
        };
      }),
      daily: (raw.daily?.time ?? []).slice(0, 5).map((date, idx) => ({
        date,
        weatherCode: raw.daily?.weather_code[idx] ?? raw.current!.weather_code,
        tempMaxC: Math.round(raw.daily?.temperature_2m_max[idx] ?? raw.current!.temperature_2m),
        tempMinC: Math.round(raw.daily?.temperature_2m_min[idx] ?? raw.current!.temperature_2m),
        precipitationProbabilityMax: Math.round(raw.daily?.precipitation_probability_max[idx] ?? 0),
        sunrise: raw.daily?.sunrise[idx] ?? '',
        sunset: raw.daily?.sunset[idx] ?? '',
      })),
    };

    return NextResponse.json(report);
  } catch {
    return NextResponse.json({ error: 'Could not reach live weather service.' }, { status: 502 });
  }
}
