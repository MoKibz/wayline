import {
  LINE_COLOURS,
  LONDON_TIMEZONE,
  MODE_LABELS,
} from '@/domain/constants';
import {
  classifyDisruption,
  cleanTflText,
  evaluateStopStatus,
  findVerifiedReplacementBusStop,
  formatStopDisplayName,
  normalizeDirection,
  normalizeStopId,
  type RawTflStopDisruption,
  type SequenceStopCandidate,
} from '@/domain/disruptions';
import {
  classifyLondonCoverage,
  haversineMetres,
  isValidCoordinates,
  normalizeLineString,
} from '@/domain/geo';
import { evaluateRerouteDecision } from '@/domain/rerouting';
import {
  hasTrivialMicroHop,
  isJourneyModeEligible,
  isTransitLeg,
  rankAndExplainJourneys,
  resolveAllowedTransitModes,
} from '@/domain/scoring';
import type {
  Coordinates,
  DataFreshness,
  Disruption,
  Journey,
  JourneyFare,
  JourneyLeg,
  JourneyPreferences,
  JourneyProgress,
  Location,
  LocationType,
  NearbyStop,
  ObstacleInfo,
  RerouteReason,
  RerouteResult,
  Stop,
  StopDepartureBoard,
  StopStatus,
  TransportArrival,
  TransportLine,
  TransportMode,
  WalkTurnDirection,
  WalkTurnStep,
} from '@/domain/types';
import { CACHE_TTL } from './cache';
import {
  fetchTflJson,
  searchLondonPoisPhoton,
  searchLondonPostcodes,
  searchLondonStreetAddressFallback,
  TflApiError,
  type TflClientEnv,
} from './tfl-client';

const HUB_ID_REGEX = /^HUB[A-Z0-9]{2,12}$/i;
const COORD_ID_REGEX = /^-?\d+\.\d+,-?\d+\.\d+$/;
const POSTCODE_REGEX = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const PARTIAL_POSTCODE_REGEX = /^[A-Z]{1,2}\d[A-Z\d]?(\s*\d?[A-Z]{0,2})?$/i;

/**
 * Maps Wayline internal TransportMode to verified TfL /Journey/Meta/Modes parameter names.
 * Note: TfL expects 'bus' (NOT 'public-bus') and 'national-rail' (NOT 'train') — verified against live /Journey/Meta/Modes.
 */
export function toTflJourneyPlannerMode(mode: TransportMode): string {
  switch (mode) {
    case 'public-bus':
      return 'bus';
    case 'train':
      return 'national-rail';
    default:
      return mode;
  }
}

export function fromTflMode(rawMode?: string | null, lineId?: string | null): TransportMode {
  const line = (lineId || '').toLowerCase();
  if (line === 'elizabeth' || line === 'elizabeth-line' || line === 'tflrail') {
    return 'elizabeth-line';
  }
  switch ((rawMode || '').toLowerCase()) {
    case 'bus':
    case 'public-bus':
    case 'replacement-bus':
      return 'public-bus';
    case 'national-rail':
    case 'train':
      return 'train';
    case 'tube':
      return 'tube';
    case 'elizabeth-line':
      return 'elizabeth-line';
    case 'overground':
      return 'overground';
    case 'dlr':
      return 'dlr';
    case 'tram':
      return 'tram';
    case 'cycle':
    case 'bicycle':
    case 'cycle-hire':
      return 'cycle';
    default:
      return 'walking';
  }
}

interface RawTflMatchedStop {
  id?: string;
  naptanId?: string;
  stationNaptan?: string;
  icsId?: string;
  topMostParentId?: string;
  name?: string;
  commonName?: string;
  stopType?: string;
  stopLetter?: string;
  indicator?: string;
  platformName?: string;
  towards?: string;
  zone?: string;
  lat?: number;
  lon?: number;
  modes?: string[];
  lines?: Array<{ id?: string; name?: string }>;
  additionalProperties?: Array<{ key?: string; value?: string }>;
  children?: RawTflMatchedStop[];
}

function mapRawStopToDomain(raw?: RawTflMatchedStop | null): Stop | undefined {
  if (!raw) return undefined;
  const id = raw.naptanId || raw.id || '';
  const name = raw.commonName || raw.name || 'Stop';
  if (!id && !name) return undefined;

  const towardsProp =
    raw.towards ||
    raw.additionalProperties?.find((p) => p.key?.toLowerCase() === 'towards')?.value;

  const coords: Coordinates | undefined =
    typeof raw.lat === 'number' &&
    typeof raw.lon === 'number' &&
    isValidCoordinates({ lat: raw.lat, lon: raw.lon })
      ? { lat: raw.lat, lon: raw.lon }
      : undefined;

  const modes = (raw.modes || [])
    .map((m) => fromTflMode(m))
    .filter((m, idx, arr) => arr.indexOf(m) === idx);

  const lines = (raw.lines || [])
    .map((l) => l.id || l.name || '')
    .filter(Boolean);

  return {
    id: id || name,
    naptanId: raw.naptanId,
    stationNaptan: raw.stationNaptan || raw.topMostParentId,
    icsId: raw.icsId,
    name,
    commonName: raw.commonName,
    stopLetter: raw.stopLetter,
    indicator: raw.indicator,
    platformName: raw.platformName,
    towards: towardsProp,
    coordinates: coords,
    modes,
    lines,
    zone: raw.zone,
  };
}

function buildLocationAreaSubtitle(params: {
  zone?: string;
  modes?: TransportMode[];
  stopLetter?: string;
  towards?: string;
  type: LocationType;
  fallbackArea?: string;
}): string {
  const parts: string[] = [];
  if (params.zone) {
    parts.push(`Zone ${params.zone}`);
  }
  if (params.stopLetter) {
    parts.push(`Stop ${params.stopLetter}`);
  }
  if (params.towards) {
    parts.push(`towards ${params.towards}`);
  }
  if (params.fallbackArea) {
    parts.push(params.fallbackArea);
  }
  if (params.modes && params.modes.length > 0) {
    const labels = params.modes
      .filter((m) => m !== 'walking' && m !== 'cycle')
      .slice(0, 4)
      .map((m) => MODE_LABELS[m]);
    if (labels.length > 0) {
      parts.push(labels.join(', '));
    }
  }
  if (parts.length === 0) {
    const typeLabel: Record<LocationType, string> = {
      hub: 'Interchange hub',
      station: 'Station',
      bus_stop: 'Bus stop',
      postcode: 'London postcode',
      address: 'Street address',
      poi: 'Landmark / Point of interest',
      gps: 'Live GPS position',
      saved: 'Saved place',
    };
    return typeLabel[params.type];
  }
  return parts.join(' · ');
}

const LONDON_NATIONAL_RAIL_IDS = new Set([
  'avanti-west-coast',
  'c2c',
  'chiltern-railways',
  'east-midlands-railway',
  'gatwick-express',
  'grand-central',
  'great-northern',
  'great-western-railway',
  'greater-anglia',
  'heathrow-express',
  'hull-trains',
  'london-north-eastern-railway',
  'london-northwestern-railway',
  'lumo',
  'south-western-railway',
  'southeastern',
  'southern',
  'stansted-express',
  'thameslink',
]);

const SEARCH_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'near',
  'in',
  'at',
  'of',
  'london',
  'station',
  'stop',
  'road',
  'street',
  'lane',
  'square',
]);

function extractQueryTokens(queryLower: string): string[] {
  return queryLower
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !SEARCH_STOP_WORDS.has(t));
}

function computeTokenRelevanceAdjustment(
  name: string,
  area: string | undefined,
  tokens: string[]
): { bonus: number; matchesPrimaryToken: boolean } {
  if (tokens.length === 0) return { bonus: 0, matchesPrimaryToken: true };
  const hayName = name.toLowerCase();
  const hayFull = `${hayName} ${(area || '').toLowerCase()}`;
  const matchesPrimaryToken = hayName.includes(tokens[0]);
  const matchedInFull = tokens.filter((t) => hayFull.includes(t)).length;
  const matchedInName = tokens.filter((t) => hayName.includes(t)).length;

  let bonus = 0;
  if (matchedInFull === tokens.length) bonus += 26;
  if (matchedInName === tokens.length) bonus += 16;
  if (matchesPrimaryToken) bonus += 14;
  else if (tokens.length >= 2) bonus -= 26;

  return { bonus, matchesPrimaryToken };
}

