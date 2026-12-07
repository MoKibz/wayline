const modeLabels = { tube:'Tube', 'public-bus':'Bus', 'elizabeth-line':'Elizabeth line', overground:'Overground', dlr:'DLR', tram:'Tram', train:'Rail', walking:'Walk', cycle:'Cycle' };
const lineColours = { northern:'#9caecb', victoria:'#64d3fb', jubilee:'#bacddd', central:'#fb786e', elizabeth:'#bc9ffc', district:'#55cb9b', circle:'#ffd273', piccadilly:'#8ea8ff', overground:'#ffa972' };
const london = 'Europe/London';
const clock = new Intl.DateTimeFormat('en-GB', { timeZone:london, hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone:london, year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const time = (value) => !value ? '—' : /T\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(value) ? value.slice(11,16) : Number.isFinite(Date.parse(value)) ? clock.format(new Date(value)) : '—';
const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const short = (name) => name?.replace(/ (Underground Station|Rail Station|Underground)$/i,'') || 'Stop';
const normal = (name) => short(name).toLowerCase().replace(/[^a-z0-9]/g,'');
const alertsFor = (route) => route?.legs.flatMap((leg) => leg.alerts) ?? [];
const blocked = (route) => alertsFor(route).some((alert) => alert.blocked);
const eligible = (route,modes) => !modes.length || route.legs.every((leg) => modes.includes(leg.mode) ||
  (leg.mode === 'walking' && route.legs.some((item) => item.mode !== 'walking')));
const routeNames = (route) => [...new Set(route.legs.map((leg) => leg.label))].join(' · ');
const changes = (route) => Math.max(0,route.legs.filter(isTransit).length - 1);
function rank(a,b) {
  const usable = Number(blocked(a)) - Number(blocked(b));
  const difference = Date.parse(a.arrive) - Date.parse(b.arrive);
  return usable || (Math.abs(difference) <= 120000 ? changes(a) - changes(b) : 0) || difference || a.duration - b.duration;
}
function isTransit(leg) { return leg.mode !== 'walking' && leg.mode !== 'cycle'; }
const idPattern = /^[a-z0-9-]{5,32}$/i;
const pointId = (point) => [point?.naptanId,point?.individualStopId,point?.id].find((id) => id && idPattern.test(id));
const directionId = (value) => /^(inbound|outbound)$/i.test(value || '') ? value.toLowerCase() : '';
const demoOnly = globalThis.location?.protocol === 'file:' || globalThis.document?.documentElement?.dataset.preview === 'true';

const feedError = {
  journeys:'Journey planning is temporarily unavailable. Try again shortly.',
  stops:'Stop suggestions are temporarily unavailable. You can still enter a stop or postcode.',
  status:'Live service updates are temporarily unavailable. Try again shortly.',
  'stop-checks':'TfL couldn’t confirm the status of your stops.',
  direction:'TfL couldn’t confirm the direction of this service.',
};

async function readFeed(response,endpoint) {
  if (response.status === 429) throw new Error('TfL is busy right now. Try again in a minute.');
  const type = response.headers.get('content-type') || '';
  if (!response.ok || !type.includes('json')) throw new Error(feedError[endpoint]);
  let data;
  try { data = await response.json(); } catch { throw new Error(feedError[endpoint]); }
  const valid = endpoint === 'status' ? Array.isArray(data?.lines) : endpoint === 'stops' ? Array.isArray(data?.matches) :
    endpoint === 'stop-checks' ? Array.isArray(data?.stops) : endpoint === 'direction' ? typeof data?.direction === 'string' :
    Array.isArray(data?.journeys) || data?.fromLocationDisambiguation || data?.toLocationDisambiguation;
  if (!valid) throw new Error(feedError[endpoint]);
  return data;
}

async function api(endpoint, query = {}, signal) {
  if (demoOnly) throw new Error(feedError[endpoint]);
  let response;
  try { response = await fetch('/api/' + endpoint + '?' + new URLSearchParams(query), { signal }); }
  catch { throw new Error(feedError[endpoint]); }
  return readFeed(response,endpoint);
}
function journey(request) {
  return api('journeys', { from:request.from, to:request.to,
    ...(request.preference ? { preference:request.preference } : {}),
    ...(request.modes.length ? { modes:request.modes.join(',') } : {}),
    ...(request.date ? { date:request.date.replace(/-/g,''), time:request.time.replace(':','') } : {}),
  });
}
function getGeometry(leg) {
  try {
    const path = JSON.parse(leg.path?.lineString || '[]');
    const points = (Array.isArray(path) ? path : path.coordinates).map(([a,b]) =>
      Math.abs(a) > 30 && Math.abs(b) < 10 ? [b,a] : [a,b]).filter((pair) => pair.every(Number.isFinite));
    if (points.length) return points;
  } catch {}
  return [leg.departurePoint,leg.arrivalPoint].filter((stop) => Number.isFinite(stop?.lon) && Number.isFinite(stop?.lat))
    .map((stop) => [stop.lon,stop.lat]);
}
function alertFrom(text, severity = '', source = 'journey') {
  if (!text) return null;
  return {
    text, source,
    blocked: /Closure|Suspended|Service Closed/i.test(severity) ||
      (/no (?:service|trains|buses|stopping)|not (?:running|stopping|operating)|suspend|closed|closure|cancelled|not served/i.test(text) &&
      !/reopened|now open|no longer/i.test(text)),
    strike: /strike|industrial action/i.test(text),
  };
}
function convert(data,modes) {
  return (data.journeys || []).map((journey) => {
    const legs = (journey.legs || []).map((leg) => {
      const option = leg.routeOptions?.[0];
      const line = option?.lineIdentifier?.id || '';
      const raw = leg.mode?.id;
      const mode = ['elizabeth','elizabeth-line','tflrail'].includes(line) ? 'elizabeth-line' :
        ({ bus:'public-bus', 'national-rail':'train', bicycle:'cycle' })[raw] || raw || 'walking';
      const label = mode === 'walking' ? 'Walk' : option?.lineIdentifier?.name || option?.name || modeLabels[mode] || 'Transport';
      const origin = leg.departurePoint?.commonName || leg.departurePoint?.name;
      const destination = leg.arrivalPoint?.commonName || leg.arrivalPoint?.name;
      const directions = Array.isArray(option?.directions) ? option.directions : [];
      const alerts = [...(leg.disruptions || []), ...(leg.plannedWorks || [])].map((disruption) =>
        alertFrom(disruption.description || disruption.summary || disruption.closureText || disruption.extraInformation)).filter(Boolean);
      if (leg.isDisrupted && !alerts.length) alerts.push(alertFrom('TfL reports a disruption on this leg.'));
      return {
        mode, label, line, origin, destination, points:getGeometry(leg), alerts, colour:lineColours[line],
        board:leg.departurePoint, alight:leg.arrivalPoint,
        direction:directionId(option?.direction) || directions.map(directionId).find(Boolean) || '',
        towards:directions.find((value) => typeof value === 'string' && value && !directionId(value) && !/^stop\s/i.test(value)) || '',
        steps:(leg.instruction?.steps || []).map((step) => step.description || step.streetName).filter(Boolean),
        stops:[leg.departurePoint,...(leg.path?.stopPoints || []),leg.arrivalPoint],
        depart:leg.departureTime, arrive:leg.arrivalTime, instruction:leg.instruction?.summary || label,
      };
    });
    return { legs, id:legs.map((leg) => [leg.mode,leg.line,pointId(leg.board) || normal(leg.origin),pointId(leg.alight) || normal(leg.destination),leg.direction].join(':')).join('|'),
      duration:Number(journey.duration) || 0, depart:journey.startDateTime, arrive:journey.arrivalDateTime };
  }).filter((route) => route.legs.length && eligible(route,modes));
}
function affectsLeg(status,leg) {
  const periods = status.validityPeriods || [];
  const depart = Date.parse(leg.depart);
  const arrive = Date.parse(leg.arrive);
  if (periods.length && Number.isFinite(depart) && Number.isFinite(arrive) &&
      !periods.some((period) => Date.parse(period.fromDate) <= arrive && Date.parse(period.toDate) >= depart)) return false;
  const disruption = status.disruption;
  const affected = disruption?.affectedStops || [];
  const directionalRoutes = disruption?.affectedRoutes || [];
  const legIds = new Set(leg.stops.flatMap((stop) => [stop?.id,stop?.naptanId,stop?.stationNaptan,stop?.icsId].filter(Boolean)));
  const legNames = new Set(leg.stops.map((stop) => stop?.name || stop?.commonName).filter(Boolean).map(normal));
  const overlaps = affected.some((stop) => legIds.has(stop.id) || legIds.has(stop.naptanId) ||
    ((stop.commonName || stop.name) && legNames.has(normal(stop.commonName || stop.name))));
  const severity = status.statusSeverityDescription || '';
  if (/^(Service Closed|Suspended)$/i.test(severity) && !affected.length && !directionalRoutes.length) return true;
  if (affected.length || directionalRoutes.length) return overlaps;
  return /^(Severe Delays|Minor Delays|Reduced Service|Bus Service Disruption)$/i.test(severity);
}
function decorate(route, statuses) {
  return { ...route, legs:route.legs.map((leg) => {
    const alerts = leg.alerts.filter((alert) => alert.source !== 'status');
    for (const status of statuses.get(leg.line)?.lineStatuses || []) {
      if (!affectsLeg(status,leg)) continue;
      const alert = alertFrom(status.reason || status.disruption?.description || status.statusSeverityDescription,
        status.statusSeverityDescription,'status');
      if (alert && !alerts.some((item) => item.text === alert.text && item.blocked === alert.blocked)) alerts.push(alert);
    }
    return { ...leg,alerts };
  }) };
}

function stopReport(report,stop,leg,when) {
  const id = pointId(stop)?.toUpperCase();
  const exact = report.atcoCode?.toUpperCase();
  if (!id || id !== (exact || report.stationAtcoCode?.toUpperCase())) return null;
  const expected = Date.parse(when);
  if (Number.isFinite(expected) && (Date.parse(report.fromDate) > expected || Date.parse(report.toDate) < expected)) return null;
  const concerned = report.concernedLines || [];
  const services = concerned.filter((item) => item.id?.toLowerCase() === leg.line.toLowerCase());
  if (concerned.length && !services.length) return leg.line ? null : { unknown:true };
  const scoped = services.length && services.every((item) => directionId(item.direction));
  const kind = [report.type,report.appearance,report.closureText].filter(Boolean).join(' ');
  const text = report.closureText || report.description || report.additionalInformation || 'TfL reports a disruption at this stop.';
  const alert = alertFrom(text,kind,'stop');
  if (/non[ -]?stop|skip|bypass|out[ -]of[ -]service|fully[ -]?closed|stop[ -]?closed/i.test(kind + ' ' + text)) alert.blocked = true;
  if (scoped && !leg.direction) return { unknown:true, needsDirection:Boolean(alert.blocked) };
  if (scoped && !services.some((item) => directionId(item.direction) === leg.direction)) return null;
  return { alert:{...alert,stop:stopName(stop),stopId:id} };
}

function stopName(stop) {
  const name = short(stop?.commonName || stop?.name);
  const letter = stop?.stopLetter || /^Stop\s+([A-Za-z0-9 -]+)$/i.exec(stop?.indicator || stop?.platformName || '')?.[1];
  return letter && !name.toLowerCase().includes(('Stop ' + letter).toLowerCase()) ? name + ' (Stop ' + letter + ')' : name;
}

async function checkStops(routes) {
  const ids = [...new Set(routes.flatMap((route) => route.legs.filter(isTransit)
    .flatMap((leg) => [pointId(leg.board),pointId(leg.alight)])).filter(Boolean))];
  const batches = [];
  for (let i = 0; i < ids.length; i += 20) batches.push(ids.slice(i,i + 20));
  const records = new Map(), reports = new Map(), confirmed = new Set();
  const results = await Promise.allSettled(batches.map((batch) => api('stop-checks',{ids:batch.join(',')})));
  results.forEach((result,index) => {
    if (result.status !== 'fulfilled') return;
    const {stops,disruptions} = result.value;
    for (const stop of stops) if (pointId(stop)) records.set(pointId(stop).toUpperCase(),stop);
    if (!Array.isArray(disruptions)) return;
    for (const id of batches[index]) confirmed.add(id.toUpperCase());
    for (const report of disruptions) {
      const id = (report.atcoCode || report.stationAtcoCode || '').toUpperCase();
      if (!reports.has(id)) reports.set(id,[]);
      reports.get(id).push(report);
    }
  });
  const directions = new Map();
  return Promise.all(routes.map(async (route) => ({ ...route, legs:await Promise.all(route.legs.map(async (leg) => {
    if (!isTransit(leg)) return leg;
    const endpoints = [[leg.board,leg.depart],[leg.alight,leg.arrive]].map(([point,when]) => {
      const id = pointId(point)?.toUpperCase();
      return { id, stop:records.get(id) || point, when };
    });
    const [board,alight] = endpoints;
    const matches = (service) => endpoints.flatMap(({id,stop,when}) => (reports.get(id) || [])
      .map((report) => stopReport(report,stop,service,when)).filter(Boolean));
    let items = matches(leg), direction = leg.direction;
    if (!direction && board.id && alight.id && leg.line && items.some((item) => item.needsDirection)) {
      const key = [board.id,alight.id,leg.line].join(':');
      if (!directions.has(key)) directions.set(key,api('direction',{from:board.id,to:alight.id,line:leg.line})
        .then((data) => directionId(data.direction),() => ''));
      direction = await directions.get(key);
      items = matches({...leg,direction});
    }
    const stopUnknown = endpoints.some(({id}) => !confirmed.has(id) || !records.has(id)) || items.some((item) => item.unknown) ||
      (leg.mode === 'public-bus' && (!leg.line || !board.stop?.lines?.some((service) => service.id?.toLowerCase() === leg.line.toLowerCase())));
    return {...leg,board:board.stop,alight:alight.stop,direction,stopUnknown,
      alerts:[...leg.alerts.filter((alert) => alert.source !== 'stop' || !confirmed.has(alert.stopId)),...items.flatMap((item) => item.alert ? [item.alert] : [])]};
  })) })));
}

function firstAction(route) {
  const leg = route?.legs?.[0];
  if (!leg) return '';
  if (leg.mode === 'public-bus' && leg.board) {
    const towards = leg.towards && !/^(towards|to)\s/i.test(leg.towards) ? ' towards ' + leg.towards : leg.towards ? ' ' + leg.towards : '';
    return 'Go to ' + stopName(leg.board) + ' for ' + (leg.line ? 'bus ' + leg.line.toUpperCase() : leg.label) + towards;
  }
  const next = route.legs[1];
  if (leg.mode === 'walking' && next?.board) return 'Walk to ' + stopName(next.board);
  return leg.instruction;
}
async function checkStatuses(routes,date) {
  const lineIds = [...new Set(routes.flatMap((route) => route.legs.map((leg) => leg.line))
    .filter((line) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(line)))].slice(0,20);
  if (!lineIds.length) return { lines:new Map(), checkedAt:null, failed:false };
  try {
    const response = await api('status',{ lines:lineIds.join(','), ...(date ? {date} : {}) });
    return { lines:new Map(response.lines.map((line) => [line.id,line])), checkedAt:response.checkedAt, failed:false };
  } catch { return { lines:new Map(), checkedAt:null, failed:true }; }
}
async function getOptions(raw,request,previous) {
  const fresh = convert(raw,request.modes);
  const candidates = previous ? [...fresh,previous] : fresh;
  const [status,checked] = await Promise.all([checkStatuses(candidates,request.date),checkStops(candidates)]);
  let routes = checked.slice(0,fresh.length).map((route) => decorate(route,status.lines)).sort(rank);
  const selected = previous && (routes.find((route) => route.id === previous.id) || decorate(checked.at(-1),status.lines));
  const affectedMode = (selected || routes[0])?.legs.find((leg) => leg.alerts.length)?.mode;
  const hasAlternative = routes.some((route) => !blocked(route) && !alertsFor(route).length && route.id !== selected?.id);
  if (affectedMode && !hasAlternative) {
    const otherModes = (request.modes.length ? request.modes : Object.keys(modeLabels)).filter((mode) => mode !== affectedMode);
    const alternativeRequest = otherModes.length && (request.modes.includes('walking') || otherModes.some((mode) => mode !== 'walking'))
      ? { ...request,modes:otherModes } : { ...request,preference:'fewer-changes' };
    try {
      const alternatives = convert(await journey(alternativeRequest),alternativeRequest.modes).filter((route) => eligible(route,request.modes));
      const [extraStatus,extraChecked] = await Promise.all([checkStatuses(alternatives,request.date),checkStops(alternatives)]);
      const additional = extraChecked.map((route) => decorate(route,extraStatus.lines));
      const combined = new Map(routes.map((route) => [route.id,route]));
      for (const route of additional) if (!combined.has(route.id)) combined.set(route.id,route);
      routes = [...combined.values()].sort(rank);
      status.failed ||= extraStatus.failed;
    } catch { /* Existing journey options are still available. */ }
  }
  return { routes,status,selected };
}
const demoPoints = {
  kings:[-.1246,51.5307], angel:[-.1054,51.5322], old:[-.0877,51.5257], moorgate:[-.0885,51.5186],
  bank:[-.0885,51.5134], bridge:[-.0876,51.5054], green:[-.1428,51.5067], waterloo:[-.1131,51.5033],
  euston:[-.1336,51.5282], holborn:[-.119,51.5175], aldwych:[-.117,51.5124],
};
function demoRoutes(start = new Date(),disruption = false) {
  const at = (mins) => new Date(start.getTime() + mins * 60000).toISOString();
  const kings = 'King’s Cross St Pancras';
  const bridge = 'London Bridge';
  const leg = (mode,line,label,origin,destination,path,depart,arrive) => ({
    mode,line,label,origin,destination,points:path.map((id) => demoPoints[id]), alerts:[],
    depart:at(depart),arrive:at(arrive),colour:lineColours[line],
    instruction:mode === 'public-bus' ? 'Take bus 17 towards London Bridge' : 'Take the ' + label + ' to ' + destination,
  });
  const northern = leg('tube','northern','Northern line',kings,bridge,['kings','angel','old','moorgate','bank','bridge'],0,17);
  if (disruption) northern.alerts.push(alertFrom('Simulated Northern line closure between King’s Cross St Pancras and London Bridge.'));
  return [
    { id:'northern',legs:[northern],duration:17,arrive:at(17) },
    { id:'green-park',legs:[
      leg('tube','victoria','Victoria line',kings,'Green Park',['kings','euston','green'],0,10),
      leg('tube','jubilee','Jubilee line','Green Park',bridge,['green','waterloo','bridge'],13,25),
    ],duration:25,arrive:at(25) },
    { id:'bus',legs:[leg('public-bus','17','Bus 17',kings,bridge,['kings','holborn','aldwych','bank','bridge'],0,32)],duration:32,arrive:at(32) },
  ].sort(rank);
}

function demoBusRoutes(start,disruption = false) {
  const original = demoRoutes(start).find((route) => route.id === 'bus');
  const leg = original.legs[0];
  const first = { commonName:leg.origin,stopLetter:'K' };
  const replacement = { commonName:'Pentonville Road',stopLetter:'R' };
  const at = (mins) => new Date(start.getTime() + mins * 60000).toISOString();
  leg.board = first;
  if (disruption) leg.alerts.push({...alertFrom('A simulated closure affects ' + stopName(first)),stop:stopName(first)});
  const revised = {id:'bus-replacement',duration:36,arrive:at(36),legs:[
    {mode:'walking',line:'',label:'Walk',origin:leg.origin,destination:replacement.commonName,depart:at(0),arrive:at(5),
      points:[demoPoints.kings,[-.118,51.532]],alerts:[],instruction:'Walk along Pentonville Road to Stop R'},
    {...leg,origin:replacement.commonName,board:replacement,depart:at(5),arrive:at(36),alerts:[]},
  ]};
  return [original,revised].sort(rank);
}
