// ============================================================================
// Wayline — Core Domain Data Models (Section 40)
// ============================================================================

export type TransportMode =
  | 'tube'
  | 'public-bus'
  | 'elizabeth-line'
  | 'overground'
  | 'dlr'
  | 'tram'
  | 'train'
  | 'walking'
  | 'cycle';

export type TransitMode = Exclude<TransportMode, 'walking' | 'cycle'>;

export type PreferenceProfile =
  | 'fastest'
  | 'bus-only'
  | 'rail-only'
  | 'fewest-changes'
  | 'least-walking'
  | 'step-free';

export interface Coordinates {
  lat: number;
  lon: number;
}

export type LocationType =
  | 'station'
  | 'hub'
  | 'bus_stop'
  | 'postcode'
  | 'address'
  | 'poi'
  | 'gps'
  | 'saved';

export interface Location {
  /** TfL StopPoint ID, ICS ID, HUB ID, postcode, or "lat,lon" coordinate string */
  id: string;
  name: string;
  /** Disambiguating borough, zone, street, or area descriptor */
  area?: string;
  type: LocationType;
  coordinates?: Coordinates;
  modes?: TransportMode[];
  zone?: string;
  stopLetter?: string;
  icsId?: string;
}

export type StopStatusCategory =
  | 'no_reported_disruption'
  | 'reported_closure'
  | 'restricted_service'
  | 'reported_diversion'
  | 'status_unavailable';

export interface VerifiedReplacementStop {
  stopId: string;
  name: string;
  stopLetter?: string;
  towards?: string;
  coordinates?: Coordinates;
  walkingDistanceMetres?: number;
  walkingMinutes?: number;
  lineId: string;
  lineName: string;
  direction?: 'inbound' | 'outbound';
  instruction: string;
}

export interface StopStatus {
  stopId: string;
  category: StopStatusCategory;
  label: string;
  summary?: string;
  /** True only if TfL disruption feed responded for this stop */
  feedConfirmed: boolean;
  checkedAt: string | null;
  replacementStop?: VerifiedReplacementStop;
}

export interface Stop {
  id: string;
  naptanId?: string;
  stationNaptan?: string;
  icsId?: string;
  name: string;
  commonName?: string;
  stopLetter?: string;
  indicator?: string;
  platformName?: string;
  towards?: string;
  coordinates?: Coordinates;
  modes: TransportMode[];
  lines: string[];
  zone?: string;
  status?: StopStatus;
}

export interface Station extends Stop {
  isHub?: boolean;
  stepFreeInfo?: string;
  childStops?: Stop[];
}

export interface NearbyStop {
  id: string;
  name: string;
  stopLetter?: string;
  towards?: string;
  distanceMetres: number;
  coordinates: Coordinates;
  modes: TransportMode[];
  lines: string[];
}

export interface StopDepartureBoard {
  stop: Stop;
  arrivals: TransportArrival[];
  disruptions: Disruption[];
  checkedAt: string;
  isCached: boolean;
}

export interface TransportLine {
  id: string;
  name: string;
  mode: TransportMode;
  colour: string;
  statusSeverity: number;
  statusDescription: string;
  reason?: string;
  disruptions: Disruption[];
}

export interface TransportArrival {
  id: string;
  stopId: string;
  stationName: string;
  lineId: string;
  lineName: string;
  mode: TransportMode;
  destinationName: string;
  towards?: string;
  direction?: string;
  platformName?: string;
  vehicleId?: string;
  /** Seconds until arrival */
  timeToStationSeconds: number;
  expectedArrival: string;
  scheduledArrival?: string;
  timestamp: string;
}

export type StationDisruptionScope =
  | 'full_station_closure'
  | 'line_suspended'
  | 'line_not_serving_station'
  | 'trains_non_stopping'
  | 'step_free_unavailable'
  | 'entrance_or_interchange_restriction'
  | 'operational_with_delays'
  | 'bus_stop_closure'
  | 'bus_diversion'
  | 'planned_engineering_works'
  | 'industrial_action'
  | 'general_info';

