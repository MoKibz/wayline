function render(animate = false) {
  const { route,request } = state;
  const body = $('#journeyBody');
  const summary = $('#routeSummary');
  const open = body.querySelector('.legs')?.open;
  const choicesOpen = body.querySelector('.alternatives')?.open;
  const progressOpen = body.querySelector('.progress') && !body.querySelector('.progress').hidden;
  const progressValue = body.querySelector('#current-stop')?.value || '';
  const tag = $('#journeyTag');
  tag.className = 'pill';
  tag.hidden = !request;
  summary.innerHTML = '';
  $('#scene').hidden = Boolean(request && !route);
  if (!request) {
    $('#journey-title').textContent = 'Your journey in motion';
    $('#mapSource').textContent = 'Sample trip';
    body.innerHTML = '<div class="initial-result"><p class="muted">See how Wayline gets you around a closure.</p>' +
      '<button type="button" class="secondary" data-action="demo">Load example</button></div>';
  } else {
    const available = route && !blocked(route);
    $('#journey-title').textContent = state.demo ? 'Example journey' : available ? 'Recommended route' : 'Your journey';
    $('#mapSource').textContent = state.demo ? 'King’s Cross to London Bridge' : 'London journey planner';
    tag.textContent = state.demo ? 'Simulation' : request.date ? 'Planned' : state.active ? 'Journey started' : 'Ready to start';
    if (state.active && !state.demo) tag.classList.add('monitor');

    const banner = state.error ? '<div class="message alert">' + safe(state.error) + '</div>' :
      state.incomplete ? '<p class="muted">Live TfL updates are temporarily unavailable.</p>' : '';
    const wider = state.wider ? '<button type="button" class="secondary" data-action="widen">Allow ' +
      safe(state.wider.extra.map((mode) => modeLabels[mode]).join(' + ')) + '</button>' : '';
    if (!route) {
      body.innerHTML = banner + '<div class="message"><strong>No route found</strong>Try changing your departure time or transport choices.</div>' +
        '<div class="journey-actions">' + wider + '</div>';
    } else {
      const alert = alertsFor(route)[0];
      const alternatives = state.routes.map((item,index) => ({item,index}))
        .filter(({item}) => item !== route && !blocked(item)).slice(0,4);
      const routeOptions = alternatives.length ? '<details class="alternatives" ' + (choicesOpen ? 'open' : '') +
        '><summary>See alternatives</summary><div class="route-options">' +
        alternatives.map(({item,index}) => '<button type="button" class="route-option" data-route="' + index + '"><span>' +
          safe(routeNames(item)) + '</span><span>' + item.duration + ' min</span></button>').join('') + '</div></details>' : '';
      summary.innerHTML = '<div class="route-overview"><span class="big-time">' + route.duration + '<small>min</small></span><span class="eta">' +
        (available ? 'Arrive ' : 'Original arrival ') + time(route.arrive) + '</span></div>';
      body.innerHTML = banner +
        (state.change && available ? '<div class="message success"><strong>Route updated</strong>' +
          safe(state.change.reason.replace(/[.!?]+$/,'')) + ', so ' + safe(firstAction(route).replace(/^./,(letter) => letter.toLowerCase()).replace(/[.!?]+$/,'')) + '.</div>' : '') +
        (state.warning ? '<div class="message alert">' + safe(state.warning) + '</div>' : '') +
        (alert ? '<div class="message alert"><strong>' + (alert.strike ? 'Strike disruption' : blocked(route) ? 'Route affected by a closure' : 'Delay on this journey') +
          '</strong>' + safe(alert.text) + '</div>' : '') +
        (available && !state.change ? '<p class="next-step"><small>' + (state.active ? 'Go here next' : 'Start here') + '</small>' + safe(firstAction(route)) + '</p>' : '') +
        (route.legs.some((leg) => leg.stopUnknown) ? '<p class="muted">TfL couldn’t confirm every stop on this route.</p>' : '') +
        '<div class="journey-actions">' + (available && !state.active && !request.date ? '<button class="primary" type="button" data-action="start">Start journey</button>' : '') +
        (state.active && !state.demo ? '<button class="quiet" type="button" data-action="progress">Update my stop</button>' +
          '<button class="quiet" type="button" data-action="locate">' + (state.useLocation ? 'Stop using location' : 'Use live location') + '</button>' +
          '<button class="quiet" type="button" data-action="end">End journey</button>' : '') +
        (state.demo && state.active ? '<button class="secondary ' + (state.demoHit ? '' : 'danger') +
          '" type="button" data-action="disrupt">' + (state.demoHit ? 'Reset example' : 'Simulate a closure') + '</button>' : '') + wider + '</div>' +
        '<details class="legs" ' + (open ? 'open' : '') + '><summary>Journey steps</summary><ol>' +
        route.legs.map((leg) => '<li><strong>' + safe(leg.instruction) + '</strong><p>' + time(leg.depart) + ' · ' +
          safe(leg.board ? stopName(leg.board) : short(leg.origin)) + '</p><p>' + time(leg.arrive) + ' · ' + safe(leg.alight ? stopName(leg.alight) : short(leg.destination)) + '</p>' +
          (leg.steps?.length ? '<ul>' + leg.steps.map((step) => '<li>' + safe(step) + '</li>').join('') + '</ul>' : '') +
          leg.alerts.map((item) => '<p>' + safe(item.text) + '</p>').join('') + '</li>').join('') + '</ol></details>' + routeOptions +
        (!state.demo && state.active ? '<form class="progress" ' + (progressOpen ? '' : 'hidden') + '>' +
          '<label for="current-stop">Current stop or postcode</label><div class="stop-field"><input id="current-stop" role="combobox" ' +
          'aria-controls="progress-list" aria-autocomplete="list" aria-expanded="false" autocomplete="off" maxlength="100" required>' +
          '<ul id="progress-list" class="suggestions" role="listbox" aria-label="Matching stops" hidden></ul></div>' +
          '<button class="secondary" type="submit">Update starting point</button></form>' : '');
    }
  }
  const progress = body.querySelector('.progress');
  if (progress) {
    let selected;
    const input = $('#current-stop');
    input.value = progressValue;
    autocomplete(input,$('#progress-list'),(value) => { selected = value; });
    progress.addEventListener('submit',async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      progress.hidden = true;
      const nextRequest = { ...request,from:selected?.id || name,fromName:name };
      await plan(nextRequest,{active:true,anchor:{id:nextRequest.from,name}});
      if (state.request === nextRequest) {
        $('#routeAnnouncement').textContent = 'Journey replanned from ' + name;
      }
    });
  }

  const mapRoute = route ?? (!request ? demoRoutes()[0] : null);
  const origin = mapRoute?.legs[0]?.origin || request?.fromName || 'King’s Cross St Pancras';
  const destination = mapRoute?.legs.at(-1)?.destination || request?.toName || 'London Bridge';
  $('#mapOrigin').textContent = short(origin);
  $('#mapDestination').textContent = short(destination);
  const replacement = route?.legs.find((leg) => isTransit(leg) && leg.board)?.board;
  $('#stopChange').hidden = !state.change?.stop || !replacement || blocked(route);
  $('#stopChange').innerHTML = $('#stopChange').hidden ? '' : '<span>Closed · ' + safe(state.change.stop) + '</span><span>Go to · ' + safe(stopName(replacement)) + '</span>';
  const mapLeg = (leg) => ({
    mode:leg.mode,label:leg.label,affected:leg.alerts.length > 0,
    minutes:Math.max(0,(Date.parse(leg.arrive) - Date.parse(leg.depart)) / 60000),
  });
  window.drawRouteMap({ key:mapRoute?.id,
    legs:mapRoute?.legs.map(mapLeg) ?? [],alternate:state.old?.legs.map(mapLeg) ?? [],rerouted:Boolean(state.change) },animate);
  if (animate) {
    body.classList.remove('fade-in');
    void body.offsetWidth;
    body.classList.add('fade-in');
  }
}

