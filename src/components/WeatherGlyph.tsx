'use client';

import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from 'lucide-react';
import { describeWeatherCode } from '@/lib/weather';

interface WeatherGlyphProps {
  code: number;
  isDay?: boolean;
  className?: string;
}

export function WeatherGlyph({ code, isDay = true, className = 'h-4 w-4' }: WeatherGlyphProps) {
  const { tone } = describeWeatherCode(code);

  if (tone === 'clear') {
    return isDay ? (
      <Sun className={`${className} text-amber-300`} aria-hidden="true" />
    ) : (
      <Moon className={`${className} text-sky-200`} aria-hidden="true" />
    );
  }
  if (tone === 'cloudy') {
    return code === 2 ? (
      <CloudSun className={`${className} text-slate-200`} aria-hidden="true" />
    ) : (
      <Cloud className={`${className} text-slate-300`} aria-hidden="true" />
    );
  }
  if (tone === 'rain') {
    return <CloudRain className={`${className} text-sky-300`} aria-hidden="true" />;
  }
  if (tone === 'storm') {
    return <CloudLightning className={`${className} text-amber-300`} aria-hidden="true" />;
  }
  if (tone === 'snow') {
    return <CloudSnow className={`${className} text-sky-100`} aria-hidden="true" />;
  }
  return <CloudFog className={`${className} text-slate-300`} aria-hidden="true" />;
}
