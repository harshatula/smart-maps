import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

/**
 * Lazy reverse-geocode lookup called ONLY when a user clicks a checkpoint
 * so we never spam Nominatim's 1 req/sec policy with parallel calls.
 */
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
    return NextResponse.json({ error: 'Valid lat and lng are required.' }, { status: 400 });
  }

  const endpoint = new URL('https://nominatim.openstreetmap.org/reverse');
  endpoint.searchParams.set('lat', lat.toFixed(5));
  endpoint.searchParams.set('lon', lng.toFixed(5));
  endpoint.searchParams.set('format', 'jsonv2');
  endpoint.searchParams.set('zoom', '12');

  try {
    const res = await fetch(endpoint.toString(), {
      headers: {
        'User-Agent': 'SmartMaps/3.1 (lazy-checkpoint-lookup)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
      next: { revalidate: 86400 },
    });

    if (!res.ok) return NextResponse.json({ label: null });

    const data = (await res.json()) as {
      name?: string;
      address?: {
        suburb?: string;
        town?: string;
        city?: string;
        village?: string;
        county?: string;
        state_district?: string;
      };
    };

    const a = data.address;
    const label =
      a?.town || a?.city || a?.village || a?.suburb || a?.county || a?.state_district || data.name || null;

    return NextResponse.json({ label: label?.trim() || null });
  } catch {
    return NextResponse.json({ label: null });
  }
}