function loadDemo(moveFocus = true) {
  state.version++;
  loading(false);
  formError();
  $('#choices').hidden = true;
  $('#from').value = 'King’s Cross St Pancras';
  $('#to').value = 'London Bridge';
  stops.from = null;
  stops.to = null;
  form.elements.when.value = 'now';
  form.dispatchEvent(new Event('change'));
  const start = new Date();
  const bus = modes.length === 1 && modes[0] === 'public-bus';
  const routes = bus ? demoBusRoutes(start) : demoRoutes(start);
  Object.assign(state,{ demo:true,demoHit:false,demoTime:start,routes,route:routes[0],
    request:{fromName:$('#from').value,toName:$('#to').value,modes:[]},old:null,change:null,
    warning:'',error:'',checkedAt:null,incomplete:false,wider:null,active:false,useLocation:false,anchor:null,demoBus:bus });
  render(true);
  if (moveFocus) revealJourney();
}
function revealJourney() {
  $('#journey').focus({preventScroll:true});
  $('#journey').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
}

$('#demoNav').addEventListener('click',() => loadDemo());
$('#journeyBody').addEventListener('click',async (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-route')) {
    const route = state.routes[Number(button.dataset.route)];
    if (route && !blocked(route)) {
      state.route = route;
      state.change = null;
      state.old = null;
      render(true);
      revealJourney();
    }
    return;
  }
  switch (button.dataset.action) {
    case 'demo': loadDemo(); break;
    case 'start':
      state.active = true;
      state.anchor = state.request.from ? {id:state.request.from,name:state.request.fromName} : null;
      state.useLocation = state.request.fromName === 'Current location';
      render(true);
      $('#journey').focus({preventScroll:true});
      watch();
      break;
    case 'end':
      state.active = false;
      state.useLocation = false;
      state.version++;
      render();
      break;
    case 'locate': {
      if (state.useLocation) { state.useLocation = false; render(); break; }
      const version = state.version;
      try {
        await locate();
        if (version !== state.version || !state.active) break;
        state.useLocation = true;
        state.error = '';
        render();
        watch();
      } catch (error) { if (version === state.version) { state.error = error.message; render(); } }
      break;
    }
    case 'disrupt':
      state.demoHit = !state.demoHit;
      state.routes = state.demoBus ? demoBusRoutes(state.demoTime,state.demoHit) : demoRoutes(state.demoTime,state.demoHit);
      state.route = state.routes[0];
      state.old = state.demoHit ? state.routes.find(blocked) : null;
      state.change = state.old ? { reason:alertsFor(state.old)[0].text,stop:alertsFor(state.old)[0].stop } : null;
      render(true);
      $('[data-action="disrupt"]').focus({preventScroll:true});
      if (state.demoHit) $('#routeAnnouncement').textContent = 'Example route updated. ' + firstAction(state.route);
      break;
    case 'progress':
      $('.progress').hidden = !$('.progress').hidden;
      if (!$('.progress').hidden) $('#current-stop').focus();
      break;
    case 'widen': {
      const {request,extra} = state.wider;
      setModes([...new Set([...request.modes,...extra])]);
      plan({...request,modes});
      break;
    }
  }
});

