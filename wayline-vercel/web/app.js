const $ = (selector) => document.querySelector(selector);
const form = $('#form');
const stops = {};
const state = { request:null, routes:[], route:null, version:0, watching:false };
let modes = [];
try {
  const saved = JSON.parse(localStorage.getItem('wayline-modes'));
  if (Array.isArray(saved)) modes = saved.filter((mode) => Object.hasOwn(modeLabels,mode));
} catch {}

function drawChips() {
  $('#modeChips').innerHTML = [['any','Fastest available'],...Object.entries(modeLabels)].map(([mode,label]) =>
    '<button type="button" class="chip" data-mode="' + mode + '" aria-pressed="' +
    (mode === 'any' ? !modes.length : modes.includes(mode)) + '">' + label + '</button>').join('');
}
function updatePreferences() {
  const departure = form.elements.when.value === 'later' ? 'Plan ahead' : 'Leave now';
  const transport = modes.length === 0 ? 'Fastest' : modes.length === 1 ? modeLabels[modes[0]] : modes.length + ' modes';
  $('#preferencesSummary').textContent = departure + ' · ' + transport;
  $('[data-quick-mode="fastest"]').setAttribute('aria-pressed',String(!modes.length));
  $('[data-quick-mode="bus"]').setAttribute('aria-pressed',String(modes.length === 1 && modes[0] === 'public-bus'));
}
function setModes(next) {
  modes = next;
  try { localStorage.setItem('wayline-modes',JSON.stringify(modes)); } catch {}
  drawChips();
  updatePreferences();
}
drawChips();
updatePreferences();
$('#modeChips').addEventListener('click',(event) => {
  const mode = event.target.closest('[data-mode]')?.dataset.mode;
  if (!mode) return;
  setModes(mode === 'any' ? [] : modes.includes(mode) ? modes.filter((item) => item !== mode) : [...modes,mode]);
  $('[data-mode="' + mode + '"]').focus();
  recalculate();
});
document.querySelectorAll('[data-quick-mode]').forEach((button) => button.addEventListener('click',() => {
  setModes(button.dataset.quickMode === 'bus' ? ['public-bus'] : []);
  recalculate();
}));
function recalculate() {
  if (demoOnly || state.demo) { loadDemo(false); return; }
  if ($('#from').value.trim() && $('#to').value.trim()) form.requestSubmit();
}
$('#date').min = today();
form.addEventListener('change',() => {
  const later = form.elements.when.value === 'later';
  $('#schedule').hidden = !later;
  $('#date').required = later;
  $('#time').required = later;
  if (later && !$('#date').value) $('#date').value = today();
  if (later && !$('#time').value) $('#time').value = clock.format(new Date());
  updatePreferences();
});