export type DisruptionSeverity = 'blocking' | 'major' | 'warning' | 'info';

export interface Disruption {
  id: string;
  source: 'journey' | 'line_status' | 'stop_disruption' | 'network';
  scope: StationDisruptionScope;
  severity: DisruptionSeverity;
  /** Whether this disruption prevents safely/practically completing the affected leg */
  blocksLeg: boolean;
  title: string;
  plainExplanation: string;
  actionableAdvice: string;
  rawDescription: string;
  mode?: TransportMode;
  lineId?: string;
  lineName?: string;
  stopId?: string;
  stopName?: string;
  affectedStopIds?: string[];
  fromDate?: string;
  toDate?: string;
  isStrike?: boolean;
  isPlannedWork?: boolean;
  affectsActiveJourney?: boolean;
}

export interface RouteGeometry {
  type: 'LineString';
  /** GeoJSON [lon, lat] coordinate pairs */
  coordinates: [number, number][];
}

export interface JourneyPreferences {
  profile: PreferenceProfile;
  /** Empty array means all default modes allowed for the selected profile */
  allowedModes: TransportMode[];
  stepFree: boolean;
  departureMode: 'now' | 'depart-at' | 'arrive-by';
  /** ISO YYYY-MM-DD in Europe/London */
  date?: string;
  /** HH:mm in Europe/London */
  time?: string;
}

export interface DataFreshness {
  fetchedAt: string;
  lineStatusCheckedAt: string | null;
  stopStatusCheckedAt: string | null;
  arrivalsCheckedAt?: string | null;
  isCached: boolean;
  isOfflineFallback: boolean;
  hasIncompleteDisruptionData: boolean;
}

export interface ObstacleInfo {
  type: string;
  incline?: string;
  stopId?: string;
  position?: string;
}

export type WalkTurnDirection =
  | 'STRAIGHT'
  | 'LEFT'
  | 'RIGHT'
  | 'SLIGHT_LEFT'
  | 'SLIGHT_RIGHT'
  | 'SHARP_LEFT'
  | 'SHARP_RIGHT'
  | 'UTURN'
  | 'UNKNOWN';

export interface WalkTurnStep {
  heading: string;
  streetName: string;
  description: string;
  turnDirection: WalkTurnDirection;
  distanceMetres: number;
  cumulativeDistanceMetres?: number;
  skyDirection?: number;
  coordinates?: Coordinates;
}

export interface JourneyFare {
  totalCostPence: number;
  formattedCost: string;
  chargeLevel?: string;
  peakPence?: number;
  offPeakPence?: number;
  lowZone?: number;
  highZone?: number;
  isHopperFare?: boolean;
}

export interface JourneyLeg {
  id: string;
  mode: TransportMode;
  startLocation: Location;
  endLocation: Location;
  boardingStop?: Stop;
  alightingStop?: Stop;
  boardingStopId?: string;
  alightingStopId?: string;
  intermediateStops: Stop[];
  serviceId?: string;
  serviceName: string;
  lineColour?: string;
  direction?: 'inbound' | 'outbound' | '';
  towards?: string;
  instructionSummary: string;
  detailedSteps: string[];
  walkSteps?: WalkTurnStep[];
  departureTime: string;
  arrivalTime: string;
  scheduledDepartureTime?: string;
  scheduledArrivalTime?: string;
  estimatedDurationMinutes: number;
  distanceMetres?: number;
  geometry: RouteGeometry;
  disruptions: Disruption[];
  boardingStopStatus?: StopStatus;
  alightingStopStatus?: StopStatus;
  obstacles: ObstacleInfo[];
  isBlocked: boolean;
}

export interface AlternativeComparison {
  durationDeltaMinutes: number;
  changesDelta: number;
  walkingDeltaMinutes: number;
  summaryText: string;
}

