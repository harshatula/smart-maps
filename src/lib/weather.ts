import type {
  RouteCheckpointWeather,
  TravelProfile,
  WeatherSeverity,
} from '@/types/maps';

export type WeatherTone = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog';

export interface WeatherDescriptor {
  label: string;
  shortLabel: string;
  tone: WeatherTone;
}

export const SEVERITY_RANK: Record<WeatherSeverity, number> = {
  clear: 0,
  cloudy: 1,
  rain: 2,
  severe: 3,
};

export const SEVERITY_META: Record<
  WeatherSeverity,
  { label: string; color: string; bgSoft: string; text: string }
> = {
  clear: {
    label: 'Clear',
    color: '#34c759',
    bgSoft: 'rgba(52, 199, 89, 0.14)',
    text: '#7ee797',
  },
  cloudy: {
    label: 'Cloudy',
    color: '#4da6ff',
    bgSoft: 'rgba(77, 166, 255, 0.15)',
    text: '#8cc5ff',
  },
  rain: {
    label: 'Rain',
    color: '#f59e0b',
    bgSoft: 'rgba(245, 158, 11, 0.15)',
    text: '#fcd074',
  },
  severe: {
    label: 'Severe',
    color: '#ef4444',
    bgSoft: 'rgba(239, 68, 68, 0.16)',
    text: '#fca5a5',
  },
};

export function describeWeatherCode(code: number): WeatherDescriptor {
  if (code === 0) return { label: 'Clear sky', shortLabel: 'Clear', tone: 'clear' };
  if (code === 1) return { label: 'Mostly clear', shortLabel: 'Clear', tone: 'clear' };
  if (code === 2) return { label: 'Partly cloudy', shortLabel: 'Partly cloudy', tone: 'cloudy' };
  if (code === 3) return { label: 'Overcast', shortLabel: 'Cloudy', tone: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Fog', shortLabel: 'Fog', tone: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', shortLabel: 'Drizzle', tone: 'rain' };
  if (code >= 61 && code <= 64) return { label: 'Rain', shortLabel: 'Rain', tone: 'rain' };
  if (code >= 65 && code <= 67) return { label: 'Heavy rain', shortLabel: 'Heavy rain', tone: 'storm' };
  if (code >= 71 && code <= 77) return { label: 'Snow', shortLabel: 'Snow', tone: 'snow' };
  if (code >= 80 && code <= 81) return { label: 'Rain showers', shortLabel: 'Showers', tone: 'rain' };
  if (code === 82) return { label: 'Heavy showers', shortLabel: 'Heavy rain', tone: 'storm' };
  if (code === 85 || code === 86) return { label: 'Snow showers', shortLabel: 'Snow', tone: 'snow' };
  if (code >= 95) return { label: 'Thunderstorm', shortLabel: 'Storm', tone: 'storm' };
  return { label: 'Variable', shortLabel: 'Mixed', tone: 'cloudy' };
}

export function classifyRouteWeather(
  weatherCode: number,
  precipitationProb: number,
  precipitationMm: number,
  windSpeedKmh: number,
  windGustsKmh = 0
): WeatherSeverity {
  if (
    weatherCode >= 95 ||
    weatherCode === 65 ||
    weatherCode === 66 ||
    weatherCode === 67 ||
    weatherCode === 82 ||
    weatherCode === 45 ||
    weatherCode === 48 ||
    precipitationMm >= 4 ||
    windSpeedKmh >= 42 ||
    windGustsKmh >= 60
  ) {
    return 'severe';
  }

  if (
    (weatherCode >= 51 && weatherCode <= 64) ||
    (weatherCode >= 71 && weatherCode <= 86) ||
    precipitationMm >= 0.4 ||
    precipitationProb >= 45 ||
    windSpeedKmh >= 30 ||
    windGustsKmh >= 45
  ) {
    return 'rain';
  }

  if (weatherCode === 2 || weatherCode === 3 || precipitationProb >= 20) {
    return 'cloudy';
  }

  return 'clear';
}

