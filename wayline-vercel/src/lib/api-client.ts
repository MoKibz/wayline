import type {
  DataFreshness,
  Disruption,
  Journey,
  JourneyPreferences,
  JourneyProgress,
  Location,
  NearbyStop,
  RerouteReason,
  RerouteResult,
  Stop,
  StopDepartureBoard,
  StopStatus,
  TransportArrival,
  TransportLine,
  TransportMode,
} from '@/domain/types';
import type { RewardLiveConfig } from '@/domain/reward-zone';
import type { PlanJourneysResult } from '@/server/journey-service';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = 'UNKNOWN') {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers || {}),
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(
      typeof navigator !== 'undefined' && !navigator.onLine
        ? 'You appear to be offline. Check your internet connection.'
        : 'Unable to connect to Wayline transport services. Please try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('json')) {
    throw new ApiClientError(
      'Transport service returned an unexpected response. Please retry shortly.',
      response.status,
      'MALFORMED_RESPONSE'
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiClientError(
      'Transport data could not be read. Please try again shortly.',
      response.status,
      'MALFORMED_RESPONSE'
    );
  }

  if (!response.ok) {
    const errObj = data as { error?: string; code?: string };
    throw new ApiClientError(
      errObj?.error || 'Transport request failed. Please try again.',
      response.status,
      errObj?.code || 'HTTP_ERROR'
    );
  }

  return data as T;
}

export const waylineApi = {
  searchPlaces(q: string, signal?: AbortSignal) {
    return requestJson<{ matches: Location[]; fetchedAt: string }>(
      `/api/places/search?q=${encodeURIComponent(q)}`,
      { signal }
    );
  },

  planJourney(
    payload: {
      origin: Location;
      destination: Location;
      preferences: JourneyPreferences;
    },
    signal?: AbortSignal
  ) {
    return requestJson<PlanJourneysResult>('/api/journeys/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  replanJourney(
    payload: {
      currentJourneyId: string;
      destination: Location;
      preferences: JourneyPreferences;
      currentLegIndex: number;
      phase: JourneyProgress['phase'];
      replanOrigin: Location;
      explicitReason?: RerouteReason;
      lastReroutedAt?: string | null;
    },
    signal?: AbortSignal
  ) {
    return requestJson<{
      reroute: RerouteResult | null;
      recommended: Journey | null;
      alternatives: Journey[];
      freshness: DataFreshness;
    }>('/api/journeys/replan', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  getStop(stopId: string, signal?: AbortSignal) {
    return requestJson<{ stop: Stop; disruptions: Disruption[]; checkedAt: string }>(
      `/api/stops/${encodeURIComponent(stopId)}`,
      { signal }
    );
  },

  getNearbyStops(lat: number, lon: number, radius = 420, signal?: AbortSignal) {
    return requestJson<{ stops: NearbyStop[]; fetchedAt: string }>(
      `/api/stops/nearby?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&radius=${radius}`,
      { signal }
    );
  },

  getStopBoard(stopId: string, signal?: AbortSignal) {
    return requestJson<StopDepartureBoard>(
      `/api/stops/${encodeURIComponent(stopId)}/board`,
      { signal }
    );
  },

  getStopArrivals(
    stopId: string,
    params?: { lineId?: string; direction?: 'inbound' | 'outbound' | '' },
    signal?: AbortSignal
  ) {
    const search = new URLSearchParams();
    if (params?.lineId) search.set('lineId', params.lineId);
    if (params?.direction) search.set('direction', params.direction);
    const qs = search.toString();
    return requestJson<{
      arrivals: TransportArrival[];
      checkedAt: string;
      isCached: boolean;
    }>(`/api/stops/${encodeURIComponent(stopId)}/arrivals${qs ? `?${qs}` : ''}`, { signal });
  },

  getStopDisruptions(stopId: string, signal?: AbortSignal) {
    return requestJson<{
      stopId: string;
      status: StopStatus;
      disruptions: Disruption[];
      checkedAt: string;
    }>(`/api/stops/${encodeURIComponent(stopId)}/disruptions`, { signal });
  },

  getNetworkDisruptions(mode?: TransportMode, signal?: AbortSignal) {
    const qs = mode ? `?mode=${encodeURIComponent(mode)}` : '';
    return requestJson<{
      lines: TransportLine[];
      disruptions: Disruption[];
      checkedAt: string;
      timezone: string;
    }>(`/api/disruptions${qs}`, { signal });
  },

  getServiceStatus(signal?: AbortSignal) {
    return requestJson<{
      ok: boolean;
      lines: TransportLine[];
      activeDisruptionsCount: number;
      checkedAt: string;
    }>('/api/status', { signal });
  },

  getRewardConfig(signal?: AbortSignal) {
    return requestJson<{
      ok: boolean;
      config: RewardLiveConfig;
    }>('/api/reward/config', {
      cache: 'no-store',
      signal,
    });
  },

  saveRewardConfig(payload: {
    pin: string;
    verifyOnly?: boolean;
    waitUntil?: string | null;
    customText?: string;
  }) {
    return requestJson<{
      ok: boolean;
      authorized?: boolean;
      config: RewardLiveConfig;
    }>('/api/reward/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
