const upstream = 'https://api.tfl.gov.uk';
const journeyModes = new Set(['tube', 'public-bus', 'elizabeth-line', 'overground', 'dlr', 'tram', 'train', 'walking', 'cycle']);
const railStatusModes = 'tube,elizabeth-line,overground,dlr,tram';
const cache = new Map();
const pending = new Map();

function json(value, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

class FeedError extends Error {
  constructor(status) {
    super('TfL request failed');
    this.status = status;
  }
}

async function callTfl(path, env, seconds) {
  const item = cache.get(path);
  if (item?.expires > Date.now()) return item.data;
  if (pending.has(path)) return pending.get(path);
  const task = (async () => {
    const url = new URL(path, upstream);
    if (env.TFL_APP_KEY) url.searchParams.set('app_key', env.TFL_APP_KEY);
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8500),
    });

    let data;
    try { data = await response.json(); } catch { throw new FeedError(response.status); }
    if (!response.ok && response.status !== 300) {
      if (response.status === 404 && path.startsWith('/Journey/')) return { journeys: [] };
      throw new FeedError(response.status);
    }
    if (cache.size >= 120) cache.delete(cache.keys().next().value);
    cache.set(path, { data, expires: Date.now() + seconds * 1000 });
    return data;
  })();
  pending.set(path, task);
  try { return await task; } finally { pending.delete(path); }
}

function list(query, key, valid, max) {
  const raw = query.get(key);
  if (!raw) return [];
  const values = [...new Set(raw.split(','))];
  return values.length <= max && values.every(valid) ? values : null;
}

const hubId = /^HUB[A-Z0-9]{3,12}$/i;

function stopSearch(text, env) {
  const name = text.replace(/[‘’]/g, "'");
  return callTfl('/StopPoint/Search/' + encodeURIComponent(name) + '?maxResults=9&includeHubs=true', env, 180);
}

function coordinates(stop) {
  const { lat, lon } = stop || {};
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return lat.toFixed(6) + ',' + lon.toFixed(6);
}

async function journeyEndpoint(value, env, match) {
  if (!hubId.test(value)) return { value };
  let stop = match;
  if (!coordinates(stop)) {
    let data;
    try { data = await callTfl('/StopPoint/' + value.toUpperCase(), env, 900); }
    catch (error) {
      if (error instanceof FeedError && error.status === 404) return null;
      throw error;
    }
    const stops = Array.isArray(data) ? data : [data];
    stop = stops.find((item) => [item?.id, item?.naptanId].some((id) => id?.toUpperCase() === value.toUpperCase()));
  }
  const location = coordinates(stop);
  return location ? { value:location, name:stop.commonName || stop.name } : null;
}