function formatOsmCategoryLabel(osmValue?: string, osmKey?: string): string {
  const raw = (osmValue || osmKey || '').replace(/_/g, ' ').trim();
  if (!raw || raw === 'yes' || raw === 'building' || raw === 'node') return 'London';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Searches stations, interchange hubs, bus stops, London postcodes, venues/POIs (Photon + Nominatim),
 * and street addresses with area/mode disambiguation and Greater London prioritisation (Section 8 + P1).
 */
export async function searchPlaces(
  query: string,
  env: TflClientEnv = process.env
): Promise<{ matches: Location[]; fetchedAt: string }> {
  const trimmed = query.trim().replace(/[‘’]/g, "'");
  if (trimmed.length < 2) {
    return { matches: [], fetchedAt: new Date().toISOString() };
  }

  const looksLikePostcode =
    POSTCODE_REGEX.test(trimmed) || (PARTIAL_POSTCODE_REGEX.test(trimmed) && /\d/.test(trimmed));
  const queryLower = trimmed.toLowerCase();

  const [tflStopRes, postcodeMatches, photonMatches] = await Promise.all([
    fetchTflJson<{ matches?: RawTflMatchedStop[] }>(
      `/StopPoint/Search/${encodeURIComponent(trimmed)}?maxResults=14&includeHubs=true`,
      CACHE_TTL.PLACE_SEARCH_SECONDS,
      { env, allow404Empty: { matches: [] } }
    ).catch(() => ({ data: { matches: [] }, fetchedAt: new Date().toISOString(), isCached: false })),
    looksLikePostcode ? searchLondonPostcodes(trimmed) : Promise.resolve([]),
    !looksLikePostcode && trimmed.length >= 3
      ? searchLondonPoisPhoton(trimmed)
      : Promise.resolve([]),
  ]);

  const results: Array<{ location: Location; rankScore: number }> = [];
  const seenIds = new Set<string>();
  const seenGenericBusKeys = new Set<string>();
  const queryTokens = extractQueryTokens(queryLower);

  const isDuplicateNearbyName = (name: string, coords?: Coordinates): boolean => {
    const norm = name
      .toLowerCase()
      .replace(/\s+(underground|rail|dlr|overground)\s+station$/i, '')
      .trim();
    return results.some((r) => {
      const existingNorm = r.location.name
        .toLowerCase()
        .replace(/\s+(underground|rail|dlr|overground)\s+station$/i, '')
        .trim();
      if (existingNorm !== norm) return false;
      if (coords && r.location.coordinates) {
        return haversineMetres(coords, r.location.coordinates) <= 120;
      }
      return true;
    });
  };

  // 1. Exact/Prefix Postcode results
  for (const pc of postcodeMatches) {
    const id = `${pc.latitude.toFixed(6)},${pc.longitude.toFixed(6)}`;
    if (seenIds.has(pc.postcode)) continue;
    seenIds.add(pc.postcode);
    results.push({
      location: {
        id,
        name: pc.postcode,
        area: `${pc.admin_district || 'Greater London'} · London postcode`,
        type: 'postcode',
        coordinates: { lat: pc.latitude, lon: pc.longitude },
      },
      rankScore: 118,
    });
  }

  // 2. TfL StopPoint / Station / Hub / Bus stop results
  const rawMatches = tflStopRes.data.matches || [];
  for (const item of rawMatches) {
    if (!item.id || !item.name) continue;
    if (seenIds.has(item.id)) continue;

    const coords =
      typeof item.lat === 'number' && typeof item.lon === 'number'
        ? { lat: item.lat, lon: item.lon }
        : undefined;
    const coverage = coords ? classifyLondonCoverage(coords) : 'core';

    // Filter out non-London stations (e.g. Stratford-upon-Avon) when searching London stops
    if (coverage === 'outside') continue;

    seenIds.add(item.id);
    const modes = (item.modes || [])
      .map((m) => fromTflMode(m))
      .filter((m, idx, arr) => arr.indexOf(m) === idx);

    const isHub = HUB_ID_REGEX.test(item.id);
    const isBusOnly = modes.length === 1 && modes[0] === 'public-bus';
    const type: LocationType = isHub ? 'hub' : isBusOnly ? 'bus_stop' : 'station';
    const resolvedStopLetter =
      item.stopLetter ||
      /^Stop\s+([A-Za-z0-9-]+)$/i.exec(item.indicator || item.platformName || '')?.[1];
    const resolvedTowards =
      item.towards ||
      item.additionalProperties?.find((p) => p.key?.toLowerCase() === 'towards')?.value ||
      (item.indicator && !/^Stop\s+/i.test(item.indicator) ? item.indicator : undefined);

    const areaSubtitle = buildLocationAreaSubtitle({
      zone: item.zone,
      modes,
      stopLetter: resolvedStopLetter,
      towards: resolvedTowards,
      type,
    });

    // Deduplicate visually identical bus stop entries that lack stop letters / directions
    if (isBusOnly && !resolvedStopLetter && !resolvedTowards) {
      const genericKey = `${item.name.toLowerCase().trim()}|${areaSubtitle.toLowerCase()}`;
      if (seenGenericBusKeys.has(genericKey)) continue;
      seenGenericBusKeys.add(genericKey);
    }

    const cleanTitle = item.name
      .toLowerCase()
      .replace(/\s+(underground|rail|dlr)\s+station$/i, '');
    const exactNameMatch = item.name.toLowerCase() === queryLower || cleanTitle === queryLower;
    const startsWithQuery = cleanTitle.startsWith(queryLower);
    const tokenAdj = computeTokenRelevanceAdjustment(item.name, areaSubtitle, queryTokens);

    const rankScore =
      (coverage === 'core' ? 84 : 48) +
      (exactNameMatch ? 32 : startsWithQuery ? 14 : 0) +
      (isHub ? 18 : 0) +
      Math.min(12, modes.length * 3) +
      tokenAdj.bonus;

    results.push({
      location: {
        id: item.id,
        name: item.name,
        area: areaSubtitle,
        type,
        coordinates: coords,
        modes,
        zone: item.zone,
        stopLetter: resolvedStopLetter,
        icsId: item.icsId,
      },
      rankScore,
    });
  }

  // 3. Photon OpenStreetMap London Venues, Campuses, Museums, Restaurants & Streets
  for (const poi of photonMatches) {
    // Skip raw public transport nodes already served with richer TfL IDs above
    if (
      (poi.osmKey === 'railway' || poi.osmKey === 'public_transport' || poi.osmValue === 'bus_stop') &&
      rawMatches.length > 0
    ) {
      continue;
    }
    const coords = { lat: poi.lat, lon: poi.lon };
    if (classifyLondonCoverage(coords) === 'outside') continue;
    if (isDuplicateNearbyName(poi.name, coords)) continue;

    const id = `${poi.lat.toFixed(6)},${poi.lon.toFixed(6)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const isStreetOrHouse = poi.osmKey === 'highway' || Boolean(poi.housenumber);
    const type: LocationType = isStreetOrHouse ? 'address' : 'poi';
    const catLabel = formatOsmCategoryLabel(poi.osmValue, poi.osmKey);
    const areaBits = [poi.district || poi.street, catLabel, poi.postcode]
      .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
      .slice(0, 2);

    const nameLower = poi.name.toLowerCase();
    const exactPoi = nameLower === queryLower;
    const startsPoi = nameLower.startsWith(queryLower);
    const poiArea = areaBits.join(' · ') || 'Greater London';
    const tokenAdj = computeTokenRelevanceAdjustment(poi.name, poiArea, queryTokens);

    results.push({
      location: {
        id,
        name: poi.name,
        area: poiArea,
        type,
        coordinates: coords,
      },
      rankScore: 76 + (exactPoi ? 30 : startsPoi ? 14 : 0) + tokenAdj.bonus,
    });
  }

  // 4. Landmarks, POIs & Street Addresses via TfL Disambiguation probe when results are still sparse
  const needsDisambigOrAddress =
    !looksLikePostcode && (results.length < 3 || /^\d+[A-Za-z]?\s+\S+/.test(trimmed));

  if (needsDisambigOrAddress && trimmed.length >= 3) {
    try {
      const disambigProbe = await fetchTflJson<RawTflJourneyResponse>(
        `/Journey/JourneyResults/${encodeURIComponent(trimmed)}/to/1000266?journeyPreference=LeastTime`,
        CACHE_TTL.PLACE_SEARCH_SECONDS,
        { env, allow300Disambiguation: true }
      );
      const options =
        disambigProbe.data.fromLocationDisambiguation?.disambiguationOptions || [];
      for (const opt of options.slice(0, 5)) {
        const param = opt.parameterValue || opt.place?.id || opt.place?.naptanId;
        const rawName = opt.place?.commonName || opt.place?.name;
        if (!param || !rawName || seenIds.has(param)) continue;

        const coords =
          typeof opt.place?.lat === 'number' && typeof opt.place?.lon === 'number'
            ? { lat: opt.place.lat, lon: opt.place.lon }
            : undefined;
        if (coords && classifyLondonCoverage(coords) === 'outside') continue;

        const commaIdx = rawName.indexOf(',');
        const borough = commaIdx > 0 ? rawName.slice(0, commaIdx).trim() : undefined;
        const cleanName = commaIdx > 0 ? rawName.slice(commaIdx + 1).trim() : rawName;
        if (isDuplicateNearbyName(cleanName, coords)) continue;

        seenIds.add(param);
        const pType = (opt.place?.placeType || '').toLowerCase();
        const type: LocationType = pType.includes('pointofinterest')
          ? 'poi'
          : pType.includes('stop')
            ? 'station'
            : 'address';

        results.push({
          location: {
            id: param,
            name: cleanName,
            area: buildLocationAreaSubtitle({
              type,
              fallbackArea:
                borough ||
                (type === 'poi' ? 'Landmark' : type === 'address' ? 'Address' : 'London'),
            }),
            type,
            coordinates: coords,
          },
          rankScore: 68 + Math.round((opt.matchQuality || 800) / 100),
        });
      }
    } catch {
      // Non-fatal; proceed to Nominatim venue/street fallback if needed
    }
  }

  // 5. Nominatim London Venue + Street Address fallback (handles multi-token "Dishoom Shoreditch" & "221B Baker Street")
  const hasPrimaryTokenMatch =
    queryTokens.length === 0 ||
    results.some((r) => r.location.name.toLowerCase().includes(queryTokens[0]));

  if (!looksLikePostcode && trimmed.length >= 3 && (results.length < 2 || !hasPrimaryTokenMatch)) {
    const fallbackAddresses = await searchLondonStreetAddressFallback(trimmed);
    for (const addr of fallbackAddresses) {
      const lat = Number(addr.lat);
      const lon = Number(addr.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const coords = { lat, lon };
      if (classifyLondonCoverage(coords) === 'outside') continue;
      const id = `${lat.toFixed(6)},${lon.toFixed(6)}`;
      if (seenIds.has(id)) continue;

      const parts = addr.display_name.split(',').map((s) => s.trim());
      const shortTitle = addr.name?.trim() || parts.slice(0, 2).join(', ');
      if (isDuplicateNearbyName(shortTitle, coords)) continue;
      seenIds.add(id);

      const suburb =
        addr.address?.neighbourhood ||
        addr.address?.suburb ||
        addr.address?.city_district ||
        addr.address?.borough ||
        parts[2] ||
        'Greater London';
      const kind = formatOsmCategoryLabel(addr.type, addr.category);
      const isPoi = addr.category === 'amenity' || addr.category === 'tourism' || addr.category === 'shop' || addr.category === 'leisure';
      const areaLabel = `${suburb} · ${kind}`;
      const tokenAdj = computeTokenRelevanceAdjustment(shortTitle, areaLabel, queryTokens);

      results.push({
        location: {
          id,
          name: shortTitle,
          area: areaLabel,
          type: isPoi ? 'poi' : 'address',
          coordinates: coords,
        },
        rankScore: 78 + tokenAdj.bonus,
      });
    }
  }

  // 6. Venue + Neighbourhood proximity fallback (e.g. "Dishoom Shoreditch" where OSM tags the venue as
  //    "Dishoom" on Boundary St / Whitechapel / Hackney rather than "Shoreditch")
  const stillMissingPrimaryVenue =
    !looksLikePostcode &&
    queryTokens.length >= 2 &&
    !results.some((r) => r.location.name.toLowerCase().includes(queryTokens[0]));

  if (stillMissingPrimaryVenue) {
    const venueQuery = queryTokens.slice(0, -1).join(' ');
    const areaQuery = queryTokens[queryTokens.length - 1];
    if (venueQuery.length >= 3 && areaQuery.length >= 3) {
      const [venueMatches, areaMatches] = await Promise.all([
        searchLondonPoisPhoton(venueQuery),
        searchLondonPoisPhoton(areaQuery),
      ]);
      const areaAnchor = areaMatches.find(
        (m) => classifyLondonCoverage({ lat: m.lat, lon: m.lon }) !== 'outside'
      );
      const anchorCoords = areaAnchor ? { lat: areaAnchor.lat, lon: areaAnchor.lon } : null;

      for (const poi of venueMatches) {
        const coords = { lat: poi.lat, lon: poi.lon };
        if (classifyLondonCoverage(coords) === 'outside') continue;
        if (!poi.name.toLowerCase().includes(queryTokens[0])) continue;
        if (isDuplicateNearbyName(poi.name, coords)) continue;
        const id = `${poi.lat.toFixed(6)},${poi.lon.toFixed(6)}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);

        const distToArea = anchorCoords ? haversineMetres(coords, anchorCoords) : null;
        const proximityBonus =
          distToArea === null
            ? 0
            : distToArea <= 1_600
              ? 48
              : distToArea <= 3_500
                ? 22
                : Math.max(-18, -Math.round(distToArea / 1000));

        const catLabel = formatOsmCategoryLabel(poi.osmValue, poi.osmKey);
        const areaBits = [poi.street, poi.district, poi.postcode, catLabel]
          .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
          .slice(0, 3);

        results.push({
          location: {
            id,
            name: poi.name,
            area: areaBits.join(' · ') || 'Greater London',
            type: 'poi',
            coordinates: coords,
          },
          rankScore: 86 + proximityBonus,
        });
      }
    }
  }

  const sorted = results
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, 8)
    .map((r) => r.location);

  return {
    matches: sorted,
    fetchedAt: tflStopRes.fetchedAt,
  };
}

interface RawTflDisambiguationOption {
  parameterValue?: string;
  matchQuality?: number;
  place?: {
    id?: string;
    naptanId?: string;
    icsCode?: string;
    commonName?: string;
    name?: string;
    placeType?: string;
    lat?: number;
    lon?: number;
    modes?: string[];
  };
}

interface RawTflInstructionStep {
  description?: string;
  descriptionHeading?: string;
  streetName?: string;
  turnDirection?: string;
  distance?: number;
  cumulativeDistance?: number;
  skyDirection?: number;
  skyDirectionDescription?: string;
  latitude?: number;
  longitude?: number;
}

interface RawTflFareComponent {
  lowZone?: number;
  highZone?: number;
  cost?: number;
  isHopperFare?: boolean;
  chargeLevel?: string;
  peak?: number;
  offPeak?: number;
}

interface RawTflJourneyFare {
  totalCost?: number;
  fares?: RawTflFareComponent[];
}

interface RawTflJourneyLeg {
  duration?: number;
  distance?: number;
  departureTime?: string;
  arrivalTime?: string;
  scheduledDepartureTime?: string;
  scheduledArrivalTime?: string;
  isDisrupted?: boolean;
  mode?: { id?: string; name?: string };
  instruction?: {
    summary?: string;
    detailed?: string;
    steps?: RawTflInstructionStep[];
  };
  departurePoint?: RawTflMatchedStop;
  arrivalPoint?: RawTflMatchedStop;
  path?: {
    lineString?: string;
    stopPoints?: RawTflMatchedStop[];
  };
  routeOptions?: Array<{
    name?: string;
    direction?: string;
    directions?: string[];
    lineIdentifier?: { id?: string; name?: string };
  }>;
  disruptions?: Array<{
    description?: string;
    summary?: string;
    closureText?: string;
    extraInformation?: string;
    category?: string;
    categoryDescription?: string;
  }>;
  plannedWorks?: Array<{
    description?: string;
  }>;
  obstacles?: Array<{
    type?: string;
    incline?: string;
    stopId?: number | string;
    position?: string;
  }>;
}

interface RawTflJourney {
  startDateTime?: string;
  arrivalDateTime?: string;
  duration?: number;
  fare?: RawTflJourneyFare;
  legs?: RawTflJourneyLeg[];
}

interface RawTflJourneyResponse {
  journeys?: RawTflJourney[];
  fromLocationDisambiguation?: {
    matchStatus?: string;
    disambiguationOptions?: RawTflDisambiguationOption[];
  };
  toLocationDisambiguation?: {
    matchStatus?: string;
    disambiguationOptions?: RawTflDisambiguationOption[];
  };
}

