import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import journeys from '../api/journeys.js';
import stopChecks from '../api/stop-checks.js';
import { handleTfL } from '../server/tfl.js';

const source = await readFile(new URL('../web/routing.js',import.meta.url),'utf8');
const context = vm.createContext({ fetch, URLSearchParams });
const logic = vm.runInContext(source + '\n({ demoRoutes,demoBusRoutes,blocked,convert,decorate,eligible,rank,readFeed,stopReport,firstAction });',context);
const from = { id:'origin',name:'King’s Cross St Pancras',lat:51.53,lon:-.125 };
const to = { id:'destination',name:'London Bridge',lat:51.505,lon:-.088 };
const payload = { journeys:[{
  duration:17, arrivalDateTime:'2026-12-07T12:17:00Z', legs:[{
    departureTime:'2026-12-07T12:00:00Z', arrivalTime:'2026-12-07T12:17:00Z',
    mode:{id:'tube'}, routeOptions:[{lineIdentifier:{id:'northern',name:'Northern line'}}],
    departurePoint:from,arrivalPoint:to,path:{lineString:'[[51.53,-0.125],[51.505,-0.088]]'},
  }],
}] };

test('simulation selects the available option and restores Northern line after reset',() => {
  const start = new Date('2026-12-07T12:00:00Z');
  assert.equal(logic.demoRoutes(start,false)[0].id,'northern');
  const changed = logic.demoRoutes(start,true);
  assert.equal(changed[0].id,'green-park');
  assert.equal(changed[0].duration,25);
  assert.equal(logic.blocked(changed.find((item) => item.id === 'northern')),true);
});

test('journey modes are enforced and partial closures apply only at affected stops',() => {
  assert.equal(logic.convert(payload,['public-bus']).length,0);
  const route = logic.convert(payload,['tube'])[0];
  assert.equal(JSON.stringify(route.legs[0].points[0]),'[-0.125,51.53]');
  const closure = (id) => new Map([['northern',{lineStatuses:[{
    statusSeverityDescription:'Part Closure',reason:'Part closure',disruption:{affectedStops:[{id}]},
  }]}]]);
  assert.equal(logic.blocked(logic.decorate(route,closure('elsewhere'))),false);
  assert.equal(logic.blocked(logic.decorate(route,closure(to.id))),true);
  assert.equal(logic.blocked(logic.decorate(logic.decorate(route,closure(to.id)),new Map())),false);
});

test('the Vercel function proxies TfL JSON and the backend sets the key server-side',async (t) => {
  const request = (path) => new Request('https://wayline.invalid' + path);
  assert.equal((await journeys.fetch(request('/api/journeys?from=a&to=b&modes=wrong'))).status,400);
  const fetchMock = t.mock.method(globalThis,'fetch',async (url) => {
    assert.equal(url.hostname,'api.tfl.gov.uk');
    assert.match(url.pathname,/\/Journey\/JourneyResults\/origin\/to\/destination/);
    assert.equal(url.searchParams.get('app_key'),'example-test-value');
    assert.equal(url.searchParams.get('mode'),'tube,public-bus');
    return Response.json(payload);
  });
  const route = await handleTfL(request('/api/journeys?from=origin&to=destination&modes=tube,public-bus'),
    '/api/journeys',{TFL_APP_KEY:'example-test-value'});
  assert.equal(route.status,200);
  assert.equal((await route.json()).journeys[0].duration,17);
  assert.equal(fetchMock.mock.callCount(),1);
});

test('a stop report applies only to the matching stop, service and direction',() => {
  const stop = {id:'490000001A',commonName:'High Street',stopLetter:'A'};
  const report = {atcoCode:stop.id,type:'Closure',description:'Stop closed',concernedLines:[{id:'17',direction:'Outbound'}]};
  const leg = {line:'17',direction:'outbound'};
  assert.equal(logic.stopReport(report,stop,leg).alert.stop,'High Street (Stop A)');
  assert.equal(logic.stopReport(report,{...stop,id:'490000001B'},leg),null);
  assert.equal(logic.stopReport(report,stop,{...leg,line:'20'}),null);
  assert.equal(logic.stopReport(report,stop,{...leg,direction:'inbound'}),null);
  assert.equal(logic.stopReport(report,stop,{...leg,direction:''}).unknown,true);
  assert.equal(logic.firstAction(logic.demoBusRoutes(new Date(),true)[0]),'Walk to Pentonville Road (Stop R)');
});