function stationName(value) {
  return value.toLowerCase().replace(/['’‘]/g,'').replace(/&/g,' and ')
    .replace(/\s+(?:(?:underground|railway|rail|overground)\s+)?station$/,'').replace(/\s+/g,' ').trim();
}

async function findTypedStop(text, env) {
  // Postcodes, coordinates and stop IDs can go directly to the journey planner.
  if (text.length > 70 || /\d/.test(text)) return null;
  const search = await stopSearch(text, env);
  const exact = (search.matches || []).filter((stop) => stop.id && stop.name && stationName(stop.name) === stationName(text));
  const hubs = exact.filter((stop) => hubId.test(stop.id));
  const unique = new Map((hubs.length ? hubs : exact).map((stop) => [stop.id,stop]));
  if (unique.size !== 1) return null;
  const match = unique.values().next().value;
  return journeyEndpoint(match.id,env,match);
}

function fetchJourney(origin, destination, parameters, env) {
  const options = new URLSearchParams(parameters);
  if (origin.name) options.set('fromName',origin.name);
  if (destination.name) options.set('toName',destination.name);
  const path = '/Journey/JourneyResults/' + encodeURIComponent(origin.value) + '/to/' + encodeURIComponent(destination.value) + '?' + options;
  return callTfl(path,env,25);
}

async function api(url, env) {
  const query = url.searchParams;
  if (url.pathname === '/api/stop-checks') {
    const ids = list(query, 'ids', (id) => /^[a-z0-9-]{5,32}$/i.test(id), 20);
    if (!ids?.length) return json({ error: 'Choose one or more valid stop IDs.' }, 400);
    const base = '/StopPoint/' + ids.sort().join(',');
    const [details, reports] = await Promise.allSettled([
      callTfl(base, env, 900),
      callTfl(base + '/Disruption?getFamily=false&includeRouteBlockedStops=true', env, 25),
    ]);
    const data = details.status === 'fulfilled' ? details.value : [];
    const stops = Array.isArray(data) ? data : data?.id || data?.naptanId ? [data] : [];
    const disruptions = reports.status === 'fulfilled' && Array.isArray(reports.value) ? reports.value : null;
    return json({ stops, disruptions });
  }

  if (url.pathname === '/api/direction') {
    const from = query.get('from') || '', to = query.get('to') || '', line = query.get('line') || '';
    if (![from,to].every((id) => /^[a-z0-9-]{5,32}$/i.test(id)) || !/^[a-z0-9-]{1,40}$/i.test(line)) return json({ error: 'Invalid stop or service.' }, 400);
    const direction = await callTfl('/StopPoint/' + from + '/DirectionTo/' + to + '?lineId=' + line, env, 900);
    return json({ direction });
  }

  if (url.pathname === '/api/stops') {
    const search = (query.get('q') ?? '').trim();
    if (search.length < 2 || search.length > 70) return json({ matches: [] });
    const data = await stopSearch(search, env);
    const available = data.matches ?? [];
    const seen = new Set();
    const matches = available.filter((stop) => {
      if (!stop.id || !stop.name || seen.has(stop.name)) return false;
      seen.add(stop.name);
      return true;
    }).slice(0, 7).map(({ id, name, modes }) => ({ id, name, modes }));
    return json({ matches });
  }

  if (url.pathname === '/api/status') {
    const lines = list(query, 'lines', (line) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(line), 20);
    const date = query.get('date');
    if (!lines || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) return json({ error: 'Invalid line or date.' }, 400);
    let path;
    if (lines.length) path = '/Line/' + lines.join(',') + '/Status' + (date ? '/' + date + '/to/' + date : '');
    else path = '/Line/Mode/' + railStatusModes + '/Status';
    const data = await callTfl(path + '?detail=' + Boolean(lines.length), env, 40);
    return json({ lines: data, checkedAt: new Date().toISOString() });
  }

  if (url.pathname === '/api/journeys') {
    const from = (query.get('from') ?? '').trim();
    const to = (query.get('to') ?? '').trim();
    const date = query.get('date');
    const time = query.get('time');
    const modes = list(query, 'modes', (mode) => journeyModes.has(mode), journeyModes.size);
    if (!from || !to || from.length > 100 || to.length > 100 || !modes ||
        (date && !/^\d{8}$/.test(date)) || (time && !/^([01]\d|2[0-3])[0-5]\d$/.test(time))) {
      return json({ error: 'Enter valid journey details.' }, 400);
    }
    const preference = query.get('preference') === 'fewer-changes' ? 'LeastInterchange' : 'LeastTime';
    const options = new URLSearchParams({ journeyPreference: preference });
    if (date && time) {
      options.set('date', date);
      options.set('time', time);
      options.set('timeIs', 'Departing');
    }
    if (modes.length) {
      const plannerModes = new Set(modes.flatMap((mode) => mode === 'elizabeth-line' ? ['elizabeth-line', 'train'] : [mode]));
      options.set('mode', [...plannerModes].join(','));
    }
    const [origin,destination] = await Promise.all([journeyEndpoint(from,env),journeyEndpoint(to,env)]);
    if (!origin || !destination) {
      const field = !origin ? 'starting point' : 'destination';
      return json({ journeys:[], placeError:'TfL couldn’t locate that ' + field + '. Try choosing a specific station or entering its postcode.' });
    }

    const result = await fetchJourney(origin,destination,options,env);
    if (result.journeys?.length) return json(result);
    const [fromMatch,toMatch] = await Promise.allSettled([
      result.fromLocationDisambiguation && !hubId.test(from) ? findTypedStop(from,env) : null,
      result.toLocationDisambiguation && !hubId.test(to) ? findTypedStop(to,env) : null,
    ]);
    const retryOrigin = (fromMatch.status === 'fulfilled' && fromMatch.value) || origin;
    const retryDestination = (toMatch.status === 'fulfilled' && toMatch.value) || destination;
    if (retryOrigin.value === origin.value && retryDestination.value === destination.value) return json(result);
    return json(await fetchJourney(retryOrigin,retryDestination,options,env));
  }

  return json({ error: 'Unknown endpoint.' }, 404);
}

export async function handleTfL(request, endpoint, env = process.env) {
  const url = new URL(request.url);
  if (endpoint) url.pathname = endpoint;
  if (request.method !== 'GET') return json({ error: 'Method unavailable.' }, 405);
  try { return await api(url, env); }
  catch (error) {
    return json({ error:error.status === 429
      ? 'TfL is receiving too many requests. Try again in a minute.'
      : 'TfL data is temporarily unavailable. Please try again shortly.' }, error.status === 429 ? 429 : 502);
  }
}