interface RawTflLineStatusItem {
  id: string;
  name: string;
  modeName?: string;
  lineStatuses?: Array<{
    statusSeverity: number;
    statusSeverityDescription: string;
    reason?: string;
    validityPeriods?: Array<{ fromDate?: string; toDate?: string }>;
    disruption?: {
      category?: string;
      categoryDescription?: string;
      description?: string;
      closureText?: string;
      affectedStops?: RawTflMatchedStop[];
      affectedRoutes?: Array<{ id?: string; name?: string; direction?: string }>;
    };
  }>;
}

/**
 * Resolves a Location into a TfL JourneyResults endpoint parameter (preserving HUB* coordinate resolution!).
 */
async function resolveJourneyEndpoint(
  loc: Location,
  env: TflClientEnv
): Promise<{ param: string; displayName: string; resolvedLocation: Location } | null> {
  if (isValidCoordinates(loc.coordinates) && (HUB_ID_REGEX.test(loc.id) || COORD_ID_REGEX.test(loc.id))) {
    return {
      param: `${loc.coordinates.lat.toFixed(6)},${loc.coordinates.lon.toFixed(6)}`,
      displayName: loc.name,
      resolvedLocation: loc,
    };
  }

  if (HUB_ID_REGEX.test(loc.id)) {
    try {
      const stopRes = await fetchTflJson<RawTflMatchedStop | RawTflMatchedStop[]>(
        `/StopPoint/${encodeURIComponent(loc.id.toUpperCase())}`,
        CACHE_TTL.STOP_METADATA_SECONDS,
        { env }
      );
      const list = Array.isArray(stopRes.data) ? stopRes.data : [stopRes.data];
      const match =
        list.find(
          (item) =>
            item?.id?.toUpperCase() === loc.id.toUpperCase() ||
            item?.naptanId?.toUpperCase() === loc.id.toUpperCase()
        ) || list[0];

      if (match && typeof match.lat === 'number' && typeof match.lon === 'number') {
        const coords = { lat: match.lat, lon: match.lon };
        return {
          param: `${coords.lat.toFixed(6)},${coords.lon.toFixed(6)}`,
          displayName: match.commonName || match.name || loc.name,
          resolvedLocation: { ...loc, coordinates: coords },
        };
      }
      return null;
    } catch (err) {
      if (err instanceof TflApiError && err.code === 'NOT_FOUND') return null;
      throw err;
    }
  }

  if (loc.icsId && /^\d+$/.test(loc.icsId)) {
    return {
      param: loc.icsId,
      displayName: loc.name,
      resolvedLocation: loc,
    };
  }

  return {
    param: loc.id.trim(),
    displayName: loc.name,
    resolvedLocation: loc,
  };
}

function buildTflJourneyQueryParams(
  preferences: JourneyPreferences,
  fromName?: string,
  toName?: string,
  overrideModes?: TransportMode[]
): URLSearchParams {
  const params = new URLSearchParams();
  params.set('nationalSearch', 'false');
  params.set('useRealTimeLiveArrivals', 'true');

  if (fromName) params.set('fromName', fromName);
  if (toName) params.set('toName', toName);

  if (preferences.profile === 'fewest-changes') {
    params.set('journeyPreference', 'LeastInterchange');
  } else if (preferences.profile === 'least-walking') {
    params.set('journeyPreference', 'LeastWalking');
  } else {
    params.set('journeyPreference', 'LeastTime');
  }

  if (preferences.stepFree || preferences.profile === 'step-free') {
    params.set(
      'accessibilityPreference',
      'NoSolidStairs,NoEscalators,StepFreeToVehicle,StepFreeToPlatform'
    );
  } else if (preferences.profile !== 'least-walking') {
    // Ask TfL to surface direct walking alternatives alongside short transit hops
    params.set('alternativeWalking', 'true');
  }

  if (
    preferences.departureMode !== 'now' &&
    preferences.date &&
    preferences.time
  ) {
    params.set('date', preferences.date.replace(/-/g, ''));
    params.set('time', preferences.time.replace(':', ''));
    params.set(
      'timeIs',
      preferences.departureMode === 'arrive-by' ? 'Arriving' : 'Departing'
    );
  }

  const effectiveModes = overrideModes
    ? new Set<TransportMode>(overrideModes)
    : resolveAllowedTransitModes(preferences);

  if (effectiveModes && effectiveModes.size > 0) {
    const tflModes = new Set<string>();
    for (const m of effectiveModes) {
      tflModes.add(toTflJourneyPlannerMode(m));
    }
    // Always keep walking available as connector segments!
    tflModes.add('walking');
    params.set('mode', [...tflModes].join(','));
  }

  return params;
}

function extractDisambiguationLocations(
  options?: RawTflDisambiguationOption[]
): Location[] {
  if (!Array.isArray(options)) return [];
  const results: Location[] = [];
  const seen = new Set<string>();

  for (const opt of options) {
    const id = opt.parameterValue || opt.place?.id || opt.place?.naptanId;
    const rawName = opt.place?.commonName || opt.place?.name || opt.parameterValue;
    if (!id || !rawName || seen.has(id)) continue;

    const coords =
      typeof opt.place?.lat === 'number' && typeof opt.place?.lon === 'number'
        ? { lat: opt.place.lat, lon: opt.place.lon }
        : undefined;
    if (coords && classifyLondonCoverage(coords) === 'outside') continue;

    seen.add(id);
    const commaIdx = rawName.indexOf(',');
    const areaPart = commaIdx > 0 ? rawName.slice(0, commaIdx).trim() : undefined;
    const cleanName = commaIdx > 0 ? rawName.slice(commaIdx + 1).trim() : rawName;
    const modes = (opt.place?.modes || []).map((m) => fromTflMode(m));
    const pType = (opt.place?.placeType || '').toLowerCase();
    const type: LocationType = pType.includes('pointofinterest')
      ? 'poi'
      : modes.length === 1 && modes[0] === 'public-bus'
        ? 'bus_stop'
        : pType.includes('stop')
          ? 'station'
          : 'address';

    results.push({
      id,
      name: cleanName,
      area: buildLocationAreaSubtitle({
        modes,
        type,
        fallbackArea: areaPart,
      }),
      type,
      coordinates: coords,
      modes,
    });
    if (results.length >= 6) break;
  }

  return results;
}

export interface PlanJourneysResult {
  status: 'ok' | 'disambiguation' | 'no_routes';
  recommended: Journey | null;
  alternatives: Journey[];
  rejectedBlockedCount: number;
  suggestedWiderModes?: TransportMode[];
  disambiguation?: {
    originOptions: Location[];
    destinationOptions: Location[];
  };
  freshness: DataFreshness;
  message?: string;
}

/**
 * Core Journey Planning & Recommendation Pipeline (Sections 8, 9, 10, 11, 12, 13).
 */
