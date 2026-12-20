import type { PresetRoute } from '@/types/maps';

/**
 * Verified real-world example routes displayed on the minimal opening screen
 * so users can experience traffic-style weather along the route in one click.
 */
export const PRESET_ROUTES: PresetRoute[] = [
  {
    id: 'hyd-vja',
    label: 'Hyderabad → Vijayawada',
    origin: {
      name: 'Hyderabad',
      displayName: 'Hyderabad, Telangana',
      coordinates: { lat: 17.3616, lng: 78.4747 },
    },
    destination: {
      name: 'Vijayawada',
      displayName: 'Vijayawada, Andhra Pradesh',
      coordinates: { lat: 16.5062, lng: 80.648 },
    },
  },
  {
    id: 'vizag-araku',
    label: 'Vizag → Araku',
    origin: {
      name: 'Visakhapatnam',
      displayName: 'Visakhapatnam, Andhra Pradesh',
      coordinates: { lat: 17.7221, lng: 83.2897 },
    },
    destination: {
      name: 'Araku Valley',
      displayName: 'Araku Valley, Andhra Pradesh',
      coordinates: { lat: 18.3333, lng: 82.8667 },
    },
  },
  {
    id: 'bom-pnq',
    label: 'Mumbai → Pune',
    origin: {
      name: 'Mumbai',
      displayName: 'Mumbai, Maharashtra',
      coordinates: { lat: 19.0728, lng: 72.8826 },
    },
    destination: {
      name: 'Pune',
      displayName: 'Pune, Maharashtra',
      coordinates: { lat: 18.5204, lng: 73.8567 },
    },
  },
];

export type ParsedSearchIntent =
  | { kind: 'route'; origin: string; destination: string }
  | { kind: 'place'; query: string };

/**
 * Clean deterministic search parser:
 * - "from A to B" / "A to B" / "A -> B" => direct route
 * - anything else => single city/place lookup (opens Directions with destination filled + live weather)
 */
export function parseSearchQuery(raw: string): ParsedSearchIntent {
  const cleaned = raw.trim().replace(/\s+/g, ' ');

  const fromTo = cleaned.match(/^from\s+(.{2,60}?)\s+to\s+(.{2,60})$/i);
  if (fromTo) {
    return { kind: 'route', origin: fromTo[1].trim(), destination: fromTo[2].trim() };
  }

  const simpleTo = cleaned.match(/^(.{2,55}?)\s+(?:to|->|→)\s+(.{2,55})$/i);
  if (simpleTo) {
    return { kind: 'route', origin: simpleTo[1].trim(), destination: simpleTo[2].trim() };
  }

  return { kind: 'place', query: cleaned };
}