export interface Journey {
  id: string;
  origin: Location;
  destination: Location;
  departureTime: string;
  estimatedArrivalTime: string;
  estimatedDurationMinutes: number;
  walkingDurationMinutes: number;
  walkingDistanceMetres: number;
  changesCount: number;
  legs: JourneyLeg[];
  geometry: RouteGeometry;
  disruptions: Disruption[];
  recommendationReasons: string[];
  primaryReason: string;
  score: number;
  isBlocked: boolean;
  hasUncertainStops: boolean;
  stepFreeCompliant: boolean;
  accessibilityNotes: string[];
  fare?: JourneyFare;
  freshness: DataFreshness;
  comparisonWithRecommended?: AlternativeComparison;
}

export type JourneyStagePhase =
  | 'walk_to_stop'
  | 'wait_to_board'
  | 'in_transit'
  | 'walking_leg'
  | 'completed';

export type ManualConfirmationAction =
  | 'arrived_at_stop'
  | 'boarded_service'
  | 'alighted_service'
  | 'completed_walk'
  | 'arrived_destination';

export interface JourneyProgress {
  currentLegIndex: number;
  phase: JourneyStagePhase;
  completedLegIndices: number[];
  lastConfirmedStop?: Location;
  lastKnownGps?: Coordinates & { accuracy: number; timestamp: number; speedMps?: number; headingDeg?: number };
  snappedPoint?: Coordinates;
  travelledLegCoords?: [number, number][];
  remainingLegCoords?: [number, number][];
  liveRemainingMetres?: number;
  liveRemainingStops?: number;
  activeWalkStepIndex?: number;
  legProgressFraction?: number;
  offRouteStrikes?: number;
  gpsLowAccuracy?: boolean;
  legBoardedAt?: number;
  confirmedStopIndex?: number;
  confirmedStopAt?: number;
  positionSource?: 'gps' | 'estimated_underground';
  startedAt: string;
  completedAt?: string;
  confirmations: Array<{
    legIndex: number;
    action: ManualConfirmationAction;
    timestamp: string;
  }>;
}

export type RerouteReason =
  | 'stop_closed'
  | 'station_inaccessible'
  | 'service_suspended'
  | 'major_delay'
  | 'missed_stop'
  | 'deviation_detected'
  | 'manual_request';

export interface RerouteResult {
  triggered: boolean;
  reason: RerouteReason;
  headline: string;
  explanation: string;
  nextAction: string;
  previousJourney: Journey;
  replacementJourney: Journey | null;
  durationDeltaMinutes: number | null;
  occurredAt: string;
  /** True when no valid alternative matching preferences could be found */
  recoveryFailed: boolean;
  suggestedWiderModes?: TransportMode[];
}

export interface JourneySession {
  id: string;
  journey: Journey;
  alternatives: Journey[];
  preferences: JourneyPreferences;
  progress: JourneyProgress;
  isActive: boolean;
  useLiveLocation: boolean;
  lastCheckedAt: string | null;
  lastReroutedAt: string | null;
  activeRerouteAlert: RerouteResult | null;
}

export type SavedPlaceCategory = 'home' | 'university' | 'work' | 'custom';

export interface SavedPlace {
  id: string;
  label: string;
  category: SavedPlaceCategory;
  location: Location;
  preferredProfile?: PreferenceProfile;
  createdAt: string;
}

export interface JourneyHistoryEntry {
  id: string;
  origin: Location;
  destination: Location;
  date: string;
  modes: TransportMode[];
  preferenceProfile: PreferenceProfile;
  estimatedDurationMinutes: number;
  actualDurationMinutes?: number;
  status: 'planned' | 'started' | 'completed' | 'abandoned';
}

export interface AppSettings {
  theme: 'system' | 'dark' | 'light';
  mapMode: '3d' | '2d';
  reducedMotion: 'system' | 'on' | 'off';
  defaultProfile: PreferenceProfile;
  defaultStepFree: boolean;
  voiceGuidance: boolean;
  locationEnabled: boolean;
  retainHistory: boolean;
}