export async function planJourneys(
  input: {
    origin: Location;
    destination: Location;
    preferences: JourneyPreferences;
  },
  env: TflClientEnv = process.env
): Promise<PlanJourneysResult> {
  const { preferences } = input;

  const [resolvedOrigin, resolvedDestination] = await Promise.all([
    resolveJourneyEndpoint(input.origin, env),
    resolveJourneyEndpoint(input.destination, env),
  ]);

  const nowIso = new Date().toISOString();
  if (!resolvedOrigin || !resolvedDestination) {
    const missingField = !resolvedOrigin ? 'starting location' : 'destination';
    return {
      status: 'no_routes',
      recommended: null,
      alternatives: [],
      rejectedBlockedCount: 0,
      freshness: {
        fetchedAt: nowIso,
        lineStatusCheckedAt: null,
        stopStatusCheckedAt: null,
        isCached: false,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
      message: `TfL could not locate that ${missingField}. Try selecting a London station, bus stop, or postcode from the suggestions.`,
    };
  }

  const queryParams = buildTflJourneyQueryParams(
    preferences,
    resolvedOrigin.displayName,
    resolvedDestination.displayName
  );
  const journeyPath = `/Journey/JourneyResults/${encodeURIComponent(
    resolvedOrigin.param
  )}/to/${encodeURIComponent(resolvedDestination.param)}?${queryParams.toString()}`;

  let rawJourneyRes = await fetchTflJson<RawTflJourneyResponse>(
    journeyPath,
    CACHE_TTL.JOURNEY_SECONDS,
    {
      env,
      allow300Disambiguation: true,
      allow404Empty: { journeys: [] },
    }
  );

  // If TfL returned disambiguation (300) and one option is an unambiguous top match, auto-resolve if single exact hub
  if (!rawJourneyRes.data.journeys?.length) {
    const originOpts = extractDisambiguationLocations(
      rawJourneyRes.data.fromLocationDisambiguation?.disambiguationOptions
    );
    const destOpts = extractDisambiguationLocations(
      rawJourneyRes.data.toLocationDisambiguation?.disambiguationOptions
    );

    if (originOpts.length === 1 || destOpts.length === 1) {
      const autoOrigin =
        originOpts.length === 1
          ? await resolveJourneyEndpoint(originOpts[0], env)
          : resolvedOrigin;
      const autoDest =
        destOpts.length === 1
          ? await resolveJourneyEndpoint(destOpts[0], env)
          : resolvedDestination;

      if (
        autoOrigin &&
        autoDest &&
        (autoOrigin.param !== resolvedOrigin.param ||
          autoDest.param !== resolvedDestination.param) &&
        originOpts.length <= 1 &&
        destOpts.length <= 1
      ) {
        const retryParams = buildTflJourneyQueryParams(
          preferences,
          autoOrigin.displayName,
          autoDest.displayName
        );
        rawJourneyRes = await fetchTflJson<RawTflJourneyResponse>(
          `/Journey/JourneyResults/${encodeURIComponent(autoOrigin.param)}/to/${encodeURIComponent(
            autoDest.param
          )}?${retryParams.toString()}`,
          CACHE_TTL.JOURNEY_SECONDS,
          { env, allow300Disambiguation: true, allow404Empty: { journeys: [] } }
        );
      }
    }

    if (!rawJourneyRes.data.journeys?.length && (originOpts.length > 0 || destOpts.length > 0)) {
      return {
        status: 'disambiguation',
        recommended: null,
        alternatives: [],
        rejectedBlockedCount: 0,
        disambiguation: {
          originOptions: originOpts,
          destinationOptions: destOpts,
        },
        freshness: {
          fetchedAt: rawJourneyRes.fetchedAt,
          lineStatusCheckedAt: null,
          stopStatusCheckedAt: null,
          isCached: rawJourneyRes.isCached,
          isOfflineFallback: false,
          hasIncompleteDisruptionData: false,
        },
        message: 'Multiple London locations match your search. Select the exact one below.',
      };
    }
  }

  const stepFreeRequired = Boolean(preferences.stepFree || preferences.profile === 'step-free');

  // Normalize & enrich candidate journeys with live line status + stop-level disruption checks
  const enriched = await normalizeAndEnrichJourneys({
    rawJourneys: rawJourneyRes.data.journeys || [],
    origin: resolvedOrigin.resolvedLocation,
    destination: resolvedDestination.resolvedLocation,
    preferences,
    stepFreeRequired,
    baseFetchedAt: rawJourneyRes.fetchedAt,
    baseIsCached: rawJourneyRes.isCached,
    env,
  });

  let candidates = enriched.journeys;
  let freshness = enriched.freshness;

  // If TfL returned ONLY journeys containing trivial 1-stop bus micro-hops (e.g. 1-min 1-stop bus)
  // and user did NOT request least-walking/step-free, probe a clean walk or rail+walk alternative!
  const nonBlockedCandidates = candidates.filter((j) => !j.isBlocked);
  const allHaveMicroHop =
    nonBlockedCandidates.length > 0 && nonBlockedCandidates.every(hasTrivialMicroHop);
  const allowMicroHopProbe =
    preferences.profile !== 'least-walking' && !stepFreeRequired && allHaveMicroHop;

  if (allowMicroHopProbe) {
    const hasRailLeg = nonBlockedCandidates.some((j) =>
      j.legs.some((l) => isTransitLeg(l) && l.mode !== 'public-bus')
    );
    const origCoords = resolvedOrigin.resolvedLocation.coordinates;
    const destCoords = resolvedDestination.resolvedLocation.coordinates;
    const straightLineM =
      isValidCoordinates(origCoords) && isValidCoordinates(destCoords)
        ? haversineMetres(origCoords, destCoords)
        : null;

    const probeModesParam =
      !hasRailLeg && (straightLineM === null || straightLineM <= 2_200)
        ? 'walking'
        : hasRailLeg && preferences.profile !== 'bus-only'
          ? 'tube,elizabeth-line,overground,dlr,tram,national-rail,walking'
          : null;

    if (probeModesParam) {
      try {
        const probeParams = new URLSearchParams(queryParams.toString());
        probeParams.set('mode', probeModesParam);
        const probeRaw = await fetchTflJson<RawTflJourneyResponse>(
          `/Journey/JourneyResults/${encodeURIComponent(
            resolvedOrigin.param
          )}/to/${encodeURIComponent(resolvedDestination.param)}?${probeParams.toString()}`,
          CACHE_TTL.JOURNEY_SECONDS,
          { env, allow300Disambiguation: true, allow404Empty: { journeys: [] } }
        );
        if (probeRaw.data.journeys?.length) {
          const probeEnriched = await normalizeAndEnrichJourneys({
            rawJourneys: probeRaw.data.journeys.slice(0, 2),
            origin: resolvedOrigin.resolvedLocation,
            destination: resolvedDestination.resolvedLocation,
            preferences,
            stepFreeRequired,
            baseFetchedAt: probeRaw.fetchedAt,
            baseIsCached: probeRaw.isCached,
            env,
          });
          candidates = [...candidates, ...probeEnriched.journeys];
        }
      } catch {
        // Optional clean-walk probe; keep primary candidates intact on upstream failure
      }
    }
  }

  // Deduplicate identical journey IDs
  const byId = new Map<string, Journey>();
  for (const j of candidates) {
    if (!byId.has(j.id)) byId.set(j.id, j);
  }
  candidates = [...byId.values()];

  let ranked = rankAndExplainJourneys(candidates, preferences);

  // If the best journey is disrupted/blocked and user didn't lock to a single mode, probe an alternate TfL query
  if (
    (!ranked.recommended || ranked.recommended.disruptions.length > 0) &&
    ranked.alternatives.length === 0
  ) {
    const affectedModes = new Set(
      candidates
        .flatMap((c) => c.legs)
        .filter((l) => l.disruptions.length > 0 && isTransitLeg(l))
        .map((l) => l.mode)
    );
    const allowed = resolveAllowedTransitModes(preferences);
    const basePool: TransportMode[] = allowed
      ? [...allowed]
      : ['tube', 'public-bus', 'elizabeth-line', 'overground', 'dlr', 'tram', 'train'];
    const unaffectedModes = basePool.filter((m) => !affectedModes.has(m));

    if (unaffectedModes.length > 0 && unaffectedModes.length < basePool.length) {
      try {
        const altParams = buildTflJourneyQueryParams(
          preferences,
          resolvedOrigin.displayName,
          resolvedDestination.displayName,
          unaffectedModes
        );
        const altRaw = await fetchTflJson<RawTflJourneyResponse>(
          `/Journey/JourneyResults/${encodeURIComponent(
            resolvedOrigin.param
          )}/to/${encodeURIComponent(resolvedDestination.param)}?${altParams.toString()}`,
          CACHE_TTL.JOURNEY_SECONDS,
          { env, allow300Disambiguation: true, allow404Empty: { journeys: [] } }
        );
        if (altRaw.data.journeys?.length) {
          const altEnriched = await normalizeAndEnrichJourneys({
            rawJourneys: altRaw.data.journeys,
            origin: resolvedOrigin.resolvedLocation,
            destination: resolvedDestination.resolvedLocation,
            preferences,
            stepFreeRequired,
            baseFetchedAt: altRaw.fetchedAt,
            baseIsCached: altRaw.isCached,
            env,
          });
          for (const aj of altEnriched.journeys) {
            if (!byId.has(aj.id) && isJourneyModeEligible(aj, preferences)) {
              byId.set(aj.id, aj);
            }
          }
          ranked = rankAndExplainJourneys([...byId.values()], preferences);
          freshness = {
            ...freshness,
            hasIncompleteDisruptionData:
              freshness.hasIncompleteDisruptionData ||
              altEnriched.freshness.hasIncompleteDisruptionData,
          };
        }
      } catch {
        // Keep primary candidates
      }
    }
  }

  // If zero usable journeys exist within strict mode filters, check if widening modes unlocks an open route
  let suggestedWiderModes: TransportMode[] | undefined;
  const hasModeRestriction =
    preferences.profile === 'bus-only' ||
    preferences.profile === 'rail-only' ||
    preferences.allowedModes.length > 0;

  if (!ranked.recommended && hasModeRestriction) {
    try {
      const unrestrictedPrefs: JourneyPreferences = {
        ...preferences,
        profile: 'fastest',
        allowedModes: [],
      };
      const widerParams = buildTflJourneyQueryParams(
        unrestrictedPrefs,
        resolvedOrigin.displayName,
        resolvedDestination.displayName
      );
      const widerRaw = await fetchTflJson<RawTflJourneyResponse>(
        `/Journey/JourneyResults/${encodeURIComponent(
          resolvedOrigin.param
        )}/to/${encodeURIComponent(resolvedDestination.param)}?${widerParams.toString()}`,
        CACHE_TTL.JOURNEY_SECONDS,
        { env, allow300Disambiguation: true, allow404Empty: { journeys: [] } }
      );
      if (widerRaw.data.journeys?.length) {
        const widerEnriched = await normalizeAndEnrichJourneys({
          rawJourneys: widerRaw.data.journeys.slice(0, 2),
          origin: resolvedOrigin.resolvedLocation,
          destination: resolvedDestination.resolvedLocation,
          preferences: unrestrictedPrefs,
          stepFreeRequired,
          baseFetchedAt: widerRaw.fetchedAt,
          baseIsCached: widerRaw.isCached,
          env,
        });
        const openOption = widerEnriched.journeys.find((j) => !j.isBlocked);
        if (openOption) {
          const currentlyAllowed = resolveAllowedTransitModes(preferences) || new Set();
          const extra = [
            ...new Set(
              openOption.legs
                .filter(isTransitLeg)
                .map((l) => l.mode)
                .filter((m) => !currentlyAllowed.has(m))
            ),
          ];
          if (extra.length > 0) {
            suggestedWiderModes = extra;
          }
        }
      }
    } catch {
      // Ignore optional wider suggestion probe error
    }
  }

  if (!ranked.recommended) {
    return {
      status: 'no_routes',
      recommended: null,
      alternatives: [],
      rejectedBlockedCount: ranked.rejectedBlocked.length,
      suggestedWiderModes,
      freshness,
      message:
        ranked.rejectedBlocked.length > 0
          ? 'All matching routes are currently affected by confirmed closures or suspensions.'
          : 'No valid journeys were found for these locations and transport preferences.',
    };
  }

  return {
    status: 'ok',
    recommended: ranked.recommended,
    alternatives: ranked.alternatives.slice(0, 4),
    rejectedBlockedCount: ranked.rejectedBlocked.length,
    freshness,
  };
}

async function normalizeAndEnrichJourneys(params: {
  rawJourneys: RawTflJourney[];
  origin: Location;
  destination: Location;
  preferences: JourneyPreferences;
  stepFreeRequired: boolean;
  baseFetchedAt: string;
  baseIsCached: boolean;
  env: TflClientEnv;
}): Promise<{ journeys: Journey[]; freshness: DataFreshness }> {
  const {
    rawJourneys,
    origin,
    destination,
    stepFreeRequired,
    baseFetchedAt,
    baseIsCached,
    env,
  } = params;

  // Step 1: Convert top 5 raw TfL journeys into initial domain objects (avoids enriching discarded 6th+ candidates)
  const initialJourneys: Journey[] = rawJourneys
    .slice(0, 5)
    .map((rj, jIdx) => convertRawJourney(rj, jIdx, origin, destination, stepFreeRequired, baseFetchedAt, baseIsCached))
    .filter((j): j is Journey => Boolean(j && j.legs.length > 0));

  if (initialJourneys.length === 0) {
    return {
      journeys: [],
      freshness: {
        fetchedAt: baseFetchedAt,
        lineStatusCheckedAt: null,
        stopStatusCheckedAt: null,
        isCached: baseIsCached,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
    };
  }

  // Step 2: Collect unique line IDs and boarding/alighting/interchange stop IDs across all candidates
  const lineIds = [
    ...new Set(
      initialJourneys
        .flatMap((j) => j.legs.map((l) => l.serviceId || ''))
        .filter((id) => /^[a-z0-9][a-z0-9-]{0,39}$/i.test(id))
    ),
  ].slice(0, 20);

  const endpointStopIds = [
    ...new Set(
      initialJourneys
        .flatMap((j) =>
          j.legs
            .filter(isTransitLeg)
            .flatMap((l) => [l.boardingStopId, l.alightingStopId])
        )
        .filter((id): id is string => Boolean(id && /^[a-z0-9-]{4,36}$/i.test(id)))
        .map((id) => id.toUpperCase())
    ),
  ];

  const endpointStopSet = new Set(endpointStopIds);
  const RAIL_MODES = new Set<TransportMode>([
    'tube',
    'elizabeth-line',
    'overground',
    'dlr',
    'tram',
    'train',
  ]);
  const intermediateRailStopIds = [
    ...new Set(
      initialJourneys
        .slice(0, 2)
        .flatMap((j) =>
          j.legs
            .filter((l) => RAIL_MODES.has(l.mode))
            .flatMap((l) =>
              l.intermediateStops
                .filter((s) => !s.coordinates)
                .map((s) => (s.naptanId || s.id || '').toUpperCase())
            )
        )
        .filter((id) => /^[A-Z0-9-]{4,36}$/.test(id) && !endpointStopSet.has(id))
    ),
  ].slice(0, 40);

  // Batch stop checks in chunks of 20 (TfL /StopPoint/{ids} limit)
  const stopBatches: string[][] = [];
  for (let i = 0; i < endpointStopIds.length; i += 20) {
    stopBatches.push(endpointStopIds.slice(i, i + 20));
  }
  const intermediateBatches: string[][] = [];
  for (let i = 0; i < intermediateRailStopIds.length; i += 20) {
    intermediateBatches.push(intermediateRailStopIds.slice(i, i + 20));
  }

  const dateParam =
    params.preferences.departureMode !== 'now' && params.preferences.date
      ? params.preferences.date
      : undefined;

  const [lineStatusResult, intermediateMetadataResults, ...stopBatchResults] = await Promise.allSettled([
    lineIds.length > 0
      ? fetchTflJson<RawTflLineStatusItem[]>(
          `/Line/${lineIds.join(',')}/Status${
            dateParam ? `/${dateParam}/to/${dateParam}` : ''
          }?detail=true`,
          CACHE_TTL.LINE_STATUS_SECONDS,
          { env }
        )
      : Promise.resolve({
          data: [] as RawTflLineStatusItem[],
          fetchedAt: baseFetchedAt,
          isCached: false,
        }),
    Promise.allSettled(
      intermediateBatches.map((batch) => {
        const joined = [...batch].sort().join(',');
        return fetchTflJson<RawTflMatchedStop | RawTflMatchedStop[]>(
          `/StopPoint/${joined}`,
          CACHE_TTL.STOP_METADATA_SECONDS,
          { env }
        );
      })
    ),
    ...stopBatches.map(async (batch) => {
      const joined = [...batch].sort().join(',');
      const [detailsRes, disruptionsRes] = await Promise.allSettled([
        fetchTflJson<RawTflMatchedStop | RawTflMatchedStop[]>(
          `/StopPoint/${joined}`,
          CACHE_TTL.STOP_METADATA_SECONDS,
          { env }
        ),
        fetchTflJson<RawTflStopDisruption[]>(
          `/StopPoint/${joined}/Disruption?getFamily=false&includeRouteBlockedStops=true`,
          CACHE_TTL.DISRUPTIONS_SECONDS,
          { env }
        ),
      ]);
      return {
        batch,
        details: detailsRes.status === 'fulfilled' ? detailsRes.value : null,
        disruptions: disruptionsRes.status === 'fulfilled' ? disruptionsRes.value : null,
      };
    }),
  ]);

  let hasIncompleteDisruptionData = false;
  let lineStatusCheckedAt: string | null = null;
  const lineStatusMap = new Map<string, RawTflLineStatusItem>();

  if (lineStatusResult.status === 'fulfilled') {
    lineStatusCheckedAt = lineStatusResult.value.fetchedAt;
    for (const item of lineStatusResult.value.data || []) {
      if (item?.id) lineStatusMap.set(item.id.toLowerCase(), item);
    }
  } else if (lineIds.length > 0) {
    hasIncompleteDisruptionData = true;
  }

  let stopStatusCheckedAt: string | null = null;
  const stopRecordMap = new Map<string, Stop>();
  const confirmedDisruptionStopIds = new Set<string>();
  const allStopReports: RawTflStopDisruption[] = [];

  if (intermediateMetadataResults.status === 'fulfilled') {
    for (const settled of intermediateMetadataResults.value) {
      if (settled.status !== 'fulfilled') continue;
      const rawList = Array.isArray(settled.value.data) ? settled.value.data : [settled.value.data];
      for (const rawStop of rawList) {
        const mapped = mapRawStopToDomain(rawStop);
        if (mapped) {
          stopRecordMap.set(normalizeStopId(mapped), mapped);
          for (const child of rawStop?.children || []) {
            const mappedChild = mapRawStopToDomain(child);
            if (mappedChild) {
              stopRecordMap.set(normalizeStopId(mappedChild), mappedChild);
            }
          }
        }
      }
    }
  }

  for (const batchSettled of stopBatchResults) {
    if (batchSettled.status !== 'fulfilled') {
      hasIncompleteDisruptionData = true;
      continue;
    }
    const { batch, details, disruptions } = batchSettled.value;
    if (details) {
      const rawList = Array.isArray(details.data) ? details.data : [details.data];
      for (const rawStop of rawList) {
        const mapped = mapRawStopToDomain(rawStop);
        if (mapped) {
          stopRecordMap.set(normalizeStopId(mapped), mapped);
          // Also index child stops if TfL returned a parent hub/group
          for (const child of rawStop?.children || []) {
            const mappedChild = mapRawStopToDomain(child);
            if (mappedChild) {
              stopRecordMap.set(normalizeStopId(mappedChild), mappedChild);
            }
          }
        }
      }
    } else {
      hasIncompleteDisruptionData = true;
    }

    if (disruptions && Array.isArray(disruptions.data)) {
      stopStatusCheckedAt = disruptions.fetchedAt;
      for (const id of batch) confirmedDisruptionStopIds.add(id.toUpperCase());
      allStopReports.push(...disruptions.data);
    } else {
      hasIncompleteDisruptionData = true;
    }
  }

  const closedStopIds = new Set<string>();
  for (const rep of allStopReports) {
    if (/closure|closed|suspended|out of service/i.test(`${rep.type || ''} ${rep.description || ''}`)) {
      if (rep.atcoCode) closedStopIds.add(rep.atcoCode.toUpperCase());
    }
  }

  const directionCache = new Map<string, Promise<'inbound' | 'outbound' | ''>>();
  const sequenceCache = new Map<string, Promise<SequenceStopCandidate[]>>();

  const fetchDirection = (fromId: string, toId: string, lineId: string) => {
    const key = `${fromId}:${toId}:${lineId}`;
    if (!directionCache.has(key)) {
      directionCache.set(
        key,
        fetchTflJson<string>(
          `/StopPoint/${encodeURIComponent(fromId)}/DirectionTo/${encodeURIComponent(
            toId
          )}?lineId=${encodeURIComponent(lineId)}`,
          CACHE_TTL.STOP_METADATA_SECONDS,
          { env }
        )
          .then((r) => normalizeDirection(r.data))
          .catch(() => '' as const)
      );
    }
    return directionCache.get(key)!;
  };

  const fetchBusSequence = (lineId: string, dir: 'inbound' | 'outbound') => {
    const key = `${lineId.toLowerCase()}:${dir}`;
    if (!sequenceCache.has(key)) {
      sequenceCache.set(
        key,
        fetchTflJson<{
          stopPointSequences?: Array<{ stopPoint?: SequenceStopCandidate[] }>;
        }>(`/Line/${encodeURIComponent(lineId)}/Route/Sequence/${dir}`, CACHE_TTL.ROUTE_SEQUENCE_SECONDS, {
          env,
        })
          .then((r) => (r.data.stopPointSequences || []).flatMap((seq) => seq.stopPoint || []))
          .catch(() => [])
      );
    }
    return sequenceCache.get(key)!;
  };

  const freshness: DataFreshness = {
    fetchedAt: baseFetchedAt,
    lineStatusCheckedAt,
    stopStatusCheckedAt,
    isCached: baseIsCached,
    isOfflineFallback: false,
    hasIncompleteDisruptionData,
  };

  // Step 3: Enrich each candidate journey's legs with line status, 5-state stop status & verified bus stop replacements
  const enrichedJourneys = await Promise.all(
    initialJourneys.map(async (journey) => {
      const updatedLegs = await Promise.all(
        journey.legs.map(async (leg, legIndex) => {
          if (!isTransitLeg(leg)) return leg;

          const nextLeg = journey.legs[legIndex + 1];
          const prevLeg = journey.legs[legIndex - 1];
          const boardRole: 'boarding' | 'interchange' =
            prevLeg && isTransitLeg(prevLeg) ? 'interchange' : 'boarding';
          const alightRole: 'alighting' | 'interchange' =
            nextLeg && isTransitLeg(nextLeg) ? 'interchange' : 'alighting';

          const boardId = leg.boardingStopId?.toUpperCase() || '';
          const alightId = leg.alightingStopId?.toUpperCase() || '';
          const boardStop = (boardId && stopRecordMap.get(boardId)) || leg.boardingStop;
          const alightStop = (alightId && stopRecordMap.get(alightId)) || leg.alightingStop;

          let direction: 'inbound' | 'outbound' | '' = leg.direction || '';

          let boardEval = evaluateStopStatus({
            stop: boardStop,
            role: boardRole,
            leg: { ...leg, direction },
            stopRecordConfirmed: Boolean(boardId && stopRecordMap.has(boardId)),
            disruptionFeedConfirmed: Boolean(boardId && confirmedDisruptionStopIds.has(boardId)),
            reports: allStopReports,
            stepFreeRequired,
            checkedAt: stopStatusCheckedAt,
          });

          let alightEval = evaluateStopStatus({
            stop: alightStop,
            role: alightRole,
            leg: { ...leg, direction },
            stopRecordConfirmed: Boolean(alightId && stopRecordMap.has(alightId)),
            disruptionFeedConfirmed: Boolean(alightId && confirmedDisruptionStopIds.has(alightId)),
            reports: allStopReports,
            stepFreeRequired,
            checkedAt: stopStatusCheckedAt,
          });

          // On-demand direction lookup when a directional closure exists at boarding or alighting stop
          if (
            !direction &&
            leg.serviceId &&
            boardId &&
            alightId &&
            (boardEval.needsDirectionLookup || alightEval.needsDirectionLookup)
          ) {
            direction = await fetchDirection(boardId, alightId, leg.serviceId);
            if (direction) {
              boardEval = evaluateStopStatus({
                stop: boardStop,
                role: boardRole,
                leg: { ...leg, direction },
                stopRecordConfirmed: Boolean(boardId && stopRecordMap.has(boardId)),
                disruptionFeedConfirmed: Boolean(boardId && confirmedDisruptionStopIds.has(boardId)),
                reports: allStopReports,
                stepFreeRequired,
                checkedAt: stopStatusCheckedAt,
              });
              alightEval = evaluateStopStatus({
                stop: alightStop,
                role: alightRole,
                leg: { ...leg, direction },
                stopRecordConfirmed: Boolean(alightId && stopRecordMap.has(alightId)),
                disruptionFeedConfirmed: Boolean(alightId && confirmedDisruptionStopIds.has(alightId)),
                reports: allStopReports,
                stepFreeRequired,
                checkedAt: stopStatusCheckedAt,
              });
            }
          }

          let boardingStopStatus: StopStatus = boardEval.status;
          const alightingStopStatus: StopStatus = alightEval.status;

          // Verified replacement bus stop lookup when boarding bus stop is reported closed (Section 12)!
          if (
            leg.mode === 'public-bus' &&
            boardingStopStatus.category === 'reported_closure' &&
            boardStop &&
            leg.serviceId
          ) {
            const effectiveDir =
              direction ||
              (boardId && alightId ? await fetchDirection(boardId, alightId, leg.serviceId) : '') ||
              'outbound';
            const seqStops = await fetchBusSequence(leg.serviceId, effectiveDir);
            const replacement = findVerifiedReplacementBusStop({
              closedStop: boardStop,
              lineId: leg.serviceId,
              lineName: leg.serviceName,
              direction: effectiveDir,
              sequenceStops: seqStops,
              closedStopIds,
            });
            if (replacement) {
              boardingStopStatus = {
                ...boardingStopStatus,
                replacementStop: replacement,
              };
            }
          }

          // Line-level disruptions scoped accurately to this leg's stops and validity window
          const lineDisruptions = extractApplicableLineDisruptions({
            lineStatus: leg.serviceId ? lineStatusMap.get(leg.serviceId.toLowerCase()) : undefined,
            leg,
            boardStop,
            alightStop,
            stepFreeRequired,
          });

          // Merge & deduplicate leg disruptions
          const mergedDisruptions = deduplicateDisruptions([
            ...leg.disruptions,
            ...boardEval.disruptions.map((d) =>
              boardingStopStatus.replacementStop
                ? { ...d, actionableAdvice: boardingStopStatus.replacementStop.instruction }
                : d
            ),
            ...alightEval.disruptions,
            ...lineDisruptions,
          ]);

          const isBlocked =
            boardingStopStatus.category === 'reported_closure' ||
            alightingStopStatus.category === 'reported_closure' ||
            mergedDisruptions.some((d) => d.blocksLeg);

          const hydratedIntermediateStops = leg.intermediateStops.map((stop) => {
            if (stop.coordinates) return stop;
            const lookupKey = normalizeStopId(stop);
            const enriched = lookupKey ? stopRecordMap.get(lookupKey) : undefined;
            if (!enriched?.coordinates) return stop;
            return {
              ...stop,
              coordinates: enriched.coordinates,
              stationNaptan: stop.stationNaptan || enriched.stationNaptan,
              zone: stop.zone || enriched.zone,
            };
          });

          return {
            ...leg,
            direction,
            boardingStop: boardStop ? { ...boardStop, status: boardingStopStatus } : undefined,
            alightingStop: alightStop ? { ...alightStop, status: alightingStopStatus } : undefined,
            intermediateStops: hydratedIntermediateStops,
            boardingStopStatus,
            alightingStopStatus,
            disruptions: mergedDisruptions,
            isBlocked,
          };
        })
      );

      const allDisruptions = deduplicateDisruptions(updatedLegs.flatMap((l) => l.disruptions));
      const isBlocked = updatedLegs.some((l) => l.isBlocked);
      const hasUncertainStops = updatedLegs
        .filter(isTransitLeg)
        .some(
          (l) =>
            l.boardingStopStatus?.category === 'status_unavailable' ||
            l.alightingStopStatus?.category === 'status_unavailable'
        );

      const hasObstacleStairs = updatedLegs.some((l) =>
        l.obstacles.some((o) => /STAIRS|ESCALATOR/i.test(o.type) && !/NONE|LEVEL/i.test(o.type))
      );
      const hasLiftFailure = allDisruptions.some((d) => d.scope === 'step_free_unavailable');
      const stepFreeCompliant = !hasObstacleStairs && !hasLiftFailure;

      const accessibilityNotes: string[] = [];
      if (hasLiftFailure) {
        accessibilityNotes.push('Reported lift or step-free restriction on at least one station.');
      } else if (hasObstacleStairs) {
        accessibilityNotes.push('Includes stairs or escalators at one or more interchanges.');
      } else if (stepFreeRequired) {
        accessibilityNotes.push('Requested step-free accessible routing with no reported lift closures.');
      }

      return {
        ...journey,
        legs: updatedLegs,
        disruptions: allDisruptions,
        isBlocked,
        hasUncertainStops,
        stepFreeCompliant,
        accessibilityNotes,
        freshness,
      };
    })
  );

  return { journeys: enrichedJourneys, freshness };
}

function convertRawJourney(
  raw: RawTflJourney,
  index: number,
  origin: Location,
  destination: Location,
  stepFreeRequired: boolean,
  fetchedAt: string,
  isCached: boolean
): Journey | null {
  const rawLegs = raw.legs || [];
  if (rawLegs.length === 0) return null;

  const legs: JourneyLeg[] = rawLegs.map((rl, legIdx) => {
    const option = rl.routeOptions?.[0];
    const lineId = option?.lineIdentifier?.id || '';
    const mode = fromTflMode(rl.mode?.id, lineId);
    const serviceName =
      mode === 'walking'
        ? 'Walk'
        : option?.lineIdentifier?.name || option?.name || MODE_LABELS[mode] || 'Service';

    const boardStop = mapRawStopToDomain(rl.departurePoint);
    const alightStop = mapRawStopToDomain(rl.arrivalPoint);
    const intermediateStops = (rl.path?.stopPoints || [])
      .map((sp) => mapRawStopToDomain(sp))
      .filter((sp): sp is Stop => Boolean(sp));

    const directions = Array.isArray(option?.directions) ? option.directions : [];
    const direction =
      normalizeDirection(option?.direction) ||
      directions.map((d) => normalizeDirection(d)).find(Boolean) ||
      '';
    const towards =
      directions.find(
        (val) =>
          typeof val === 'string' &&
          val.trim().length > 0 &&
          !normalizeDirection(val) &&
          !/^stop\s/i.test(val)
      ) ||
      boardStop?.towards ||
      '';

    const geometry = normalizeLineString(rl.path?.lineString, [
      boardStop?.coordinates,
      ...intermediateStops.map((s) => s.coordinates),
      alightStop?.coordinates,
    ]);

    const rawDisruptionItems = [
      ...(rl.disruptions || []),
      ...(rl.plannedWorks || []).map((pw) => ({
        description: pw.description,
        category: 'PlannedWork',
      })),
    ];

    const embeddedDisruptions: Disruption[] = [];
    for (const d of rawDisruptionItems) {
      const text =
        d.description ||
        (d as { summary?: string }).summary ||
        (d as { closureText?: string }).closureText ||
        (d as { extraInformation?: string }).extraInformation ||
        '';
      if (!text.trim()) continue;
      const classified = classifyDisruption({
        rawText: text,
        categoryLabel: d.category,
        mode,
        role: 'line',
        stepFreeRequired,
      });
      embeddedDisruptions.push({
        id: `leg-${index}-${legIdx}-emb-${embeddedDisruptions.length}`,
        source: 'journey',
        scope: classified.scope,
        severity: classified.severity,
        blocksLeg: classified.blocksLeg,
        title: `${serviceName}: ${classified.title}`,
        plainExplanation: classified.plainExplanation,
        actionableAdvice: classified.actionableAdvice,
        rawDescription: text,
        mode,
        lineId: lineId || undefined,
        lineName: serviceName,
        isStrike: classified.isStrike,
        isPlannedWork: classified.isPlannedWork,
      });
    }

    if (rl.isDisrupted && embeddedDisruptions.length === 0) {
      embeddedDisruptions.push({
        id: `leg-${index}-${legIdx}-flag`,
        source: 'journey',
        scope: 'operational_with_delays',
        severity: 'warning',
        blocksLeg: false,
        title: `${serviceName}: Disruption reported`,
        plainExplanation: 'TfL reports a live disruption affecting this leg.',
        actionableAdvice: 'Check live arrivals and station displays.',
        rawDescription: 'TfL isDisrupted flag set on leg.',
        mode,
        lineId: lineId || undefined,
        lineName: serviceName,
      });
    }

    const obstacles: ObstacleInfo[] = (rl.obstacles || [])
      .filter((o) => Boolean(o.type))
      .map((o) => ({
        type: String(o.type),
        incline: o.incline,
        stopId: o.stopId !== undefined ? String(o.stopId) : undefined,
        position: o.position,
      }));

    const depIso = rl.departureTime || raw.startDateTime || fetchedAt;
    const arrIso = rl.arrivalTime || raw.arrivalDateTime || fetchedAt;
    const durMins =
      typeof rl.duration === 'number' && rl.duration > 0
        ? rl.duration
        : Math.max(1, Math.round((Date.parse(arrIso) - Date.parse(depIso)) / 60_000) || 1);

    const boardId = normalizeStopId(boardStop) || undefined;
    const alightId = normalizeStopId(alightStop) || undefined;

    return {
      id: `${mode}:${lineId}:${boardId || boardStop?.name || 'start'}:${alightId || alightStop?.name || 'end'}`,
      mode,
      startLocation: {
        id: boardId || origin.id,
        name: boardStop ? formatStopDisplayName(boardStop) : origin.name,
        type: mode === 'public-bus' ? 'bus_stop' : 'station',
        coordinates: boardStop?.coordinates,
      },
      endLocation: {
        id: alightId || destination.id,
        name: alightStop ? formatStopDisplayName(alightStop) : destination.name,
        type: mode === 'public-bus' ? 'bus_stop' : 'station',
        coordinates: alightStop?.coordinates,
      },
      boardingStop: boardStop,
      alightingStop: alightStop,
      boardingStopId: boardId,
      alightingStopId: alightId,
      intermediateStops,
      serviceId: lineId || undefined,
      serviceName,
      lineColour: LINE_COLOURS[lineId.toLowerCase()],
      direction,
      towards: towards || undefined,
      instructionSummary: rl.instruction?.summary || serviceName,
      detailedSteps: (rl.instruction?.steps || [])
        .map((s) => s.description || s.streetName || '')
        .filter(Boolean),
      walkSteps: mode === 'walking' ? parseTflWalkSteps(rl.instruction?.steps) : undefined,
      departureTime: depIso,
      arrivalTime: arrIso,
      scheduledDepartureTime: rl.scheduledDepartureTime,
      scheduledArrivalTime: rl.scheduledArrivalTime,
      estimatedDurationMinutes: durMins,
      distanceMetres: typeof rl.distance === 'number' ? Math.round(rl.distance) : undefined,
      geometry,
      disruptions: embeddedDisruptions,
      obstacles,
      isBlocked: embeddedDisruptions.some((d) => d.blocksLeg),
    };
  });

  const journeyId = legs.map((l) => `${l.id}:${l.direction || 'any'}`).join('|');
  const allCoords = legs.flatMap((l) => l.geometry.coordinates);
  const transitLegs = legs.filter(isTransitLeg);
  const walkingLegs = legs.filter((l) => l.mode === 'walking');
  const walkingDurationMinutes = walkingLegs.reduce((sum, l) => sum + l.estimatedDurationMinutes, 0);
  const walkingDistanceMetres = walkingLegs.reduce((sum, l) => sum + (l.distanceMetres || 0), 0);

  const totalDuration =
    typeof raw.duration === 'number' && raw.duration > 0
      ? raw.duration
      : legs.reduce((sum, l) => sum + l.estimatedDurationMinutes, 0);

  const fare = parseTflFare(raw.fare);

  return {
    id: journeyId,
    origin,
    destination,
    departureTime: raw.startDateTime || legs[0].departureTime,
    estimatedArrivalTime: raw.arrivalDateTime || legs[legs.length - 1].arrivalTime,
    estimatedDurationMinutes: totalDuration,
    walkingDurationMinutes,
    walkingDistanceMetres,
    changesCount: Math.max(0, transitLegs.length - 1),
    legs,
    geometry: { type: 'LineString', coordinates: allCoords },
    disruptions: legs.flatMap((l) => l.disruptions),
    recommendationReasons: [],
    primaryReason: '',
    score: 0,
    isBlocked: legs.some((l) => l.isBlocked),
    hasUncertainStops: false,
    stepFreeCompliant: true,
    accessibilityNotes: [],
    fare,
    freshness: {
      fetchedAt,
      lineStatusCheckedAt: null,
      stopStatusCheckedAt: null,
      isCached,
      isOfflineFallback: false,
      hasIncompleteDisruptionData: false,
    },
  };
}

function normalizeTurnDirection(raw?: string): WalkTurnDirection {
  switch ((raw || '').trim().toUpperCase()) {
    case 'STRAIGHT':
      return 'STRAIGHT';
    case 'LEFT':
      return 'LEFT';
    case 'RIGHT':
      return 'RIGHT';
    case 'SLIGHT_LEFT':
      return 'SLIGHT_LEFT';
    case 'SLIGHT_RIGHT':
      return 'SLIGHT_RIGHT';
    case 'SHARP_LEFT':
      return 'SHARP_LEFT';
    case 'SHARP_RIGHT':
      return 'SHARP_RIGHT';
    case 'UTURN':
    case 'U_TURN':
      return 'UTURN';
    default:
      return 'UNKNOWN';
  }
}

function parseTflWalkSteps(rawSteps?: RawTflInstructionStep[]): WalkTurnStep[] {
  if (!Array.isArray(rawSteps) || rawSteps.length === 0) return [];
  const parsed: WalkTurnStep[] = [];
  for (const s of rawSteps) {
    const distanceMetres =
      typeof s.distance === 'number' && Number.isFinite(s.distance)
        ? Math.max(0, Math.round(s.distance))
        : 0;
    const rawStreet = (s.streetName || '').replace(/\s+/g, ' ').trim();
    const rawHeading = (s.descriptionHeading || '').replace(/\s+/g, ' ').trim();
    const rawDesc = (s.description || '').replace(/\s+/g, ' ').trim();
    const turnDirection = normalizeTurnDirection(s.turnDirection);

    // Filter out tiny internal gate artifacts (e.g. "1 metres" unknown stub) when real street steps exist
    if (distanceMetres <= 2 && turnDirection === 'UNKNOWN' && rawSteps.length > 1) {
      continue;
    }

    const heading =
      rawHeading ||
      (turnDirection === 'LEFT'
        ? 'Turn left'
        : turnDirection === 'RIGHT'
          ? 'Turn right'
          : turnDirection === 'SLIGHT_LEFT'
            ? 'Bear left'
            : turnDirection === 'SLIGHT_RIGHT'
              ? 'Bear right'
              : turnDirection === 'SHARP_LEFT'
                ? 'Sharp left'
                : turnDirection === 'SHARP_RIGHT'
                  ? 'Sharp right'
                  : turnDirection === 'UTURN'
                    ? 'Turn around'
                    : 'Continue');

    const fallbackStreet = rawDesc
      .replace(/^(?:on\s+to|onto|along|towards)\s+/i, '')
      .replace(/,?\s*(?:continue\s+)?for\s+\d+\s+metres?\.?$/i, '')
      .trim();
    const streetName =
      rawStreet ||
      (/^(?:for\s+\d+\s+metres?|\d+\s+metres?)$/i.test(fallbackStreet) ? '' : fallbackStreet);

    const description = (() => {
      if (!streetName) {
        const cleanHeading = heading
          .replace(/\s+(?:along|onto|on to|towards|into|through)$/i, '')
          .trim();
        if (!cleanHeading || /^continue$/i.test(cleanHeading)) {
          return 'Continue straight';
        }
        return cleanHeading;
      }
      if (/^(?:enter|board|exit|leave)\s+/i.test(streetName)) {
        return streetName.charAt(0).toUpperCase() + streetName.slice(1);
      }
      if (heading.toLowerCase().includes(streetName.toLowerCase())) return heading;
      if (/\b(along|onto|on to|towards|into|through)$/i.test(heading)) {
        return `${heading} ${streetName}`;
      }
      return `${heading} onto ${streetName}`;
    })();

    const coords =
      typeof s.latitude === 'number' &&
      typeof s.longitude === 'number' &&
      isValidCoordinates({ lat: s.latitude, lon: s.longitude })
        ? { lat: s.latitude, lon: s.longitude }
        : undefined;

    parsed.push({
      heading,
      streetName,
      description,
      turnDirection,
      distanceMetres,
      cumulativeDistanceMetres:
        typeof s.cumulativeDistance === 'number' && Number.isFinite(s.cumulativeDistance)
          ? Math.round(s.cumulativeDistance)
          : undefined,
      skyDirection:
        typeof s.skyDirection === 'number' && Number.isFinite(s.skyDirection)
          ? Math.round(s.skyDirection)
          : undefined,
      coordinates: coords,
    });
  }
  return parsed;
}

function parseTflFare(rawFare?: RawTflJourneyFare): JourneyFare | undefined {
  if (!rawFare || typeof rawFare.totalCost !== 'number' || !Number.isFinite(rawFare.totalCost) || rawFare.totalCost <= 0) {
    return undefined;
  }
  const totalCostPence = Math.round(rawFare.totalCost);
  const formattedCost = `£${(totalCostPence / 100).toFixed(2)}`;
  const components = Array.isArray(rawFare.fares) ? rawFare.fares : [];
  const primary = components[0];
  const zones = components
    .flatMap((c) => [c.lowZone, c.highZone])
    .filter((z): z is number => typeof z === 'number' && z > 0);
  const peakSum = components.reduce((s, c) => s + (typeof c.peak === 'number' ? c.peak : 0), 0);
  const offPeakSum = components.reduce((s, c) => s + (typeof c.offPeak === 'number' ? c.offPeak : 0), 0);

  return {
    totalCostPence,
    formattedCost,
    chargeLevel: primary?.chargeLevel?.trim() || undefined,
    peakPence: peakSum > 0 ? Math.round(peakSum) : undefined,
    offPeakPence: offPeakSum > 0 ? Math.round(offPeakSum) : undefined,
    lowZone: zones.length > 0 ? Math.min(...zones) : undefined,
    highZone: zones.length > 0 ? Math.max(...zones) : undefined,
    isHopperFare: components.some((c) => Boolean(c.isHopperFare)),
  };
}

function extractApplicableLineDisruptions(params: {
  lineStatus?: RawTflLineStatusItem;
  leg: JourneyLeg;
  boardStop?: Stop;
  alightStop?: Stop;
  stepFreeRequired: boolean;
}): Disruption[] {
  const { lineStatus, leg, boardStop, alightStop, stepFreeRequired } = params;
  if (!lineStatus?.lineStatuses?.length) return [];

  const departMs = Date.parse(leg.departureTime);
  const arriveMs = Date.parse(leg.arrivalTime);

  const allLegStops = [boardStop, ...leg.intermediateStops, alightStop].filter(
    (s): s is Stop => Boolean(s)
  );
  const legStopIds = new Set(
    allLegStops.flatMap((s) =>
      [s.id, s.naptanId, s.stationNaptan, s.icsId]
        .filter((v): v is string => Boolean(v))
        .map((v) => v.toUpperCase())
    )
  );
  const endpointIds = new Set(
    [boardStop, alightStop]
      .filter((s): s is Stop => Boolean(s))
      .flatMap((s) =>
        [s.id, s.naptanId, s.stationNaptan, s.icsId]
          .filter((v): v is string => Boolean(v))
          .map((v) => v.toUpperCase())
      )
  );

  const results: Disruption[] = [];

  for (const st of lineStatus.lineStatuses) {
    // Skip Good Service (severity 10)
    if (st.statusSeverity === 10 || /^Good Service$/i.test(st.statusSeverityDescription || '')) {
      continue;
    }

    // Check validity period overlap
    const periods = st.validityPeriods || [];
    if (
      periods.length > 0 &&
      Number.isFinite(departMs) &&
      Number.isFinite(arriveMs) &&
      !periods.some((p) => {
        const from = p.fromDate ? Date.parse(p.fromDate) : -Infinity;
        const to = p.toDate ? Date.parse(p.toDate) : Infinity;
        return from <= arriveMs && to >= departMs;
      })
    ) {
      continue;
    }

    const affectedStops = st.disruption?.affectedStops || [];
    const affectedRoutes = st.disruption?.affectedRoutes || [];

    // Scope check: if TfL scoped the disruption to specific stops, verify overlap with THIS leg!
    let role: 'boarding' | 'alighting' | 'passthrough' | 'line' = 'line';
    if (affectedStops.length > 0) {
      const matchingAffected = affectedStops.filter((as) => {
        const candidates = [as.id, as.naptanId, as.stationNaptan, as.icsId]
          .filter((v): v is string => Boolean(v))
          .map((v) => v.toUpperCase());
        return candidates.some((c) => legStopIds.has(c));
      });
      if (matchingAffected.length === 0) {
        // Unrelated branch/section of the line! Do NOT penalize or reject this journey (Section 13).
        continue;
      }
      const touchesEndpoint = matchingAffected.some((as) =>
        [as.id, as.naptanId, as.stationNaptan, as.icsId]
          .filter((v): v is string => Boolean(v))
          .some((c) => endpointIds.has(c.toUpperCase()))
      );
      role = touchesEndpoint ? 'boarding' : 'passthrough';
    } else if (affectedRoutes.length > 0 && leg.direction) {
      const dirMatches = affectedRoutes.some(
        (ar) => !ar.direction || normalizeDirection(ar.direction) === leg.direction
      );
      if (!dirMatches) continue;
    }

    const rawText =
      st.reason ||
      st.disruption?.description ||
      st.disruption?.closureText ||
      st.statusSeverityDescription;
    const classified = classifyDisruption({
      rawText,
      severityLabel: st.statusSeverityDescription,
      categoryLabel: st.disruption?.category,
      mode: leg.mode,
      role,
      stepFreeRequired,
    });

    results.push({
      id: `line-${lineStatus.id}-${st.statusSeverity}-${results.length}`,
      source: 'line_status',
      scope: classified.scope,
      severity: classified.severity,
      blocksLeg: classified.blocksLeg,
      title: `${lineStatus.name}: ${classified.title}`,
      plainExplanation: classified.plainExplanation,
      actionableAdvice: classified.actionableAdvice,
      rawDescription: rawText,
      mode: leg.mode,
      lineId: lineStatus.id,
      lineName: lineStatus.name,
      isStrike: classified.isStrike,
      isPlannedWork: classified.isPlannedWork,
    });
  }

  return results;
}

function deduplicateDisruptions(items: Disruption[]): Disruption[] {
  const seen = new Set<string>();
  const out: Disruption[] = [];
  for (const item of items) {
    const sig = `${item.scope}:${item.blocksLeg}:${item.plainExplanation.toLowerCase().slice(0, 90)}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(item);
  }
  return out;
}

/**
 * Replans an active journey from the traveller's practical current position (Section 15 & 39).
 */
export async function replanActiveJourney(
  input: {
    currentJourneyId: string;
    destination: Location;
    preferences: JourneyPreferences;
    currentLegIndex: number;
    phase: JourneyProgress['phase'];
    replanOrigin: Location;
    explicitReason?: RerouteReason;
    lastReroutedAt?: string | null;
  },
  env: TflClientEnv = process.env
): Promise<{
  reroute: RerouteResult | null;
  recommended: Journey | null;
  alternatives: Journey[];
  freshness: DataFreshness;
}> {
  const planned = await planJourneys(
    {
      origin: input.replanOrigin,
      destination: input.destination,
      preferences: { ...input.preferences, departureMode: 'now' },
    },
    env
  );

  const allReturned = [
    ...(planned.recommended ? [planned.recommended] : []),
    ...planned.alternatives,
  ];
  const matchingCurrent =
    allReturned.find((j) => j.id === input.currentJourneyId) || null;

  // Synthesize minimal current journey reference when original ID is no longer in top usable results
  const syntheticPrevious: Journey = matchingCurrent || {
    id: input.currentJourneyId,
    origin: input.replanOrigin,
    destination: input.destination,
    departureTime: new Date().toISOString(),
    estimatedArrivalTime:
      planned.recommended?.estimatedArrivalTime || new Date().toISOString(),
    estimatedDurationMinutes: planned.recommended?.estimatedDurationMinutes || 0,
    walkingDurationMinutes: 0,
    walkingDistanceMetres: 0,
    changesCount: 0,
    legs: [
      {
        id: 'previous-blocked-leg',
        mode: 'public-bus',
        startLocation: input.replanOrigin,
        endLocation: input.destination,
        intermediateStops: [],
        serviceName: 'Previous route',
        instructionSummary: 'Previous planned route',
        detailedSteps: [],
        departureTime: new Date().toISOString(),
        arrivalTime: new Date().toISOString(),
        estimatedDurationMinutes: 0,
        geometry: { type: 'LineString', coordinates: [] },
        disruptions:
          !matchingCurrent && planned.rejectedBlockedCount > 0
            ? [
                {
                  id: 'prev-blocked',
                  source: 'journey',
                  scope: 'line_suspended',
                  severity: 'blocking',
                  blocksLeg: true,
                  title: 'Disruption on previous route',
                  plainExplanation:
                    'Your previously planned route is now affected by a reported closure or suspension.',
                  actionableAdvice: 'Follow the updated route below.',
                  rawDescription: 'Previous route invalidated during active check.',
                },
              ]
            : [],
        obstacles: [],
        isBlocked: !matchingCurrent && planned.rejectedBlockedCount > 0,
      },
    ],
    geometry: { type: 'LineString', coordinates: [] },
    disruptions: [],
    recommendationReasons: [],
    primaryReason: '',
    score: 0,
    isBlocked: !matchingCurrent && planned.rejectedBlockedCount > 0,
    hasUncertainStops: false,
    stepFreeCompliant: true,
    accessibilityNotes: [],
    freshness: planned.freshness,
  };

  const progress: JourneyProgress = {
    currentLegIndex: matchingCurrent ? input.currentLegIndex : 0,
    phase: input.phase,
    completedLegIndices: [],
    startedAt: new Date().toISOString(),
    confirmations: [],
  };

  const reroute = evaluateRerouteDecision({
    currentJourney: syntheticPrevious,
    refreshedCurrent: matchingCurrent,
    bestReplacement: planned.recommended,
    progress,
    explicitReason: input.explicitReason,
    lastReroutedAt: input.lastReroutedAt ?? null,
    suggestedWiderModes: planned.suggestedWiderModes,
  });

  return {
    reroute,
    recommended: planned.recommended,
    alternatives: planned.alternatives,
    freshness: planned.freshness,
  };
}

/**
 * Retrieves normalized stop details + 5-state stop disruption status (GET /api/stops/[id]).
 */
export async function getStopDetails(
  stopId: string,
  env: TflClientEnv = process.env
): Promise<{ stop: Stop; disruptions: Disruption[]; checkedAt: string }> {
  const cleanId = stopId.trim().toUpperCase();
  const [detailRes, disruptionRes] = await Promise.allSettled([
    fetchTflJson<RawTflMatchedStop>(`/StopPoint/${encodeURIComponent(cleanId)}`, CACHE_TTL.STOP_METADATA_SECONDS, {
      env,
    }),
    fetchTflJson<RawTflStopDisruption[]>(
      `/StopPoint/${encodeURIComponent(cleanId)}/Disruption?getFamily=false&includeRouteBlockedStops=true`,
      CACHE_TTL.DISRUPTIONS_SECONDS,
      { env }
    ),
  ]);

  if (detailRes.status !== 'fulfilled') {
    throw detailRes.reason instanceof Error
      ? detailRes.reason
      : new TflApiError('NOT_FOUND', 'Stop details unavailable.', 404);
  }

  const mapped = mapRawStopToDomain(detailRes.value.data);
  if (!mapped) {
    throw new TflApiError('NOT_FOUND', 'Stop not found.', 404);
  }

  const feedOk = disruptionRes.status === 'fulfilled' && Array.isArray(disruptionRes.value.data);
  const checkedAt =
    disruptionRes.status === 'fulfilled' ? disruptionRes.value.fetchedAt : detailRes.value.fetchedAt;

  const evaluated = evaluateStopStatus({
    stop: mapped,
    role: 'boarding',
    leg: {
      mode: mapped.modes[0] || 'public-bus',
      serviceName: mapped.name,
      departureTime: new Date().toISOString(),
      arrivalTime: new Date().toISOString(),
    },
    stopRecordConfirmed: true,
    disruptionFeedConfirmed: feedOk,
    reports: feedOk ? disruptionRes.value.data : [],
    stepFreeRequired: false,
    checkedAt,
  });

  return {
    stop: { ...mapped, status: evaluated.status },
    disruptions: evaluated.disruptions,
    checkedAt,
  };
}

interface RawTflPrediction {
  id?: string;
  naptanId?: string;
  stationName?: string;
  lineId?: string;
  lineName?: string;
  modeName?: string;
  destinationName?: string;
  towards?: string;
  direction?: string;
  platformName?: string;
  vehicleId?: string;
  timeToStation?: number;
  expectedArrival?: string;
  timestamp?: string;
}

/**
 * Retrieves real-time arrival predictions filtered to relevant service & direction (Section 16).
 * Never simulates arrivals; returns empty array with accurate timestamp when no vehicles predicted.
 */
export async function getStopArrivals(
  stopId: string,
  filter: { lineId?: string; direction?: 'inbound' | 'outbound' } = {},
  env: TflClientEnv = process.env
): Promise<{
  arrivals: TransportArrival[];
  checkedAt: string;
  isCached: boolean;
}> {
  const cleanId = stopId.trim();
  const res = await fetchTflJson<RawTflPrediction[]>(
    `/StopPoint/${encodeURIComponent(cleanId)}/Arrivals`,
    CACHE_TTL.ARRIVALS_SECONDS,
    { env, allow404Empty: [] }
  );

  const items = Array.isArray(res.data) ? res.data : [];
  const filtered = items
    .filter((item) => {
      if (!item.expectedArrival || typeof item.timeToStation !== 'number') return false;
      if (filter.lineId && item.lineId?.toLowerCase() !== filter.lineId.toLowerCase()) {
        return false;
      }
      if (
        filter.direction &&
        item.direction &&
        normalizeDirection(item.direction) &&
        normalizeDirection(item.direction) !== filter.direction
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (a.timeToStation || 0) - (b.timeToStation || 0))
    .slice(0, 10)
    .map((item, idx): TransportArrival => ({
      id: `${item.id || idx}-${item.vehicleId || ''}-${item.expectedArrival}`,
      stopId: item.naptanId || cleanId,
      stationName: item.stationName || 'Stop',
      lineId: item.lineId || '',
      lineName: item.lineName || item.lineId || 'Service',
      mode: fromTflMode(item.modeName, item.lineId),
      destinationName: item.destinationName || item.towards || 'Check front of vehicle',
      towards: item.towards || undefined,
      direction: item.direction || undefined,
      platformName: item.platformName || undefined,
      vehicleId: item.vehicleId || undefined,
      timeToStationSeconds: Math.max(0, Math.round(item.timeToStation || 0)),
      expectedArrival: item.expectedArrival!,
      timestamp: item.timestamp || res.fetchedAt,
    }));

  return {
    arrivals: filtered,
    checkedAt: res.fetchedAt,
    isCached: res.isCached,
  };
}

/**
 * Retrieves nearby London stations and bus stops within radius metres of coordinates (GET /api/stops/nearby).
 */
export async function getNearbyStops(
  lat: number,
  lon: number,
  radius = 420,
  env: TflClientEnv = process.env
): Promise<{ stops: NearbyStop[]; fetchedAt: string }> {
  const roundedLat = lat.toFixed(4);
  const roundedLon = lon.toFixed(4);
  const stopTypes = 'NaptanPublicBusCoachTram,NaptanMetroStation,NaptanRailStation';

  const res = await fetchTflJson<{
    stopPoints?: Array<RawTflMatchedStop & { distance?: number }>;
  }>(
    `/StopPoint?lat=${roundedLat}&lon=${roundedLon}&stopTypes=${stopTypes}&radius=${radius}&returnLines=true`,
    60,
    { env, allow404Empty: { stopPoints: [] } }
  );

  const rawList = Array.isArray(res.data?.stopPoints) ? res.data.stopPoints : [];
  const seen = new Set<string>();
  const stops: NearbyStop[] = [];

  for (const raw of rawList) {
    const id = raw.naptanId || raw.id || '';
    const name = raw.commonName || raw.name || '';
    if (!id || !name || seen.has(id)) continue;
    if (typeof raw.lat !== 'number' || typeof raw.lon !== 'number') continue;
    if (!isValidCoordinates({ lat: raw.lat, lon: raw.lon })) continue;

    const modes = (raw.modes || [])
      .map((m) => fromTflMode(m))
      .filter((m, idx, arr) => m !== 'walking' && m !== 'cycle' && arr.indexOf(m) === idx);
    if (modes.length === 0) continue;

    seen.add(id);
    const towardsProp =
      raw.towards ||
      raw.additionalProperties?.find((p) => p.key?.toLowerCase() === 'towards')?.value;
    const lines = (raw.lines || [])
      .map((l) => l.name || l.id || '')
      .filter(Boolean)
      .slice(0, 8);
    const dist =
      typeof raw.distance === 'number' && Number.isFinite(raw.distance)
        ? Math.round(raw.distance)
        : haversineMetres({ lat, lon }, { lat: raw.lat, lon: raw.lon });

    stops.push({
      id,
      name: name.replace(/\s{2,}/g, ' ').trim(),
      stopLetter: raw.stopLetter || undefined,
      towards: towardsProp || undefined,
      distanceMetres: dist,
      coordinates: { lat: raw.lat, lon: raw.lon },
      modes,
      lines,
    });
  }

  stops.sort((a, b) => a.distanceMetres - b.distanceMetres);

  return {
    stops: stops.slice(0, 18),
    fetchedAt: res.fetchedAt,
  };
}

/**
 * Single-roundtrip live stop departure board: stop metadata, 5-state closure health
 * (with verified replacement bus stop if closed), and live upcoming departures (GET /api/stops/[id]/board).
 */
export async function getStopDepartureBoard(
  stopId: string,
  env: TflClientEnv = process.env
): Promise<StopDepartureBoard> {
  const [details, arrivalsRes] = await Promise.all([
    getStopDetails(stopId, env),
    getStopArrivals(stopId, {}, env).catch(() => ({
      arrivals: [] as TransportArrival[],
      checkedAt: new Date().toISOString(),
      isCached: false,
    })),
  ]);

  let stop = details.stop;

  // If this is a closed bus stop with a known bus line, attach a verified same-direction open replacement stop!
  if (
    stop.status?.category === 'reported_closure' &&
    stop.modes.includes('public-bus') &&
    stop.lines.length > 0 &&
    !stop.status.replacementStop
  ) {
    const primaryLine = stop.lines[0];
    const targetId = normalizeStopId(stop);
    try {
      const [outRes, inRes] = await Promise.allSettled([
        fetchTflJson<{ stopPointSequences?: Array<{ stopPoint?: SequenceStopCandidate[] }> }>(
          `/Line/${encodeURIComponent(primaryLine)}/Route/Sequence/outbound`,
          CACHE_TTL.ROUTE_SEQUENCE_SECONDS,
          { env }
        ),
        fetchTflJson<{ stopPointSequences?: Array<{ stopPoint?: SequenceStopCandidate[] }> }>(
          `/Line/${encodeURIComponent(primaryLine)}/Route/Sequence/inbound`,
          CACHE_TTL.ROUTE_SEQUENCE_SECONDS,
          { env }
        ),
      ]);
      const outboundStops =
        outRes.status === 'fulfilled'
          ? (outRes.value.data.stopPointSequences || []).flatMap((seq) => seq.stopPoint || [])
          : [];
      const inboundStops =
        inRes.status === 'fulfilled'
          ? (inRes.value.data.stopPointSequences || []).flatMap((seq) => seq.stopPoint || [])
          : [];

      const inInbound = Boolean(targetId && inboundStops.some((s) => s.id?.toUpperCase() === targetId));
      const inOutbound = Boolean(targetId && outboundStops.some((s) => s.id?.toUpperCase() === targetId));

      const matchedDir: 'inbound' | 'outbound' | null = inInbound
        ? 'inbound'
        : inOutbound
          ? 'outbound'
          : null;
      const matchedStops =
        matchedDir === 'inbound'
          ? inboundStops
          : matchedDir === 'outbound'
            ? outboundStops
            : [];

      if (matchedDir && matchedStops.length > 0) {
        const rep = findVerifiedReplacementBusStop({
          closedStop: stop,
          lineId: primaryLine,
          lineName: primaryLine.toUpperCase(),
          direction: matchedDir,
          sequenceStops: matchedStops,
          closedStopIds: new Set([targetId]),
        });
        if (rep) {
          stop = {
            ...stop,
            status: { ...stop.status, replacementStop: rep },
          };
        }
      }
    } catch {
      // Optional enrichment; keep board responsive
    }
  }

  return {
    stop,
    arrivals: arrivalsRes.arrivals,
    disruptions: details.disruptions,
    checkedAt: arrivalsRes.checkedAt || details.checkedAt,
    isCached: arrivalsRes.isCached,
  };
}

/**
 * Retrieves London network line status & active reported rail/station/bus stop disruptions (Sections 17 & 39).
 */
export async function getNetworkStatusAndDisruptions(
  modeFilter?: TransportMode,
  env: TflClientEnv = process.env
): Promise<{
  lines: TransportLine[];
  disruptions: Disruption[];
  checkedAt: string;
  timezone: string;
}> {
  const railModes = 'tube,elizabeth-line,overground,dlr,tram,national-rail';

  const [railStatusRes, railStopDisruptionsRes, busDisruptionsRes] = await Promise.allSettled([
    fetchTflJson<RawTflLineStatusItem[]>(
      `/Line/Mode/${railModes}/Status?detail=true`,
      CACHE_TTL.LINE_STATUS_SECONDS,
      { env }
    ),
    fetchTflJson<RawTflStopDisruption[]>(
      `/StopPoint/Mode/tube,dlr,overground,elizabeth-line/Disruption`,
      CACHE_TTL.LINE_STATUS_SECONDS,
      { env }
    ),
    !modeFilter || modeFilter === 'public-bus'
      ? fetchTflJson<RawTflStopDisruption[]>(
          `/StopPoint/Mode/bus/Disruption`,
          CACHE_TTL.LINE_STATUS_SECONDS,
          { env }
        )
      : Promise.resolve({ data: [] as RawTflStopDisruption[], fetchedAt: new Date().toISOString(), isCached: false }),
  ]);

  if (railStatusRes.status !== 'fulfilled' && busDisruptionsRes.status !== 'fulfilled') {
    throw railStatusRes.reason instanceof Error
      ? railStatusRes.reason
      : new TflApiError('UPSTREAM_UNAVAILABLE', 'TfL live status is temporarily unavailable.', 502);
  }

  const checkedAt =
    railStatusRes.status === 'fulfilled'
      ? railStatusRes.value.fetchedAt
      : new Date().toISOString();

  const lines: TransportLine[] = [];
  const allDisruptions: Disruption[] = [];

  if (railStatusRes.status === 'fulfilled') {
    for (const rawLine of railStatusRes.value.data || []) {
      if (
        rawLine.modeName?.toLowerCase() === 'national-rail' &&
        !LONDON_NATIONAL_RAIL_IDS.has(rawLine.id.toLowerCase())
      ) {
        continue;
      }
      const mode = fromTflMode(rawLine.modeName, rawLine.id);
      if (modeFilter && mode !== modeFilter) continue;

      const primaryStatus =
        rawLine.lineStatuses?.find((s) => s.statusSeverity !== 10) ||
        rawLine.lineStatuses?.[0];
      const severity = primaryStatus?.statusSeverity ?? 10;
      const statusDesc = primaryStatus?.statusSeverityDescription || 'Good Service';

      const lineDisruptions: Disruption[] = [];
      for (const st of rawLine.lineStatuses || []) {
        if (st.statusSeverity === 10) continue;
        const rawText =
          st.reason || st.disruption?.description || st.statusSeverityDescription;
        const classified = classifyDisruption({
          rawText,
          severityLabel: st.statusSeverityDescription,
          categoryLabel: st.disruption?.category,
          mode,
          role: 'line',
        });
        const d: Disruption = {
          id: `net-line-${rawLine.id}-${st.statusSeverity}-${lineDisruptions.length}`,
          source: 'network',
          scope: classified.scope,
          severity: classified.severity,
          blocksLeg: classified.blocksLeg,
          title: `${rawLine.name}: ${statusDesc}`,
          plainExplanation: classified.plainExplanation,
          actionableAdvice: classified.actionableAdvice,
          rawDescription: rawText,
          mode,
          lineId: rawLine.id,
          lineName: rawLine.name,
          affectedStopIds: (st.disruption?.affectedStops || [])
            .map((s) => (s.naptanId || s.id || '').toUpperCase())
            .filter(Boolean),
          isStrike: classified.isStrike,
          isPlannedWork: classified.isPlannedWork,
        };
        lineDisruptions.push(d);
        allDisruptions.push(d);
      }

      lines.push({
        id: rawLine.id,
        name: rawLine.name,
        mode,
        colour: LINE_COLOURS[rawLine.id.toLowerCase()] || '#38BDF8',
        statusSeverity: severity,
        statusDescription: statusDesc,
        reason: primaryStatus?.reason ? cleanTflText(primaryStatus.reason) : undefined,
        disruptions: lineDisruptions,
      });
    }
  }

  // Station disruptions
  if (railStopDisruptionsRes.status === 'fulfilled') {
    for (const rep of (railStopDisruptionsRes.value.data || []).slice(0, 35)) {
      const mode = fromTflMode(rep.mode);
      if (modeFilter && mode !== modeFilter) continue;
      const rawText = rep.description || rep.closureText || '';
      if (!rawText.trim()) continue;
      const classified = classifyDisruption({
        rawText,
        categoryLabel: `${rep.type || ''} ${rep.appearance || ''}`,
        mode,
        role: 'boarding',
      });
      allDisruptions.push({
        id: `net-station-${rep.atcoCode || rep.commonName}-${allDisruptions.length}`,
        source: 'stop_disruption',
        scope: classified.scope,
        severity: classified.severity,
        blocksLeg: classified.blocksLeg,
        title: `${rep.commonName || 'Station'}: ${classified.title}`,
        plainExplanation: classified.plainExplanation,
        actionableAdvice: classified.actionableAdvice,
        rawDescription: rawText,
        mode,
        stopId: (rep.atcoCode || rep.stationAtcoCode || '').toUpperCase() || undefined,
        stopName: rep.commonName,
        fromDate: rep.fromDate,
        toDate: rep.toDate,
        isStrike: classified.isStrike,
        isPlannedWork: classified.isPlannedWork,
      });
    }
  }

  // Bus stop closures & diversions
  if (busDisruptionsRes.status === 'fulfilled' && (!modeFilter || modeFilter === 'public-bus')) {
    for (const rep of (busDisruptionsRes.value.data || []).slice(0, 40)) {
      const rawText = rep.description || rep.closureText || '';
      if (!rawText.trim()) continue;
      const classified = classifyDisruption({
        rawText,
        categoryLabel: `${rep.type || ''} ${rep.appearance || ''}`,
        mode: 'public-bus',
        role: 'boarding',
      });
      allDisruptions.push({
        id: `net-bus-${rep.atcoCode || rep.commonName}-${allDisruptions.length}`,
        source: 'stop_disruption',
        scope: classified.scope,
        severity: classified.severity,
        blocksLeg: classified.blocksLeg,
        title: `${rep.commonName || 'Bus stop'}: ${classified.title}`,
        plainExplanation: classified.plainExplanation,
        actionableAdvice: classified.actionableAdvice,
        rawDescription: rawText,
        mode: 'public-bus',
        stopId: (rep.atcoCode || '').toUpperCase() || undefined,
        stopName: rep.commonName,
        fromDate: rep.fromDate,
        toDate: rep.toDate,
        isStrike: classified.isStrike,
        isPlannedWork: classified.isPlannedWork,
      });
    }
  }

  return {
    lines,
    disruptions: deduplicateDisruptions(allDisruptions),
    checkedAt,
    timezone: LONDON_TIMEZONE,
  };
}
