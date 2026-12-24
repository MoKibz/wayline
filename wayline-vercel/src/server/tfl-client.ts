import { CACHE_TTL, serverCache, type CachedResult } from './cache';

export type TflErrorCode =
  | 'INVALID_API_KEY'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'BAD_REQUEST'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'MALFORMED_RESPONSE';

export class TflApiError extends Error {
  readonly code: TflErrorCode;
  readonly httpStatus: number;

  constructor(code: TflErrorCode, message: string, httpStatus = 502) {
    super(message);
    this.name = 'TflApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface TflClientEnv {
  TFL_API_KEY?: string;
  TFL_APP_KEY?: string;
  TFL_API_BASE_URL?: string;
  [key: string]: string | undefined;
}

function getBaseUrl(env: TflClientEnv): string {
  const raw = env.TFL_API_BASE_URL?.trim();
  return raw && /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : 'https://api.tfl.gov.uk';
}

function getApiKey(env: TflClientEnv): string | undefined {
  const key = (env.TFL_API_KEY || env.TFL_APP_KEY || '').trim();
  return key.length > 0 ? key : undefined;
}

/**
 * Performs a validated JSON fetch against the TfL Unified API with:
 * - Server-side secret injection (never logged or returned)
 * - Tiered caching + concurrent request coalescing
 * - Status & Content-Type checks prior to JSON parsing
 * - Controlled single retry on transient 502/503/504 errors
 * - Support for HTTP 300 (TfL Journey Planner location disambiguation)
 */
export async function fetchTflJson<T>(
  pathWithQuery: string,
  ttlSeconds: number,
  options: {
    env?: TflClientEnv;
    allow300Disambiguation?: boolean;
    allow404Empty?: T;
    timeoutMs?: number;
  } = {}
): Promise<CachedResult<T>> {
  const env = options.env ?? process.env;
  const baseUrl = getBaseUrl(env);
  const apiKey = getApiKey(env);
  const timeoutMs = options.timeoutMs ?? 9000;
  const cacheKey = `tfl:${pathWithQuery}`;

  return serverCache.getOrLoad<T>(cacheKey, ttlSeconds, async () => {
    const url = new URL(pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`, baseUrl);
    if (apiKey) {
      url.searchParams.set('app_key', apiKey);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response;
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const fetchInit: RequestInit & { next?: { revalidate: number } } = {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'WaylineLondonTransit/2.0',
          },
          signal: controller.signal,
        };
        if (ttlSeconds > 0 && process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test') {
          fetchInit.next = { revalidate: ttlSeconds };
        }
        response = await fetch(url.toString(), fetchInit);
      } catch (err) {
        lastError = err;
        const isAbort =
          controller.signal.aborted ||
          (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError'));
        if (attempt === 0 && !isAbort) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        throw new TflApiError(
          isAbort ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
          isAbort
            ? 'Transport for London took too long to respond. Please try again.'
            : 'Unable to reach Transport for London right now. Check your connection and retry.',
          504
        );
      } finally {
        clearTimeout(timeoutHandle);
      }

      if (response.status === 401 || response.status === 403) {
        throw new TflApiError(
          'INVALID_API_KEY',
          'TfL API authentication failed. Please check the server TFL_API_KEY configuration.',
          502
        );
      }

      if (response.status === 429) {
        throw new TflApiError(
          'RATE_LIMITED',
          'TfL is receiving a high volume of requests. Please wait a moment and try again.',
          429
        );
      }

      if (response.status === 404 && options.allow404Empty !== undefined) {
        return options.allow404Empty;
      }

      if (response.status === 404) {
        throw new TflApiError('NOT_FOUND', 'The requested stop or journey could not be found.', 404);
      }

      if (response.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }

      const isDisambiguation = response.status === 300 && Boolean(options.allow300Disambiguation);
      if (!response.ok && !isDisambiguation) {
        throw new TflApiError(
          response.status === 400 ? 'BAD_REQUEST' : 'UPSTREAM_UNAVAILABLE',
          response.status === 400
            ? 'TfL could not process those journey details. Try choosing a specific London stop or postcode.'
            : 'TfL transport data is temporarily unavailable. Please try again shortly.',
          response.status === 400 ? 400 : 502
        );
      }

      const contentType = response.headers.get('content-type') || '';
      const rawBody = await response.text();
      if (!rawBody.trim() || (!contentType.includes('json') && !rawBody.trim().startsWith('{') && !rawBody.trim().startsWith('['))) {
        throw new TflApiError(
          'MALFORMED_RESPONSE',
          'TfL returned an unexpected response format. Please try again shortly.',
          502
        );
      }

      try {
        return JSON.parse(rawBody) as T;
      } catch {
        throw new TflApiError(
          'MALFORMED_RESPONSE',
          'TfL returned invalid transport data. Please try again shortly.',
          502
        );
      }
    }

    throw lastError instanceof TflApiError
      ? lastError
      : new TflApiError(
          'UPSTREAM_UNAVAILABLE',
          'TfL transport data is temporarily unavailable.',
          502
        );
  });
}

export interface PostcodeMatch {
  postcode: string;
  admin_district?: string;
  parish?: string;
  region?: string;
  latitude: number;
  longitude: number;
}

/**
 * Queries UK Postcodes Open Data (postcodes.io) for fast London postcode autocomplete.
 * Non-critical helper: returns [] cleanly if offline or no match.
 */
export async function searchLondonPostcodes(query: string): Promise<PostcodeMatch[]> {
  const cleaned = query.trim().toUpperCase();
  if (!/^[A-Z]{1,2}\d[A-Z\d]?\s*\d?[A-Z]{0,2}$/i.test(cleaned)) {
    return [];
  }

  try {
    const res = await serverCache.getOrLoad<PostcodeMatch[]>(
      `postcodes:${cleaned}`,
      CACHE_TTL.PLACE_SEARCH_SECONDS,
      async () => {
        const response = await fetch(
          `https://api.postcodes.io/postcodes?q=${encodeURIComponent(cleaned)}&limit=6`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(3500),
          }
        );
        if (!response.ok) return [];
        const body = (await response.json()) as { result?: PostcodeMatch[] | null };
        return Array.isArray(body.result) ? body.result : [];
      }
    );
    return res.data.filter(
      (item) =>
        item.region === 'London' ||
        (item.latitude >= 51.26 &&
          item.latitude <= 51.72 &&
          item.longitude >= -0.56 &&
          item.longitude <= 0.36)
    );
  } catch {
    return [];
  }
}