/**
 * Generates concise, profile-specific travel advisories strictly from real
 * checkpoint readings (returns null when conditions are uneventful).
 */
export function getRouteAdvisory(
  checkpoints: RouteCheckpointWeather[],
  profile: TravelProfile
): string | null {
  if (checkpoints.length === 0) return null;

  const isExposed = profile === 'bike' || profile === 'foot';
  const stormPt = checkpoints.find((c) => c.weatherCode >= 95);
  if (stormPt) {
    return isExposed
      ? `Thunderstorm risk near ${Math.round(stormPt.distanceKm)} km — consider delaying departure.`
      : `Thunderstorm near ${Math.round(stormPt.distanceKm)} km — expect low visibility and heavy spray.`;
  }

  const fogPt = checkpoints.find((c) => c.weatherCode === 45 || c.weatherCode === 48);
  if (fogPt) {
    return `Fog reported near ${Math.round(fogPt.distanceKm)} km — slow down and use low beams.`;
  }

  const maxGustPt = checkpoints.reduce((best, c) =>
    c.windGustsKmh > best.windGustsKmh ? c : best
  );
  if (isExposed && maxGustPt.windGustsKmh >= 35) {
    return `Gusts up to ${maxGustPt.windGustsKmh} km/h near ${Math.round(maxGustPt.distanceKm)} km — watch crosswinds.`;
  }

  const rainPt = checkpoints.find(
    (c) => c.severity === 'rain' || c.severity === 'severe' || c.precipitationProbability >= 45
  );
  if (rainPt) {
    return isExposed
      ? `Rain likely (${rainPt.precipitationProbability}%) near ${Math.round(rainPt.distanceKm)} km — carry rain gear.`
      : `Wet roads likely (${rainPt.precipitationProbability}%) near ${Math.round(rainPt.distanceKm)} km.`;
  }

  const hottest = checkpoints.reduce((best, c) =>
    c.temperatureC > best.temperatureC ? c : best
  );
  if (isExposed && (hottest.temperatureC >= 36 || hottest.uvIndex >= 8)) {
    return hottest.temperatureC >= 36
      ? `Peak heat ${hottest.temperatureC}°C along route — plan hydration breaks.`
      : `High UV (${Math.round(hottest.uvIndex)}) along route — wear sun protection.`;
  }

  return null;
}

/**
 * Estimates modest weather slowdown factor applied to total ETA when riding/driving
 * through rain, fog, or severe storms.
 */
export function getWeatherDelayMinutes(
  baseMinutes: number,
  checkpoints: RouteCheckpointWeather[],
  profile: TravelProfile
): number {
  if (checkpoints.length === 0 || baseMinutes <= 0) return 0;
  const severeCount = checkpoints.filter((c) => c.severity === 'severe').length;
  const rainCount = checkpoints.filter((c) => c.severity === 'rain').length;
  const severeFrac = severeCount / checkpoints.length;
  const rainFrac = rainCount / checkpoints.length;

  const severeMult = profile === 'bike' ? 0.28 : profile === 'foot' ? 0.2 : 0.18;
  const rainMult = profile === 'bike' ? 0.15 : profile === 'foot' ? 0.1 : 0.08;
  const extra = Math.round(baseMinutes * (severeFrac * severeMult + rainFrac * rainMult));
  return extra >= 2 ? extra : 0;
}

export function formatHourLabel(isoTime: string): string {
  const part = isoTime.split('T')[1];
  if (!part) return isoTime;
  const hour = Number.parseInt(part.slice(0, 2), 10);
  if (!Number.isFinite(hour)) return part.slice(0, 5);
  if (hour === 0) return '12 AM';
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return '12 PM';
  return `${hour - 12} PM`;
}

export function formatLocalTime(isoUtc: string): string {
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDayLabel(isoDate: string, idx: number): string {
  if (idx === 0) return 'Today';
  const dt = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}
