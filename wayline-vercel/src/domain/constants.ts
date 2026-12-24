import type {
  AppSettings,
  JourneyPreferences,
  PreferenceProfile,
  StopStatusCategory,
  TransportMode,
} from './types';

export const LONDON_TIMEZONE = 'Europe/London';

export const MODE_LABELS: Record<TransportMode, string> = {
  tube: 'Underground',
  'public-bus': 'Bus',
  'elizabeth-line': 'Elizabeth line',
  overground: 'Overground',
  dlr: 'DLR',
  tram: 'Tram',
  train: 'National Rail',
  walking: 'Walk',
  cycle: 'Cycle',
};

export const FILTERABLE_TRANSIT_MODES: TransportMode[] = [
  'tube',
  'public-bus',
  'elizabeth-line',
  'overground',
  'dlr',
  'tram',
  'train',
];

export const RAIL_MODES: TransportMode[] = [
  'tube',
  'elizabeth-line',
  'overground',
  'dlr',
  'tram',
  'train',
];

export const PREFERENCE_PROFILES: Array<{
  id: PreferenceProfile;
  label: string;
  shortDescription: string;
}> = [
  { id: 'fastest', label: 'Fastest route', shortDescription: 'Quickest reliable arrival' },
  { id: 'bus-only', label: 'Bus only', shortDescription: 'London buses & walking only' },
  { id: 'rail-only', label: 'Rail only', shortDescription: 'Tube, Elizabeth line, DLR & rail' },
  { id: 'fewest-changes', label: 'Fewest changes', shortDescription: 'Minimise interchanges' },
  { id: 'least-walking', label: 'Least walking', shortDescription: 'Shorter walking segments' },
  { id: 'step-free', label: 'Step-free', shortDescription: 'Step-free stations & buses' },
];

/**
 * Distinct accessible colours for London transit lines (used alongside text & mode icons, never alone).
 */
export const LINE_COLOURS: Record<string, string> = {
  bakerloo: '#B26300',
  central: '#DC241F',
  circle: '#FFD329',
  district: '#007D32',
  'hammersmith-city': '#F4A9BE',
  jubilee: '#A1A5A7',
  metropolitan: '#9B0058',
  northern: '#6B7C93',
  piccadilly: '#2B56C5',
  victoria: '#0098D8',
  'waterloo-city': '#93CEBA',
  elizabeth: '#6950A1',
  'elizabeth-line': '#6950A1',
  dlr: '#00AFAD',
  tram: '#5FB526',
  overground: '#FA7B05',
  liberty: '#61686B',
  lioness: '#FAA61A',
  mildmay: '#0077AD',
  suffragette: '#5BBD72',
  weaver: '#9B0058',
  windrush: '#ED1B00',
};

export const MODE_COLOURS: Record<TransportMode, string> = {
  tube: '#38BDF8',
  'public-bus': '#F43F5E',
  'elizabeth-line': '#A855F7',
  overground: '#FB923C',
  dlr: '#2DD4BF',
  tram: '#84CC16',
  train: '#60A5FA',
  walking: '#94A3B8',
  cycle: '#34D399',
};

export const STOP_STATUS_LABELS: Record<StopStatusCategory, string> = {
  no_reported_disruption: 'No reported disruption',
  reported_closure: 'Reported closure',
  restricted_service: 'Restricted service',
  reported_diversion: 'Reported diversion',
  status_unavailable: 'Status unavailable',
};

/**
 * Bounding box covering Greater London and direct TfL service extensions
 * (e.g. Reading/Shenfield Elizabeth line, Watford Junction, Dartford, Croydon).
 */
export const GREATER_LONDON_BOUNDS = {
  minLat: 51.24,
  maxLat: 51.74,
  minLon: -1.02,
  maxLon: 0.42,
  coreMinLat: 51.28,
  coreMaxLat: 51.69,
  coreMinLon: -0.52,
  coreMaxLon: 0.34,
};

export const DEFAULT_LONDON_CENTER = {
  lat: 51.509865,
  lon: -0.118092,
};

/**
 * Adaptive polling & rerouting thresholds (Sections 15 & 41)
 */
export const MONITORING_CONFIG = {
  arrivalsRefreshMs: 20_000,
  activeDisruptionRefreshMs: 45_000,
  networkStatusRefreshMs: 90_000,
  /** Cooldown between non-emergency automatic reroutes to prevent route thrashing */
  rerouteCooldownMs: 90_000,
  /** Minimum arrival improvement (ms) required to switch away from a delayed-but-open route */
  meaningfulImprovementMs: 240_000, // 4 minutes
  /** Deviation distance (metres) from current leg geometry before reassessing */
  offRouteDeviationMetres: 450,
};

export const DEFAULT_PREFERENCES: JourneyPreferences = {
  profile: 'fastest',
  allowedModes: [],
  stepFree: false,
  departureMode: 'now',
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  mapMode: '3d',
  reducedMotion: 'system',
  defaultProfile: 'fastest',
  defaultStepFree: false,
  voiceGuidance: false,
  locationEnabled: true,
  retainHistory: true,
};