export interface PhotonPoiMatch {
  name: string;
  osmKey?: string;
  osmValue?: string;
  street?: string;
  housenumber?: string;
  district?: string;
  city?: string;
  postcode?: string;
  lat: number;
  lon: number;
}

/**
 * Queries Photon (OpenStreetMap London-bounded POI & venue geocoder) in parallel with TfL
 * so everyday London destinations ("Tate Modern", "UCL Student Centre", "Dishoom", etc.)
 * resolve cleanly to WGS84 coordinates with borough & venue type disambiguation.
 */
export async function searchLondonPoisPhoton(query: string): Promise<PhotonPoiMatch[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  try {
    const res = await serverCache.getOrLoad<PhotonPoiMatch[]>(
      `photon:${trimmed.toLowerCase()}`,
      CACHE_TTL.PLACE_SEARCH_SECONDS,
      async () => {
        const url = new URL('https://photon.komoot.io/api/');
        url.searchParams.set('q', trimmed);
        url.searchParams.set('lat', '51.5074');
        url.searchParams.set('lon', '-0.1278');
        url.searchParams.set('bbox', '-0.55,51.28,0.34,51.70');
        url.searchParams.set('limit', '6');
        url.searchParams.set('lang', 'en');

        const response = await fetch(url.toString(), {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'WaylineLondonTransit/1.0 (+https://wayline-wayline-vercel.vercel.app)',
          },
          signal: AbortSignal.timeout(2600),
        });
        if (!response.ok) return [];
        const body = (await response.json()) as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: {
              name?: string;
              osm_key?: string;
              osm_value?: string;
              street?: string;
              housenumber?: string;
              district?: string;
              locality?: string;
              city?: string;
              postcode?: string;
              countrycode?: string;
            };
          }>;
        };
        const out: PhotonPoiMatch[] = [];
        for (const f of body.features || []) {
          const coords = f.geometry?.coordinates;
          const props = f.properties;
          if (!coords || coords.length < 2 || !props) continue;
          const lon = Number(coords[0]);
          const lat = Number(coords[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
          if (lat < 51.26 || lat > 51.72 || lon < -0.56 || lon > 0.36) continue;
          const baseName =
            props.name?.trim() ||
            [props.housenumber, props.street].filter(Boolean).join(' ').trim();
          if (!baseName) continue;
          out.push({
            name: baseName,
            osmKey: props.osm_key,
            osmValue: props.osm_value,
            street: props.street,
            housenumber: props.housenumber,
            district: props.district || props.locality,
            city: props.city,
            postcode: props.postcode,
            lat,
            lon,
          });
        }
        return out;
      }
    );
    return res.data;
  } catch {
    return [];
  }
}

export interface NominatimAddressMatch {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  category?: string;
  address?: {
    suburb?: string;
    neighbourhood?: string;
    city_district?: string;
    borough?: string;
    road?: string;
    postcode?: string;
  };
}

/**
 * Greater London venue & street-address resolver (Nominatim, bounded to Greater London)
 * for multi-token venue+area queries ("Dishoom Shoreditch") and numbered addresses ("221B Baker Street").
 */
export async function searchLondonStreetAddressFallback(
  query: string
): Promise<NominatimAddressMatch[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  try {
    const res = await serverCache.getOrLoad<NominatimAddressMatch[]>(
      `addr:${trimmed.toLowerCase()}`,
      CACHE_TTL.PLACE_SEARCH_SECONDS,
      async () => {
        const url = new URL('https://nominatim.openstreetmap.org/search');
        url.searchParams.set('format', 'jsonv2');
        url.searchParams.set('q', /london/i.test(trimmed) ? trimmed : `${trimmed}, London`);
        url.searchParams.set('countrycodes', 'gb');
        url.searchParams.set('viewbox', '-0.52,51.70,0.34,51.28');
        url.searchParams.set('bounded', '1');
        url.searchParams.set('addressdetails', '1');
        url.searchParams.set('limit', '5');

        const response = await fetch(url.toString(), {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'WaylineLondonTransit/1.0 (+https://wayline-wayline-vercel.vercel.app)',
          },
          signal: AbortSignal.timeout(3400),
        });
        if (!response.ok) return [];
        const json = await response.json();
        return Array.isArray(json) ? (json as NominatimAddressMatch[]) : [];
      }
    );
    return res.data;
  } catch {
    return [];
  }
}
