import { NextResponse } from 'next/server';
import type { GeocodeResult } from '@/types/maps';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get('q')?.trim() ?? '';

  if (query.length < 3 || query.length > 140) {
    return NextResponse.json({ error: 'Enter at least 3 characters.' }, { status: 400 });
  }

  const endpoint = new URL('https://nominatim.openstreetmap.org/search');
  endpoint.searchParams.set('q', query);
  endpoint.searchParams.set('format', 'jsonv2');
  endpoint.searchParams.set('limit', '5');

  try {
    const res = await fetch(endpoint.toString(), {
      headers: {
        'User-Agent': 'SmartMaps/3.0 (directions-route-weather)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
      next: { revalidate: 3600 },
    });

    if (!res.ok) return NextResponse.json({ results: [] satisfies GeocodeResult[] });

    const items = (await res.json()) as {
      place_id: number;
      name?: string;
      display_name: string;
      lat: string;
      lon: string;
      type?: string;
    }[];

    const results: GeocodeResult[] = items
      .map((item) => ({
        id: String(item.place_id),
        name: item.name?.trim() || item.display_name.split(',')[0].trim(),
        displayName: item.display_name,
        lat: Number.parseFloat(item.lat),
        lng: Number.parseFloat(item.lon),
        type: item.type ?? 'place',
      }))
      .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));

    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ results: [] satisfies GeocodeResult[] });
  }
}
