import type { WeatherSeverity } from '@/types/maps';

export type WeatherTone = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog';

export interface WeatherDescriptor {
  label: string;
  shortLabel: string;
  tone: WeatherTone;
}

export const SEVERITY_META: Record<
  WeatherSeverity,
  { label: string; color: string; bgSoft: string; text: string }
> = {
  clear: {
    label: 'Clear',
    color: '#34c759', // Traffic-green clear road
    bgSoft: 'rgba(52, 199, 89, 0.14)',
    text: '#7ee797',
  },
  cloudy: {
    label: 'Cloudy',
    color: '#4da6ff', // Mild sky blue
    bgSoft: 'rgba(77, 166, 255, 0.15)',
    text: '#8cc5ff',
  },
  rain: {
    label: 'Rain',
    color: '#f59e0b', // Caution amber
    bgSoft: 'rgba(245, 158, 11, 0.15)',
    text: '#fcd074',
  },
  severe: {
    label: 'Severe',
    color: '#ef4444', // Alert red (storm, fog, heavy rain, high wind)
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

/**
 * Classifies road stretch conditions into the 4 Google-Maps-Traffic-style colors:
 * green (Clear) -> blue (Cloudy) -> amber (Rain) -> red (Severe: storm/heavy rain/fog/strong wind).
 */
export function classifyRouteWeather(
  weatherCode: number,
  precipitationProb: number,
  precipitationMm: number,
  windSpeedKmh: number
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
    windSpeedKmh >= 42
  ) {
    return 'severe';
  }

  if (
    (weatherCode >= 51 && weatherCode <= 64) ||
    (weatherCode >= 71 && weatherCode <= 86) ||
    precipitationMm >= 0.4 ||
    precipitationProb >= 45 ||
    windSpeedKmh >= 30
  ) {
    return 'rain';
  }

  if (weatherCode === 2 || weatherCode === 3 || precipitationProb >= 20) {
    return 'cloudy';
  }

  return 'clear';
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
