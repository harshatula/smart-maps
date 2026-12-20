export type TravelProfile = 'driving' | 'bike' | 'foot';

export type MapStyle = 'satellite' | 'dark' | 'light';

export type WeatherSeverity = 'clear' | 'cloudy' | 'rain' | 'severe';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface PlaceEndpoint {
  name: string;
  displayName?: string;
  coordinates: Coordinates;
  isUserLocation?: boolean;
}

export interface GeocodeResult {
  id: string;
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  type: string;
}

export interface TurnStep {
  instruction: string;
  roadName?: string;
  distanceKm: number;
  durationMinutes: number;
  maneuverType: string;
  modifier?: string;
  location: Coordinates;
}

export interface RoadRouteResponse {
  polyline: [number, number][]; // [lat, lng]
  steps: TurnStep[];
  totalDistanceKm: number;
  totalDurationMinutes: number;
  source: 'osrm' | 'estimate';
  profile: TravelProfile;
}

export interface WeatherCurrent {
  temperatureC: number;
  feelsLikeC: number;
  humidityPercent: number;
  precipitationMm: number;
  windSpeedKmh: number;
  weatherCode: number;
  isDay: boolean;
  time: string;
}

export interface WeatherHourlyPoint {
  time: string;
  temperatureC: number;
  precipitationProbability: number;
  weatherCode: number;
}

export interface WeatherDailyPoint {
  date: string;
  weatherCode: number;
  tempMaxC: number;
  tempMinC: number;
  precipitationProbabilityMax: number;
  sunrise: string;
  sunset: string;
}

export interface WeatherReport {
  coordinates: Coordinates;
  timezone: string;
  fetchedAt: string;
  current: WeatherCurrent;
  hourly: WeatherHourlyPoint[];
  daily: WeatherDailyPoint[];
}

export interface RouteCheckpointInput {
  index: number;
  coordinates: Coordinates;
  polylineIndex: number;
  distanceKm: number;
  etaOffsetMinutes: number;
  roadHint?: string;
}

export interface RouteCheckpointWeather extends RouteCheckpointInput {
  arrivalTimeIso: string;
  temperatureC: number;
  feelsLikeC: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  uvIndex: number;
  precipitationMm: number;
  precipitationProbability: number;
  weatherCode: number;
  severity: WeatherSeverity;
}

export interface DepartureWindowSummary {
  offsetHours: number;
  worstSeverity: WeatherSeverity;
  maxRainProb: number;
  maxGustKmh: number;
  avgTempC: number;
  score: number; // lower = better travel weather
}

export interface RouteWeatherSegment {
  id: string;
  fromIndex: number;
  toIndex: number;
  startKm: number;
  endKm: number;
  positions: [number, number][];
  severity: WeatherSeverity;
  temperatureC: number;
  weatherCode: number;
  precipitationProbability: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  arrivalTimeIso: string;
  roadHint?: string;
}

export interface RouteWeatherResponse {
  checkpoints: RouteCheckpointWeather[];
  departureWindows: DepartureWindowSummary[];
  bestWindowOffsetHours: number;
  fetchedAt: string;
}

export interface RadarFrame {
  tileUrl: string;
  timestamp: number;
  host: string;
  attribution: string;
}

export interface PresetRoute {
  id: string;
  label: string;
  origin: PlaceEndpoint;
  destination: PlaceEndpoint;
}