let loadedStatus = false;
async function loadNetwork() {
  const button = $('#refreshNetwork');
  if (button.disabled || demoOnly) return;
  button.disabled = true;
  button.textContent = 'Checking…';
  try {
    const result = await api('status');
    const order = ['central','northern','piccadilly','victoria','jubilee','elizabeth','dlr'];
    const lines = result.lines.flatMap((line) => {
      const report = line.lineStatuses?.find((status) => status.statusSeverity !== 10) || line.lineStatuses?.[0];
      return report ? [{ ...line,report }] : [];
    });
    const issues = lines.filter((line) => line.report.statusSeverity !== 10)
      .sort((a,b) => a.report.statusSeverity - b.report.statusSeverity);
    const good = order.map((id) => lines.find((line) => line.id === id && line.report.statusSeverity === 10)).filter(Boolean);
    const shown = [...issues,...good].slice(0,4);
    $('#networkList').innerHTML = shown.length ? '<ul class="network-items">' + shown.map((line) =>
      '<li><span class="line-legend"><span class="line-line" style="--line-colour:' + (lineColours[line.id] || '#7293de') +
      '"></span>' + safe(line.name) + '</span><span class="status ' + (line.report.statusSeverity === 10 ? '' : 'has-issue') +
      '">' + safe(line.report.statusSeverityDescription) + '</span></li>').join('') + '</ul>' : '<p class="muted">TfL hasn’t provided any service updates.</p>';
    $('#networkTime').textContent = 'Checked at ' + time(result.checkedAt);
    loadedStatus = true;
  } catch {
    if (!$('#networkList .network-items')) $('#networkList').innerHTML = '<p class="muted">Live service updates are temporarily unavailable. Try again shortly.</p>';
    $('#networkTime').textContent = loadedStatus ? 'Showing the last available update' : '';
  } finally {
    button.disabled = false;
    button.textContent = 'Refresh';
  }
}
$('#refreshNetwork').addEventListener('click',loadNetwork);
$('#network').addEventListener('toggle',() => { if ($('#network').open && !loadedStatus) loadNetwork(); });
$('#network').hidden = demoOnly;
$('#previewNote').hidden = !demoOnly;
if (demoOnly) {
  $('#from').readOnly = true;
  $('#to').readOnly = true;
  $('#swap').hidden = true;
  $('#useLocation').hidden = true;
  $('.preferences').hidden = true;
  loadDemo(false);
} else {
  render();
  setInterval(watch,50000);
  document.addEventListener('visibilitychange',() => { if (!document.hidden) watch(); });
}