function autocomplete(input,list,select) {
  let timer,controller,options = [],index = -1;
  function close() {
    clearTimeout(timer);
    controller?.abort();
    options = [];
    index = -1;
    list.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  }
  function choose(index) {
    if (!options[index]) return;
    input.value = options[index].name;
    select(options[index]);
    close();
  }
  input.addEventListener('input',() => {
    close();
    select(null);
    const q = input.value.trim();
    if (q.length < 2) return;
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const data = await api('stops',{q},controller.signal);
        if (input.value.trim() !== q || input !== document.activeElement) return;
        options = data.matches;
        list.innerHTML = options.map(({name},index) => '<li id="' + input.id + '-option-' + index +
          '" role="option" data-option="' + index + '" aria-selected="false">' + safe(name) + '</li>').join('');
        list.hidden = !options.length;
        input.setAttribute('aria-expanded',String(!list.hidden));
      } catch {}
    },280);
  });
  input.addEventListener('keydown',(event) => {
    if (event.key === 'Escape') { close(); return; }
    if (!options.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const shift = event.key === 'ArrowDown' ? 1 : -1;
      index = index < 0 ? (shift > 0 ? 0 : options.length - 1) : (index + shift + options.length) % options.length;
      [...list.children].forEach((item,i) => item.setAttribute('aria-selected',String(i === index)));
      input.setAttribute('aria-activedescendant',list.children[index].id);
    }
    if (event.key === 'Enter' && index >= 0) { event.preventDefault(); choose(index); }
  });
  input.addEventListener('blur',close);
  list.addEventListener('pointerdown',(event) => {
    const item = event.target.closest('[data-option]');
    if (item) { event.preventDefault(); choose(Number(item.dataset.option)); }
  });
  return close;
}
const closeStops = ['from','to'].map((key) => autocomplete($('#' + key),$('#' + key + '-list'),(value) => { stops[key] = value; }));
function locate() {
  return new Promise((resolve,reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is unavailable. Enter a stop or postcode instead.')); return; }
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (coords.accuracy > 200) { reject(new Error('Your location is too approximate. Enter a nearby stop instead.')); return; }
      resolve({id:coords.latitude.toFixed(5) + ',' + coords.longitude.toFixed(5),name:'Current location'});
    },() => reject(new Error('Couldn’t get your location. Enter a nearby stop or postcode.')),
    {enableHighAccuracy:true,maximumAge:20000,timeout:7500});
  });
}
$('#useLocation').addEventListener('click',async () => {
  const control = $('#useLocation');
  control.disabled = true;
  try {
    const point = await locate();
    $('#from').value = point.name;
    stops.from = point;
    formError();
    if ($('#to').value.trim()) form.requestSubmit(); else $('#to').focus();
  } catch (error) { formError(error.message); }
  finally { control.disabled = false; }
});
$('#swap').addEventListener('click',() => {
  closeStops.forEach((close) => close());
  [$('#from').value,$('#to').value] = [$('#to').value,$('#from').value];
  [stops.from,stops.to] = [stops.to,stops.from];
});
function formError(message = '') {
  $('#formError').textContent = message;
  $('#formError').hidden = !message;
}
function loading(active) {
  $('#submit').disabled = active;
  $('#submit span:last-child').textContent = active ? 'Finding your route…' : demoOnly ? 'Play journey' : 'Find my route';
}
function disambiguation(data) {
  const groups = ['from','to'].map((key) => (data[key + 'LocationDisambiguation']?.disambiguationOptions || [])
    .slice(0,6).map((item) => ({ id:item.parameterValue || item.place?.id || item.place?.naptanId,
      name:item.place?.commonName || item.place?.name || item.parameterValue })).filter((item) => item.id && item.name));
  const box = $('#choices');
  box.hidden = !groups.some((options) => options.length);
  box.innerHTML = groups.map((options,group) => options.length ? '<div class="choice-group"><strong>Choose ' +
    (group ? 'a destination' : 'a starting point') + '</strong>' + options.map((option,index) =>
    '<button type="button" class="secondary" data-choice="' + group + ',' + index + '">' + safe(option.name) + '</button>').join('') + '</div>' : '').join('');
  box.onclick = (event) => {
    const button = event.target.closest('[data-choice]');
    if (!button) return;
    const [group,index] = button.dataset.choice.split(',').map(Number);
    const key = group ? 'to' : 'from';
    stops[key] = groups[group][index];
    $('#' + key).value = stops[key].name;
    button.closest('.choice-group').remove();
    if (!box.children.length) form.requestSubmit();
  };
  return !box.hidden;
}
async function proposeModes(request,version) {
  try {
    const options = {...request,modes:[]};
    const { routes } = await getOptions(await journey(options),options);
    const alternative = routes.find((route) => !blocked(route));
    if (version !== state.version || !alternative || eligible(alternative,request.modes)) return;
    const extra = [...new Set(alternative.legs.map((leg) => leg.mode))]
      .filter((mode) => Object.hasOwn(modeLabels,mode) && !request.modes.includes(mode) &&
        (mode !== 'walking' || alternative.legs.every((leg) => leg.mode === 'walking')));
    if (extra.length) { state.wider = {request,extra}; render(); }
  } catch {}
}
async function plan(request,{active = false,anchor = null} = {}) {
  const version = ++state.version;
  loading(true);
  formError();
  $('#choices').hidden = true;
  try {
    const result = await journey(request);
    if (version !== state.version || disambiguation(result)) return;
    const { routes:ranked,status } = await getOptions(result,request);
    if (version !== state.version) return;
    Object.assign(state,{ request,routes:ranked,route:ranked[0] || null, demo:false,old:null,
      change:null,checkedAt:status.checkedAt,error:'',incomplete:status.failed,wider:null,warning:'',active,anchor });
    render(true);
    revealJourney();
    if (!ranked.some((route) => !blocked(route)) && request.modes.length) proposeModes(request,version);
  } catch (error) {
    if (version === state.version) formError(error.message);
  } finally {
    if (version === state.version) loading(false);
  }
}
form.addEventListener('submit',(event) => {
  event.preventDefault();
  if (demoOnly) { $('#playRoute').click(); revealJourney(); return; }
  closeStops.forEach((close) => close());
  const fromName = $('#from').value.trim(), toName = $('#to').value.trim();
  const from = stops.from?.id || fromName, to = stops.to?.id || toName;
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) {
    formError('Choose a different starting point and destination.'); return;
  }
  const later = form.elements.when.value === 'later';
  if (later && $('#date').value + 'T' + $('#time').value < today() + 'T' + clock.format(new Date())) {
    formError('Choose a departure time in the future.'); return;
  }
  plan({from,to,fromName,toName,modes:modes.slice(),...(later ? {date:$('#date').value,time:$('#time').value} : {})});
});
async function watch() {
  if (state.demo || !state.active || !state.request || state.request.date || state.watching || document.hidden || $('#submit').disabled) return;
  if ($('.progress') && !$('.progress').hidden) return;
  const version = state.version;
  const anchor = state.anchor;
  let request = anchor ? {...state.request,from:anchor.id,fromName:anchor.name} : state.request;
  const previous = state.route;
  state.watching = true;
  try {
    if (state.useLocation) {
      try { const here = await locate(); request = {...request,from:here.id,fromName:here.name}; } catch {}
    }
    if (version !== state.version || !state.active) return;
    const data = await journey(request);
    const { routes,status,selected } = await getOptions(data,request,previous);
    if (version !== state.version || !state.active) return;
    const matching = routes.find((route) => route.id === previous?.id);
    const best = routes.find((route) => !blocked(route));
    const evaluated = matching || selected;
    const alert = alertsFor(evaluated)[0];
    const meaningful = best && evaluated && !status.failed && Date.parse(evaluated.arrive) - Date.parse(best.arrive) >= 180000;
    const chosen = best && (!evaluated || blocked(evaluated) || meaningful) ? best : evaluated || best || routes[0] || null;
    const changed = Boolean(chosen && chosen.id !== previous?.id && !blocked(chosen));
    const routeOptions = routes.includes(chosen) || !chosen ? routes : [chosen,...routes];
    Object.assign(state,{ routes:routeOptions,route:chosen,error:'',checkedAt:status.checkedAt || state.checkedAt,incomplete:status.failed,
      warning:best || (chosen && !blocked(chosen)) ? '' : 'No usable alternative is currently available within your transport choices.',
      wider:best ? null : state.wider });
    if (changed) {
      state.old = evaluated;
      const reason = alert?.stop ? 'TfL reports a closure at ' + alert.stop : alert?.text || 'A quicker route is available';
      state.change = { reason, stop:alert?.stop };
      $('#routeAnnouncement').textContent = 'Route updated. ' + firstAction(chosen) + '. Estimated arrival ' + time(chosen.arrive);
    }
    render(changed);
    if (!best && request.modes.length && !state.wider) proposeModes(request,version);
  } catch (error) {
    if (version === state.version) { state.error = error.message + ' Your last result is still shown.'; render(); }
  } finally { state.watching = false; }
}
