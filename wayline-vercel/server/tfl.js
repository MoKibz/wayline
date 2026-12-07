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
    const data = await callTfl('/StopPoint/Search/' + encodeURIComponent(search) + '?maxResults=9&includeHubs=true', env, 180);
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
    const path = '/Journey/JourneyResults/' + encodeURIComponent(from) + '/to/' + encodeURIComponent(to) + '?' + options;
    return json(await callTfl(path, env, 25));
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