test('the stop-check function keeps a missing feed distinct from an empty one',async (t) => {
  const upstream = t.mock.method(globalThis,'fetch',async (url) => {
    if (url.pathname.endsWith('/Disruption')) {
      assert.equal(url.searchParams.get('includeRouteBlockedStops'),'true');
      assert.equal(url.searchParams.get('getFamily'),'false');
      return url.pathname.includes('00001A') ? Response.json([]) : new Response(null,{status:503});
    }
    return Response.json({id:url.pathname.split('/').at(-1),stopLetter:'A'});
  });
  const checked = await stopChecks.fetch(new Request('https://wayline.invalid/api/stop-checks?ids=490000001A'));
  const data = await checked.json();
  assert.equal(data.stops[0].stopLetter,'A');
  assert.deepEqual(data.disruptions,[]);
  const unknown = await stopChecks.fetch(new Request('https://wayline.invalid/api/stop-checks?ids=490000002A'));
  assert.equal((await unknown.json()).disruptions,null);
  assert.equal(upstream.mock.callCount(),4);
});

test('the status feed gives the same readable message for empty JSON, HTML and unavailable responses',async () => {
  const responses = [
    new Response('',{headers:{'content-type':'application/json'}}),
    new Response('<html>Unavailable</html>',{headers:{'content-type':'text/html'}}),
    new Response(null,{status:503}),
    Response.json({lines:null}),
  ];
  for (const response of responses) await assert.rejects(logic.readFeed(response,'status'),{
    message:'Live service updates are temporarily unavailable. Try again shortly.',
  });
  assert.deepEqual(await logic.readFeed(Response.json({lines:[]}),'status'),{lines:[]});
});

test('the animated scene visits the correct legs in both directions',async () => {
  const sceneSource = await readFile(new URL('../web/map.js',import.meta.url),'utf8');
  const frameQueue = new Map();
  const click = {};
  let frameId = 0;
  let now = 0;
  const readout = {textContent:''};
  const controls = {};
  const canvasCalls = {};
  const canvas = new Proxy(canvasCalls,{get:(target,key) => target[key] ?? (() => {})});
  canvas.createLinearGradient = () => ({addColorStop() {}});
  const browser = vm.createContext({
    window:{}, devicePixelRatio:1, performance:{now:() => now},
    matchMedia:() => ({matches:false,addEventListener() {}}),
    ResizeObserver:class { observe() {} },
    requestAnimationFrame:(callback) => { frameQueue.set(++frameId,callback); return frameId; },
    cancelAnimationFrame:(id) => frameQueue.delete(id),
    document:{querySelector:(selector) => ({
      '#routeMap':{clientWidth:365,clientHeight:200,getContext:() => canvas},
      '#playbackLeg':readout, '#playerControls':controls,
    })[selector] || {addEventListener:(_,callback) => { click[selector] = callback; }}},
  });
  const step = (currentTime) => {
    now = currentTime;
    const callbacks = [...frameQueue.values()];
    frameQueue.clear();
    callbacks.forEach((callback) => callback(now));
  };
  vm.runInContext(sceneSource,browser);
  browser.window.drawRouteMap({key:'transfer',alternate:[], legs:[
    {mode:'tube',label:'Victoria line',minutes:12}, {mode:'public-bus',label:'Bus 17',minutes:12},
  ]},true);
  step(0);
  assert.equal(readout.textContent,'Victoria line');
  step(4000);
  assert.equal(readout.textContent,'Bus 17');
  click['#reverseRoute']();
  step(4000);
  assert.equal(readout.textContent,'Bus 17');
  step(8000);
  assert.equal(readout.textContent,'Victoria line');
  assert.equal(frameQueue.size,0);
});
