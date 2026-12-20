import { NextResponse } from 'next/server';
import type { RadarFrame } from '@/types/maps';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
      next: { revalidate: 300 },
    });

    if (!res.ok) {
      return NextResponse.json({ error: 'Rain radar feed unavailable.' }, { status: 502 });
    }

    const data = (await res.json()) as {
      host?: string;
      radar?: { past?: { time: number; path: string }[] };
    };

    const latest = data.radar?.past?.[data.radar.past.length - 1];
    const host = data.host?.replace(/\/$/, '') || 'https://tilecache.rainviewer.com';
    if (!latest?.path) {
      return NextResponse.json({ error: 'No recent radar frame.' }, { status: 502 });
    }

    const frame: RadarFrame = {
      host,
      timestamp: latest.time,
      tileUrl: `${host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`,
      attribution: 'Radar &copy; <a href="https://www.rainviewer.com/">RainViewer</a>',
    };

    return NextResponse.json(frame);
  } catch {
    return NextResponse.json({ error: 'Could not reach radar feed.' }, { status: 502 });
  }
}
