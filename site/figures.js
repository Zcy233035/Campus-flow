// Interactive figures for the public page (index.html). Uses the real engine, drawn top-down in 2D.
// Build: npm run build:site  ->  site.js
import {Simulation, CELL, DT} from '../src/engine.mjs';

const IN = '#1f5fd1', OUT = '#e8590c', INK = '#111111', MUTE = '#8b8b86', FLOOR = '#efefeb', LINE = '#d5d5cf';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const fmt = n => Math.round(n).toLocaleString('en-US');
const clock = (t, startMin) => { const m = Math.floor(startMin + t / 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const elapsed = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ---------- top-down view: walking direction (z) runs left to right ----------
class View {
  constructor(canvas, {xMin = -5.5, labels = true} = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.xMin = xMin; this.labels = labels;
    this.pos = new Map(); this.phase = 0; this.hover = null;
  }
  setSim(sim) { this.sim = sim; this.pos.clear(); const c = sim.c;
    this.zMin = -c.lobbyApproachDepth * CELL; this.zMax = (c.upperZ + c.upperDepth) * CELL; this.xMax = c.groundWidth * CELL;
    this.gateZ = (c.gateRow + .5) * CELL; this.escZ0 = c.stairStartZ * CELL; this.escZ1 = c.upperZ * CELL;
    this.gateX = c.gateXs.map(x => (x + .5) * CELL); this.escX = c.escalatorXs.map(x => (x + .5) * CELL);
    this.resize();
  }
  resize() { if (!this.sim) return; const w = this.canvas.clientWidth || 600, dpr = Math.min(2, devicePixelRatio || 1);
    this.pad = .6; this.foot = this.labels ? 1.7 : .4;
    this.s = w / (this.zMax - this.zMin + 2 * this.pad); const h = (this.xMax - this.xMin + this.pad + this.foot) * this.s;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.w = w; this.h = h; this.draw();
  }
  X(z) { return (z - this.zMin + this.pad) * this.s; }
  Y(x) { return (x - this.xMin + this.pad) * this.s; }
  rect(z0, x0, z1, x1) { this.ctx.fillRect(this.X(z0), this.Y(x0), (z1 - z0) * this.s, (x1 - x0) * this.s); }
  arrow(cx, cy, len, dir, color, width) { // dir: 1 right, -1 left, 0 both
    const g = this.ctx, h = len / 2, a = Math.max(2.5, len * .28); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(cx - h, cy); g.lineTo(cx + h, cy);
    if (dir >= 0) { g.moveTo(cx + h - a, cy - a); g.lineTo(cx + h, cy); g.lineTo(cx + h - a, cy + a); }
    if (dir <= 0) { g.moveTo(cx - h + a, cy - a); g.lineTo(cx - h, cy); g.lineTo(cx - h + a, cy + a); }
    g.stroke();
  }
  gateTarget(i) { const s = this.sim, g = s.gates[i]; return s.desiredGates ? s.desiredGates[i] : (g.pending ?? g.mode); }
  draw(dtReal = 0) { const g = this.ctx, sim = this.sim, s = this.s; if (!sim) return; this.phase += dtReal;
    g.clearRect(0, 0, this.w, this.h);
    // floors
    const fade = g.createLinearGradient(0, this.Y(this.xMin), 0, this.Y(this.xMin + 3)); fade.addColorStop(0, 'rgba(239,239,235,0)'); fade.addColorStop(1, FLOOR);
    g.fillStyle = fade; this.rect(this.zMin, this.xMin, 0, 0); g.fillStyle = FLOOR; this.rect(this.zMin, 0, 0, this.xMax);
    this.rect(0, 0, this.escZ0, this.xMax); this.rect(this.escZ1, 0, this.zMax, this.xMax);
    // escalators
    this.escX.forEach((x, i) => { const e = sim.escalators[i], changing = !!e.pending, up = (e.pending ?? e.mode) === 'U', col = up ? IN : OUT, hw = .62;
      g.fillStyle = '#fff'; this.rect(this.escZ0, x - hw, this.escZ1, x + hw);
      g.strokeStyle = this.hover?.type === 'esc' && this.hover.i === i ? INK : LINE; g.lineWidth = this.hover?.type === 'esc' && this.hover.i === i ? 1.5 : 1;
      g.strokeRect(this.X(this.escZ0) + .5, this.Y(x - hw) + .5, (this.escZ1 - this.escZ0) * s - 1, 2 * hw * s - 1);
      g.save(); g.beginPath(); g.rect(this.X(this.escZ0), this.Y(x - hw), (this.escZ1 - this.escZ0) * s, 2 * hw * s); g.clip();
      g.strokeStyle = col; g.globalAlpha = changing ? .22 : .5; g.lineWidth = Math.max(1, s * .09); g.lineCap = 'round'; g.lineJoin = 'round';
      const step = 1.1, off = changing ? 0 : ((this.phase * .5) % step) * (up ? 1 : -1), a = hw * .55;
      for (let z = this.escZ0 - step; z < this.escZ1 + step; z += step) { const zz = z + off, d = up ? 1 : -1;
        g.beginPath(); g.moveTo(this.X(zz - d * .3), this.Y(x - a)); g.lineTo(this.X(zz), this.Y(x)); g.lineTo(this.X(zz - d * .3), this.Y(x + a)); g.stroke(); }
      g.restore();
    });
    // barrier and gates
    g.fillStyle = INK; const bz0 = this.gateZ - .14, bz1 = this.gateZ + .14, gw = .62; let last = 0;
    this.gateX.forEach(x => { this.rect(bz0, last, bz1, x - gw); last = x + gw; }); this.rect(bz0, last, bz1, this.xMax);
    this.gateX.forEach((x, i) => { const gate = sim.gates[i], target = this.gateTarget(i), changing = target !== gate.mode || !!gate.pending;
      const col = target === 'I' ? IN : target === 'O' ? OUT : INK, hov = this.hover?.type === 'gate' && this.hover.i === i;
      const px = this.X(this.gateZ - .62), py = this.Y(x - gw), size = 1.24 * s;
      g.fillStyle = '#fff'; g.fillRect(px, py, size, size);
      g.globalAlpha = changing ? .35 + .3 * Math.sin(this.phase * 6) ** 2 : 1; g.strokeStyle = col; g.lineWidth = hov ? 3 : 2; g.strokeRect(px + 1, py + 1, size - 2, size - 2);
      this.arrow(this.X(this.gateZ), this.Y(x), size * .5, target === 'I' ? 1 : target === 'O' ? -1 : 0, col, Math.max(1.5, s * .1)); g.globalAlpha = 1;
    });
    // people
    const r = Math.max(1.5, s * .2), seen = new Set(), ease = dtReal ? Math.min(1, dtReal * 14) : 1;
    for (const p of sim.agents) { const t = sim.position(p); let d = this.pos.get(p.id); if (!d) { d = {x: t.x, z: t.z}; this.pos.set(p.id, d); }
      d.x += (t.x - d.x) * ease; d.z += (t.z - d.z) * ease; seen.add(p.id);
      if (d.x < this.xMin - .3) continue;
      g.globalAlpha = d.x < this.xMin + 2.5 ? Math.max(0, (d.x - this.xMin) / 2.5) : 1;
      g.fillStyle = p.dir === 'in' ? IN : OUT; g.beginPath(); g.arc(this.X(d.z), this.Y(d.x), r, 0, 6.2832); g.fill(); }
    g.globalAlpha = 1; if (this.pos.size > seen.size + 200) for (const id of this.pos.keys()) if (!seen.has(id)) this.pos.delete(id);
    // zone labels
    if (this.labels) { g.fillStyle = MUTE; g.font = `${Math.max(10, Math.min(13, s * .5))}px "Helvetica Neue",Helvetica,Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top';
      const y = this.Y(this.xMax) + 8; g.fillText('3/F hall', this.X((this.zMin) / 2), y); g.fillText('gates', this.X(this.gateZ), y);
      g.fillText('escalators', this.X((this.escZ0 + this.escZ1) / 2), y); g.fillText('4/F', this.X((this.escZ1 + this.zMax) / 2), y); }
  }
  hit(px, py) { const z = px / this.s + this.zMin - this.pad, x = py / this.s + this.xMin - this.pad, slack = Math.max(.25, 9 / this.s);
    for (let i = 0; i < this.gateX.length; i++) if (Math.abs(z - this.gateZ) < .7 + slack && Math.abs(x - this.gateX[i]) < Math.min(.98, .62 + slack)) return {type: 'gate', i};
    for (let i = 0; i < this.escX.length; i++) if (z > this.escZ0 && z < this.escZ1 && Math.abs(x - this.escX[i]) < Math.min(.98, .62 + slack)) return {type: 'esc', i};
    return null; }
}

// shared run loop: only animates figures that are on screen
const runners = new Set(); let lastFrame = 0;
function frame(now) { const dt = Math.min(.05, (now - lastFrame) / 1000 || 0); lastFrame = now; for (const r of runners) if (r.visible) r.tick(dt); requestAnimationFrame(frame); }
function watch(el, runner) { runner.visible = false; new IntersectionObserver(es => { runner.visible = es[0].isIntersecting; }, {rootMargin: '80px'}).observe(el); runners.add(runner); }

// ---------- figure 1: you set the directions ----------
function figureOne() {
  const root = $('#fig-play'); if (!root) return;
  const view = new View($('canvas', root)), START = 8 * 60 + 45, PREROLL = 180;
  const el = {clock: $('[data-clock]', root), you: $('[data-you]', root), ghost: $('[data-ghost]', root), through: $('[data-through]', root), msg: $('[data-msg]', root),
    play: $('[data-play]', root), again: $('[data-again]', root), speed: $('[data-speed]', root), gates: $('[data-gates]', root), escs: $('[data-escs]', root), end: $('[data-end]', root)};
  let sim, ghost, rule, playing = !reduceMotion, acc = 0, touched = false, msgTimer;
  const say = (text, hold = 3200) => { el.msg.textContent = text; clearTimeout(msgTimer); if (hold) msgTimer = setTimeout(() => { el.msg.textContent = ''; }, hold); };
  function reset() { const mk = policy => { const s = new Simulation({policy, scenario: 'morning', seed: 2340}); while (s.t < PREROLL) s.step(); return s; };
    sim = mk('balanced'); ghost = mk('balanced'); rule = mk('adaptive'); view.setSim(sim); acc = 0; touched = false; el.end.hidden = true; el.end.textContent = ''; say('', 0); controls(); readout(); }
  function gateClick(i) { const cur = sim.gates.map((g, k) => view.gateTarget(k)), next = [...cur]; next[i] = {I: 'O', O: 'B', B: 'I'}[cur[i]];
    if (!next.some(v => v !== 'O') || !next.some(v => v !== 'I')) next[i] = {I: 'O', O: 'B', B: 'I'}[next[i]];
    if (sim.requestGates(next, 'reader')) { touched = true; say(`Gate ${i + 1} will switch once it is empty.`); } else say('That gate cannot change right now.');
    controls(); }
  function escClick(i) { const cur = sim.escalators.map(e => e.pending ?? e.mode), next = [...cur]; next[i] = cur[i] === 'U' ? 'D' : 'U';
    if (!next.includes('U') || !next.includes('D')) return say('The model always keeps one escalator going each way.');
    if (sim.escalators[i].pending) return say('That escalator is already emptying to turn around.');
    if (sim.requestEscalators(next, 'reader')) { touched = true; say(`Escalator ${i + 1} stops taking riders, empties, pauses 12 seconds, then reverses.`, 4500); }
    else say('Not yet: a reversed escalator has to hold its direction for a minute.');
    controls(); }
  function controls() { const sym = {I: '→', O: '←', B: '↔', U: '→', D: '←'}, word = {I: 'entry', O: 'exit', B: 'two-way', U: 'up', D: 'down'};
    [...el.gates.children].forEach((b, i) => { const m = view.gateTarget(i); b.textContent = sym[m]; b.dataset.mode = m; b.setAttribute('aria-label', `Gate ${i + 1}: ${word[m]}. Press to change.`); });
    [...el.escs.children].forEach((b, i) => { const e = sim.escalators[i], m = e.pending ?? e.mode; b.textContent = sym[m]; b.dataset.mode = m; b.setAttribute('aria-label', `Escalator ${i + 1}: ${word[m]}. Press to reverse.`); }); }
  function readout() { const a = sim.observe(), b = ghost.observe(); el.clock.textContent = clock(sim.t, START);
    el.you.textContent = fmt(a.queueIn + a.queueOut); el.ghost.textContent = fmt(b.queueIn + b.queueOut); el.through.textContent = fmt(a.completed); }
  function finish() { const a = sim.metrics(), b = ghost.metrics(), r = rule.metrics(); el.end.hidden = false;
    el.end.innerHTML = `<b>09:00.</b> ${touched ? 'Your settings' : 'Left untouched, the gates'} got <b>${fmt(a.completed)}</b> of ${fmt(a.planned)} people through, with ${fmt(a.totalWaiting / 60)} person-minutes of waiting. ` +
      (touched ? `Untouched: ${fmt(b.completed)} through, ${fmt(b.totalWaiting / 60)} person-minutes. ` : '') + `The automatic rule described below: ${fmt(r.completed)} through, ${fmt(r.totalWaiting / 60)} person-minutes.`; }
  for (let i = 0; i < 5; i++) { const b = document.createElement('button'); b.type = 'button'; b.addEventListener('click', () => gateClick(i)); el.gates.appendChild(b); }
  for (let i = 0; i < 4; i++) { const b = document.createElement('button'); b.type = 'button'; b.addEventListener('click', () => escClick(i)); el.escs.appendChild(b); }
  const at = ev => { const r = view.canvas.getBoundingClientRect(); return view.hit(ev.clientX - r.left, ev.clientY - r.top); };
  view.canvas.addEventListener('mousemove', ev => { view.hover = at(ev); view.canvas.style.cursor = view.hover ? 'pointer' : 'default'; if (!playing) view.draw(); });
  view.canvas.addEventListener('mouseleave', () => { view.hover = null; });
  view.canvas.addEventListener('click', ev => { const h = at(ev); if (!h) return; h.type === 'gate' ? gateClick(h.i) : escClick(h.i); view.draw(); });
  el.play.addEventListener('click', () => { if (sim.t >= sim.c.duration) reset(); playing = !playing; el.play.textContent = playing ? 'Pause' : 'Play'; });
  el.again.addEventListener('click', () => { reset(); playing = true; el.play.textContent = 'Pause'; });
  el.play.textContent = playing ? 'Pause' : 'Play';
  addEventListener('resize', () => view.resize());
  reset();
  watch(root, {tick(dt) { if (playing && sim.t < sim.c.duration) { acc += dt * Number(el.speed.value); let n = 0;
        while (acc >= DT && n++ < 60) { sim.step(); ghost.step(); rule.step(); acc -= DT; } if (n >= 60) acc = 0;
        if (sim.t >= sim.c.duration) { playing = false; el.play.textContent = 'Play again'; finish(); } readout(); controls(); }
      view.draw(playing ? dt : 0); }});
}

// ---------- figure 2: same crowd, two settings ----------
function figureTwo() {
  const root = $('#fig-race'); if (!root) return;
  const SCEN = {morning: {start: 8 * 60 + 45}, noon: {start: 12 * 60}, evening: {start: 18 * 60}, pulse: {start: 10 * 60 + 45}};
  const sides = [...root.querySelectorAll('[data-side]')].map(node => ({node, policy: node.dataset.side, view: new View($('canvas', node), {xMin: -4, labels: false}),
    wait: $('[data-wait]', node), done: $('[data-done]', node), note: $('[data-note]', node)}));
  const el = {clock: $('[data-clock]', root), play: $('[data-play]', root), verdict: $('[data-verdict]', root), tabs: [...root.querySelectorAll('[data-scenario]')]};
  let scenario = 'morning', playing = false, acc = 0, started = false;
  function reset() { sides.forEach(s => { s.sim = new Simulation({policy: s.policy, scenario, seed: 2340}); s.view.setSim(s.sim); s.note.textContent = s.policy === 'adaptive' ? 'Watching arrivals for five minutes before it may act.' : 'Never changes.'; });
    acc = 0; el.verdict.textContent = ''; readout(); }
  function readout() { el.clock.textContent = clock(sides[0].sim.t, SCEN[scenario].start);
    sides.forEach(s => { const m = s.sim.metrics(); s.wait.textContent = fmt(m.totalWaiting / 60); s.done.textContent = fmt(m.completed);
      if (s.policy === 'adaptive' && s.sim.decisions.length) { const d = s.sim.decisions[s.sim.decisions.length - 1], sym = {I: '→', O: '←', B: '↔', U: '→', D: '←'};
        s.note.textContent = `${elapsed(d.time)} in: ${d.type === 'gate' ? 'gates' : 'escalators'} set to ${d.modes.map(m => sym[m]).join(' ')}`; } }); }
  function verdict() { const [a, b] = sides.map(s => s.sim.metrics()), change = (b.totalWaiting / a.totalWaiting - 1) * 100;
    el.verdict.textContent = Math.abs(change) < 5 ? `Roughly a tie in this run: ${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(0)}% waiting with the rule, ${fmt(b.completed - a.completed)} more people through.`
      : `With the rule: ${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(0)}% total waiting and ${fmt(Math.abs(b.completed - a.completed))} ${b.completed >= a.completed ? 'more' : 'fewer'} people through in this run.`; }
  el.tabs.forEach(t => t.addEventListener('click', () => { scenario = t.dataset.scenario; el.tabs.forEach(o => o.setAttribute('aria-pressed', o === t)); reset(); playing = true; started = true; el.play.textContent = 'Pause'; }));
  el.play.addEventListener('click', () => { if (sides[0].sim.t >= sides[0].sim.c.duration) reset(); playing = !playing; started = true; el.play.textContent = playing ? 'Pause' : 'Play'; });
  addEventListener('resize', () => sides.forEach(s => s.view.resize()));
  reset();
  const runner = {tick(dt) { if (!started && !reduceMotion) { started = true; playing = true; el.play.textContent = 'Pause'; }
    const sim = sides[0].sim; if (playing && sim.t < sim.c.duration) { acc += dt * 24; let n = 0;
      while (acc >= DT && n++ < 40) { sides.forEach(s => s.sim.step()); acc -= DT; } if (n >= 40) acc = 0;
      if (sim.t >= sim.c.duration) { playing = false; el.play.textContent = 'Play again'; verdict(); } readout(); }
    sides.forEach(s => s.view.draw(playing ? dt : 0)); }};
  watch(root, runner);
}

// ---------- figure 3: results of the full experiment (static data from results/SUMMARY.md) ----------
function figureThree() {
  const host = $('#chart'); if (!host) return; const tip = $('#tip'), box = host.parentNode;
  // total waiting (person-min) and completed trips, mean of 5 seeds; order: fixed two-way, fixed split, AI model, flow rule
  const DATA = [
    {name: 'Morning rush', sub: 'mostly entering', w: [2868, 2969, 1526, 1568], c: [1213, 1203, 1539, 1532], n: 1749},
    {name: 'Lunchtime', sub: 'both directions', w: [1782, 1762, 2117, 1936], c: [1963, 1972, 1897, 1950], n: 2278},
    {name: 'Evening dismissal', sub: 'mostly leaving', w: [4085, 4094, 2390, 2187], c: [1167, 1166, 1513, 1534], n: 1743},
    {name: 'Surge, then reverse', sub: 'in-rush, then out-rush', w: [1242, 1298, 1249, 1035], c: [1346, 1343, 1314, 1385], n: 1451},
    {name: '3,000 each way', sub: '40 minutes', w: [68830, 65716, 73980, 65692], c: [5349, 5534, 5016, 5537], n: 6000},
    {name: '29,000 entering', sub: 'deliberately extreme', w: [802898, 802889, 783787, 782887], c: [4087, 4078, 5437, 5440], n: 30000}];
  const NAMES = ['Fixed two-way', 'Fixed split', 'AI model', 'Flow rule'], COL = ['#c9c9c3', '#eda100', '#6250d6', '#008300'];
  const pct = v => { const r = Math.round(v * 10) / 10; return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(1) + '%'; }, chg = (d, i) => (d.w[i] / d.w[0] - 1) * 100;
  const NS = 'http://www.w3.org/2000/svg', mk = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
  const bar = (x0, x1, y, h) => { const r = Math.min(3, Math.abs(x1 - x0), h / 2), s = x1 >= x0 ? 1 : -1; return `M${x0} ${y}H${x1 - s * r}Q${x1} ${y} ${x1} ${y + r}V${y + h - r}Q${x1} ${y + h} ${x1 - s * r} ${y + h}H${x0}Z`; };
  function draw() { const W = Math.max(300, host.clientWidth), narrow = W < 600, labelW = narrow ? 0 : 190, padR = 48, top = 26, bh = 10, gap = 2, pad = narrow ? 40 : 22, gh = 3 * bh + 2 * gap + pad, H = top + DATA.length * gh + 4;
    const lo = -52, hi = 24, x = v => labelW + (v - lo) / (hi - lo) * (W - labelW - padR);
    const svg = mk('svg', {viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Change in total waiting for three strategies relative to fixed two-way gates, in six scenarios. The table below has the same numbers.'});
    [-40, -20, 0, 20].forEach(t => { svg.appendChild(mk('line', {x1: x(t), x2: x(t), y1: top - 6, y2: H - 2, stroke: t === 0 ? INK : '#e4e4de', 'stroke-width': 1}));
      svg.appendChild(mk('text', {x: x(t), y: 12, 'text-anchor': 'middle', 'font-size': 12, fill: MUTE}, t === 0 ? 'no change' : (t > 0 ? '+' : '−') + Math.abs(t) + '%')); });
    DATA.forEach((d, gi) => { const gy = top + gi * gh, by = gy + (narrow ? 30 : pad / 2);
      const g = mk('g', {tabindex: 0, role: 'group', 'aria-label': `${d.name}: ` + [1, 2, 3].map(i => `${NAMES[i]} ${pct(chg(d, i))}`).join(', ')}), band = mk('rect', {x: 0, y: gy, width: W, height: gh, fill: INK, 'fill-opacity': 0}); g.appendChild(band);
      if (narrow) g.appendChild(mk('text', {x: 0, y: gy + 20, 'font-size': 13.5, 'font-weight': 700, fill: INK}, d.name));
      else { g.appendChild(mk('text', {x: 0, y: by + 13, 'font-size': 14, 'font-weight': 700, fill: INK}, d.name)); g.appendChild(mk('text', {x: 0, y: by + 29, 'font-size': 12, fill: MUTE}, d.sub)); }
      [1, 2, 3].forEach((i, k) => { const v = chg(d, i), y = by + k * (bh + gap), x0 = x(0); let x1 = x(v); if (Math.abs(x1 - x0) < 1.5) x1 = x0 + (v < 0 ? -1.5 : 1.5);
        g.appendChild(mk('path', {d: bar(x0, x1, y, bh), fill: COL[i]}));
        if (Math.abs(v) >= 4) g.appendChild(mk('text', {x: x1 + (v < 0 ? -6 : 6), y: y + bh - 1, 'text-anchor': v < 0 ? 'end' : 'start', 'font-size': 11.5, fill: '#55554f'}, pct(v))); });
      const show = ev => { band.setAttribute('fill-opacity', .04);
        tip.innerHTML = `<b>${d.name}</b><span>Total waiting, person-minutes</span><table>` + [0, 1, 2, 3].map(i => `<tr><td><i style="background:${COL[i]}"></i>${NAMES[i]}</td><td>${fmt(d.w[i])}</td><td>${i ? pct(chg(d, i)) : ''}</td></tr>`).join('') + '</table>';
        const vr = box.getBoundingClientRect(), hr = host.getBoundingClientRect(); let px = ev && ev.clientX != null ? ev.clientX - vr.left + 14 : labelW + 40, py = hr.top - vr.top + gy + gh - 4;
        px = Math.min(px, vr.width - tip.offsetWidth - 4); if (gi >= DATA.length - 2) py = hr.top - vr.top + gy - tip.offsetHeight + 4;
        tip.style.left = Math.max(0, px) + 'px'; tip.style.top = py + 'px'; tip.style.opacity = 1; }, hide = () => { band.setAttribute('fill-opacity', 0); tip.style.opacity = 0; };
      g.addEventListener('mousemove', show); g.addEventListener('mouseleave', hide); g.addEventListener('focus', () => show(null)); g.addEventListener('blur', hide);
      g.addEventListener('touchstart', e => show(e.touches[0]), {passive: true}); svg.appendChild(g); });
    host.innerHTML = ''; host.appendChild(svg); }
  draw(); let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(draw, 120); });
  const table = $('#table'); if (table) table.innerHTML = '<thead><tr><th scope="col">Scenario</th>' + NAMES.map(n => `<th scope="col">${n}</th>`).join('') + '<th scope="col">Arrived</th></tr></thead><tbody>' +
    DATA.map(d => { const best = Math.min(...d.w); return `<tr><td>${d.name}</td>` + d.w.map((w, i) => `<td${w === best ? ' class="best"' : ''}>${fmt(w)} · ${fmt(d.c[i])}</td>`).join('') + `<td>${fmt(d.n)}</td></tr>`; }).join('') + '</tbody>';
}

figureOne(); figureTwo(); figureThree(); requestAnimationFrame(frame);
