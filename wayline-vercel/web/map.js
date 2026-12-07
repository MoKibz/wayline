(() => {
  const canvas = document.querySelector('#routeMap');
  const ctx = canvas.getContext('2d');
  const legReadout = document.querySelector('#playbackLeg');
  const controls = document.querySelector('#playerControls');
  const reverse = document.querySelector('#reverseRoute');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let scene = { legs:[], alternate:[] };
  let segments = [];
  let frame, motionStart = null, direction = 1, progress = 0;

  const skyline = [
    [0.55,1.36,.64,.69,.52,'slate'],[1.35,1.10,.73,.62,.85,'blue'],[2.12,1.55,.53,.7,.42,'slate'],
    [3.07,1.13,.65,.66,1.44,'blue'],[3.86,1.35,.48,.5,.84,'slate'],[4.65,1.06,.62,.56,1.82,'lavender'],
    [5.43,1.55,.57,.58,.72,'blue'],[6.46,1.15,.74,.72,1.3,'blue'],[7.35,1.31,.61,.54,.89,'slate'],
    [8.27,1.16,.61,.56,1.61,'lavender'],[9.15,1.36,.69,.72,.75,'blue'],[9.99,1.21,.53,.62,1.13,'slate'],
    [0.47,4.16,.46,.55,.28,'slate'],[2.34,4.31,.48,.41,.26,'slate'],[7.69,4.25,.50,.44,.25,'slate'],
    [9.93,4.19,.50,.48,.38,'slate'],
  ];
  const palettes = {
    slate:['#6586be','#385581','#4b6999'],
    blue:['#8eb4ee','#405f9d','#647fb9'],
    lavender:['#aeb7f8','#5c65aa','#7d86ce'],
  };
  const trainColours = {
    bus:['#ff927a','#a83853','#ed5b61'],
    rail:['#e0e9ff','#476add','#9baff6'],
    walk:['#c2f6ed','#349b8b','#81dec8'],
  };

  function track(legs, different = false) {
    if (!legs.length) return [];
    const start = .81, finish = 9.97;
    const lengths = legs.map((leg) => Math.max(4, Number(leg.minutes) || 6));
    const total = lengths.reduce((sum,value) => sum + value,0);
    let offset = 0;
    const curve = (t) => (different ? 2.8 - .9 * Math.sin(Math.PI * t) :
      3.02 + .36 * Math.sin(t * Math.PI * 2) - .21 * Math.sin(t * Math.PI * 4));
    return legs.map((leg,index) => {
      const lower = offset / total;
      offset += lengths[index];
      const upper = offset / total;
      const points = Array.from({length:21},(_,step) => {
        const t = lower + (upper - lower) * step / 20;
        return [start + t * (finish - start),curve(t)];
      });
      return { ...leg, points, lower, upper };
    });
  }

  function paint(now) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || !ctx) return;
    const pixel = Math.min(devicePixelRatio || 1,2);
    if (canvas.width !== Math.round(w * pixel) || canvas.height !== Math.round(h * pixel)) {
      canvas.width = Math.round(w * pixel);
      canvas.height = Math.round(h * pixel);
    }
    ctx.setTransform(pixel,0,0,pixel,0,0);
    const sx = w / 12.35, sy = Math.min(w / 11.65,h / 3.94);
    const project = (x,z,y = 0) => [
      sx * (1.11 + x + z * -.23),
      h * .56 + sy * ((x - 5.3) * .108 + (z - 2.72) * .455 - y),
    ];
    const gradient = ctx.createLinearGradient(0,0,w,h);
    gradient.addColorStop(0,'#162b57'); gradient.addColorStop(.52,'#294578'); gradient.addColorStop(1,'#16274c');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,w,h);
    ctx.fillStyle = '#a9c8fd2b';
    for (let x = 12; x < w; x += 14) for (let y = 10; y < h; y += 14) ctx.fillRect(x,y,1,1);

    const poly = (points, colour) => {
      ctx.beginPath();
      points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.closePath(); ctx.fillStyle = colour; ctx.fill();
    };
    const box = (x,z,dx,dz,height,colours,base = 0) => {
      const a = project(x,z,base), b = project(x + dx,z,base),
        c = project(x + dx,z + dz,base), d = project(x,z + dz,base);
      const aa = project(x,z,base + height), bb = project(x + dx,z,base + height),
        cc = project(x + dx,z + dz,base + height), dd = project(x,z + dz,base + height);
      poly([b,c,cc,bb],colours[1]);
      poly([d,c,cc,dd],colours[2]);
      poly([aa,bb,cc,dd],colours[0]);
    };
    const stroke = (points, colour, weight, dash = []) => {
      ctx.beginPath();
      points.forEach(([x,z],i) => {
        const [px,py] = project(x,z,.041);
        if (i) ctx.lineTo(px,py); else ctx.moveTo(px,py);
      });
      ctx.strokeStyle = colour; ctx.lineWidth = weight; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    };
    const dot = (x,y,r,colour) => {
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI * 2); ctx.fillStyle = colour; ctx.fill();
    };

    box(.27,.69,10.52,4.13,.27,['#253f6b','#132749','#1b3158'],-.27);
    for (let z = 1.07; z < 4.55; z += .47) stroke([[.35,z],[10.65,z]],'#6486b32b',1);
    for (let x = .80; x < 10.65; x += .69) stroke([[x,.78],[x,4.63]],'#6486b32b',1);
    const river = [[6.25,.74],[6.05,1.68],[6.55,2.79],[6.17,3.83],[6.02,4.76]];
    stroke(river,'#385b88',Math.max(9,sx * .72));
    stroke(river,'#507bac',Math.max(5,sx * .53));
    stroke(river,'#79a5d480',1);

    for (const [x,z,dx,dz,height,palette] of skyline) {
      box(x + .09,z + .11,dx + .10,dz + .08,.016,['#15274580','#15274580','#15274580']);
      box(x,z,dx,dz,height,palettes[palette]);
      if (height > .6) {
        for (let level = .16; level < height - .09; level += .21) {
          box(x + .12,z + dz + .001,dx - .24,.023,.045,['#b2d5ff','#b2d5ff','#a9c9f3'],level);
        }
        box(x + dx * .24,z + dz * .26,dx * .52,dz * .48,.08,['#c8dcff','#6585bf','#92afe0'],height);
      }
    }
    if (!segments.length) return;
    track(scene.alternate, true).filter((segment) => segment.affected).forEach((segment) =>
      stroke(segment.points,'#ff9c82',Math.max(2,sx * .068),[4,6]));

    const width = Math.max(3.7,sx * .105);
    for (const segment of segments) {
      const line = segment.affected ? '#ffab96' : scene.rerouted ? '#7deacc' : '#92bbff';
      stroke(segment.points,line + '50',width * 2.5);
      stroke(segment.points,line,width,segment.mode === 'walking' ? [4,4] : []);
    }
    const origin = segments[0].points[0], destination = segments.at(-1).points.at(-1);
    const marker = (point, colour, end = false) => {
      const [x,z] = point;
      const [px,py] = project(x,z);
      dot(px,py,Math.max(6,sx * .17),'#182e54');
      dot(px,py,Math.max(3,sx * .094),colour);
      const [topX,topY] = project(x,z,.71);
      ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(topX,topY);
      ctx.lineWidth = 2; ctx.strokeStyle = colour; ctx.stroke();
      if (end) poly([[topX,topY - 1],[topX + sx * .42,topY + 3],[topX,topY + sy * .20]],colour);
      else dot(topX,topY,Math.max(4,sx * .11),colour);
    };
    marker(origin,'#a8dfff');
    marker(destination,'#ffc199',true);
    for (const segment of segments.slice(1)) {
      const [x,z] = segment.points[0];
      const [px,py] = project(x,z,.05);
      dot(px,py,Math.max(4,sx * .086),'#fbfdff');
    }

    if (motionStart !== null) {
      const duration = 2800 + Math.min(4,segments.length) * 530;
      const elapsed = Math.min(1,(now - motionStart) / duration);
      const eased = elapsed < .5 ? 2 * elapsed * elapsed : 1 - (-2 * elapsed + 2) ** 2 / 2;
      progress = direction === 1 ? eased : 1 - eased;
      if (elapsed >= 1) motionStart = null;
    }
    const segment = segments.find((item) => progress <= item.upper) ?? segments.at(-1);
    const step = Math.min(segment.points.length - 1,(progress - segment.lower) / (segment.upper - segment.lower) * (segment.points.length - 1));
    const index = Math.max(0,Math.floor(step));
    const a = segment.points[index], b = segment.points[index + 1] || a;
    const x = a[0] + (b[0] - a[0]) * (step - index);
    const z = a[1] + (b[1] - a[1]) * (step - index);
    const [px,py] = project(x,z,.058);
    const label = segment.label;
    if (legReadout.textContent !== label) legReadout.textContent = label;
    if (segment.mode === 'walking' || segment.mode === 'cycle') {
      if (segment.mode === 'cycle') {
        const r = Math.max(4,sx * .095);
        for (const shift of [-r * 1.3,r * 1.3]) {
          dot(px + shift,py - r,r,'#b5f2ef'); dot(px + shift,py - r,r * .58,'#20395e');
        }
        box(x - .1,z - .07,.20,.14,.31,trainColours.walk,.07);
      } else {
        box(x - .093,z - .075,.186,.15,.32,trainColours.walk,.06);
      }
      const [hx,hy] = project(x,z,.46); dot(hx,hy,Math.max(3.4,sx * .069),'#d3f1ff');
    } else {
      const bus = segment.mode === 'public-bus';
      const size = bus ? .61 : .77;
      const left = x - size / 2, front = z - .23;
      box(left,front + .035,size,.51,.052,['#172b56','#172b56','#172b56']);
      box(left,front,size,.4,bus ? .41 : .30,bus ? trainColours.bus : trainColours.rail,.058);
      const glass = bus ? '#693560' : '#2d447b';
      const levels = bus ? [.195,.34] : [.22];
      for (const level of levels) {
        for (let n = 0; n < 3; n++) box(left + .07 + n * size / 3,front + .402,size / 5,.009,.077,[glass,glass,glass],level);
        box(left + size,front + .095,.014,.22,.078,[glass,glass,glass],level);
      }
      for (const wheel of [.17,size - .16]) {
        const [wx,wy] = project(left + wheel,front + .424,.055);
        dot(wx,wy,Math.max(2.2,sx * .049),'#142348');
      }
    }
    if (motionStart !== null) frame = requestAnimationFrame(paint);
  }

  function play(nextDirection) {
    if (!segments.length) return;
    cancelAnimationFrame(frame);
    direction = nextDirection;
    progress = direction === 1 ? 0 : 1;
    if (reducedMotion.matches) {
      progress = direction === 1 ? 1 : 0;
      motionStart = null;
    } else {
      motionStart = performance.now();
    }
    frame = requestAnimationFrame(paint);
  }

  window.drawRouteMap = (next,animate) => {
    const reset = scene.key !== next.key;
    scene = next;
    segments = track(scene.legs);
    controls.hidden = !segments.length;
    if (!segments.length) legReadout.textContent = 'Journey preview unavailable';
    if (animate || reset) {
      cancelAnimationFrame(frame);
      motionStart = null;
      progress = 0;
      if (animate && segments.length) { play(1); return; }
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  };
  new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  }).observe(canvas);
  reducedMotion.addEventListener('change',() => {
    if (!reducedMotion.matches) return;
    motionStart = null;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  });
  document.querySelector('#playRoute').addEventListener('click',() => play(1));
  reverse.addEventListener('click',() => play(-1));
})();
