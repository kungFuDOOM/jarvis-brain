// Jarvis Brain, the live page. State lives here; the stage draws it, the HUD shows it.
import {createHud} from './hud.js';
import {createLabels} from './labels.js';
import {CYCLE_SECONDS, stateAt, wrap01} from './model.js';
import {BOTS, idOf, inFilter, N} from './roster.js';
import {createStage, TIERS} from './stage.js';

const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
const mqDesktop = matchMedia('(min-width:1000px) and (min-height:560px)');
const coarse = matchMedia('(pointer: coarse)').matches;
const fatal = (msg) => {
  const p = document.createElement('p');
  p.className = 'fatal';
  p.textContent = msg;
  document.body.appendChild(p);
};

const st = {u: 0.015, paused: false, filter: 'all', sel: -1, hover: -1, sheet: false, boot: 0, bootT: 0, booting: true};
const canvas = $('#gl');
let stage;
let reduced = mqReduced.matches;

const hud = createHud({
  filter: (f) => {
    st.filter = st.filter === f ? 'all' : f;
    if (st.sel >= 0 && !inFilter(st.sel, st.filter)) select(-1);
    hud.filter(st.filter);
  },
  scrub: (u) => {
    st.u = u;
    setPaused(true);
  },
  play: () => setPaused(!st.paused),
  select: (id) => select(id),
  step: (d) => {
    // walk the bots of the current filter, wrapping round
    let i = st.sel;
    do i = (i + d + N) % N;
    while (!inFilter(i, st.filter));
    select(i);
  },
  sheet: (o) => {
    st.sheet = o;
    hud.openSheet(o);
  },
  cardHover: (o) => (overCard = o),
});
const labels = createLabels($('#labels'));
hud.filter('all');
let overCard = false;
let hoverT = 0;

function setPaused(p) {
  st.paused = p;
  hud.paused(p);
}
function select(id) {
  st.sel = id;
  st.hover = -1;
  hud.showCard(id);
  fit();
}

// ------------------------------------------------------------ the part of the screen the HUD leaves free
const rectOf = (s) => $(s).getBoundingClientRect();
let free = {x0: 0, y0: 0, x1: innerWidth, y1: innerHeight};
function fit() {
  const w = innerWidth;
  const h = innerHeight;
  const f = {x0: 6, y0: 6, x1: w - 6, y1: h - 6};
  // transforms do not matter here: only offsets, so a sheet that is still sliding in measures as open
  const top = (e) => {
    let y = 0;
    for (let n = e; n; n = n.offsetParent) y += n.offsetTop;
    return y;
  };
  const card = hud.card;
  if (mqDesktop.matches) {
    Object.assign(f, {x0: rectOf('#stats').right + 18, x1: rectOf('#right').left - 18, y0: rectOf('#top').top + 8, y1: top($('#cycle')) - 10});
  } else if (h >= 560) {
    f.y0 = rectOf('#stats').bottom + 6;
    f.y1 = (card.hidden ? top($('#cycle')) : top(card)) - 8;
  } else {
    const sal = rectOf('#top').left - 12;
    f.x0 = card.hidden ? rectOf('#stats').right + 4 : Math.max(6, sal);
    f.x1 = w - Math.max(6, w - rectOf('#top').right - 12);
    f.y0 = $('#cycle').offsetParent ? rectOf('#cycle').bottom + 4 : rectOf('#top').bottom + 4;
    f.y1 = (card.hidden ? top($('#groups')) : top(card)) - 6;
  }
  free = f;
  // the same area as if no card were open
  const y1 = mqDesktop.matches ? f.y1 : top($(h >= 560 ? '#cycle' : '#groups')) - 8;
  const x0 = !mqDesktop.matches && h < 560 ? rectOf('#stats').right + 4 : f.x0;
  stage?.resize(w, h, f, {x0, y0: f.y0, x1: f.x1, y1});
}
const relayout = () => {
  hud.layout(mqDesktop.matches);
  labels.measure();
  fit();
};

// ------------------------------------------------------------ boot: short, skippable, absent under reduced motion
const BOOT = 2.3;
const LINES = ['Waking the core', 'Linking 36 bots', 'Simulation ready'];
const endBoot = () => {
  if (!st.booting) return;
  st.booting = false;
  st.bootT = Math.max(st.bootT, BOOT * 0.72);
  document.body.classList.remove('booting');
  $('#boot').classList.add('off');
  setTimeout(() => $('#boot')?.remove(), 600);
  if (!reduced) {
    const h = $('h1');
    h.classList.add('gl');
    setTimeout(() => h.classList.remove('gl'), 600);
  }
};
$('#boot').addEventListener('pointerdown', endBoot);

// ------------------------------------------------------------ start
try {
  stage = createStage({
    canvas,
    reduced,
    tier: q.has('q') ? +q.get('q') : coarse ? 1 : 0,
    onContextLost: () => fatal('The graphics context was lost. Reload the page to restart the simulator.'),
  });
} catch (e) {
  document.body.classList.remove('booting');
  $('#boot')?.remove();
  fatal('This simulator needs WebGL 2, which is not available in this browser.');
  throw e;
}
if (reduced || q.has('noboot')) {
  st.boot = 1;
  st.bootT = 99;
  endBoot();
}
mqReduced.addEventListener('change', (e) => {
  reduced = e.matches;
  stage.setReduced(reduced);
});
let settle = 0;
addEventListener('resize', () => {
  relayout();
  // iOS can report the old safe areas while a rotation is still animating, so measure once more when it has settled
  clearTimeout(settle);
  settle = setTimeout(relayout, 350);
});
mqDesktop.addEventListener('change', relayout);
visualViewport?.addEventListener('resize', relayout);

// ------------------------------------------------------------ pointer: tap or click selects, a mouse hover previews
const at = (e) => [e.clientX, e.clientY];
const pickAt = (x, y, touch) => {
  const near = stage.pick(x, y, touch);
  const l = labels.hit(x, y, touch ? 6 : 0);
  return l > 0 && (near <= 0 || st.sel === near) ? l : near;
};
let down = null;
canvas.addEventListener('pointerdown', (e) => (down = e.isPrimary ? {x: e.clientX, y: e.clientY, t: performance.now()} : null));
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const quick = performance.now() - down.t < 600;
  down = null;
  if (moved > 9 || !quick) return;
  const id = pickAt(...at(e), e.pointerType !== 'mouse');
  select(id === st.sel ? -1 : id);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const id = pickAt(...at(e), false);
  canvas.classList.toggle('over', id >= 0);
  if (id !== st.hover) {
    st.hover = id;
    hoverT = 0;
  }
});
canvas.addEventListener('pointerleave', () => {
  st.hover = -1;
  hoverT = 0;
});
addEventListener('keydown', (e) => {
  if (st.booting) return endBoot();
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') {
    if (st.sheet) {
      st.sheet = false;
      hud.openSheet(false);
    } else if (st.sel >= 0) select(-1);
    else if (st.filter !== 'all') hud.filter((st.filter = 'all'));
  } else if (st.sheet || e.target.matches?.('input')) return;
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const d = e.key === 'ArrowRight' ? 1 : -1;
    let i = st.sel;
    do i = (i + d + N) % N;
    while (!inFilter(i, st.filter));
    select(i);
  } else if (e.key === ' ' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    setPaused(!st.paused);
  }
});

// ------------------------------------------------------------ the loop
let sim = stateAt(st.u);
function update(dt) {
  if (stage.layout && st.bootT < BOOT * 1.6) {
    st.bootT += dt;
    st.boot = Math.min(1, st.bootT / BOOT);
    if (st.booting) {
      const k = Math.min(1, st.bootT / (BOOT * 0.8));
      $('#boot .prog i').style.transform = `scaleX(${k})`;
      const line = LINES[Math.min(2, Math.floor(k * 3))];
      if ($('#bootline').textContent !== line) $('#bootline').textContent = line;
      if (k >= 1) endBoot();
    }
  }
  if (!st.paused && !st.booting) st.u = wrap01(st.u + dt / CYCLE_SECONDS);
  sim = stateAt(st.u);
  // hovering opens a preview card after a beat; leaving closes it unless the pointer went to the card itself
  hoverT += dt;
  if (st.sel < 0 && mqDesktop.matches) {
    if (st.hover >= 0 && hoverT > 0.12) hud.showCard(st.hover);
    else if (st.hover < 0 && hoverT > 0.35 && !overCard) hud.showCard(-1);
  }
  stage.update(dt, sim, {filter: st.filter, sel: st.sel, hover: st.hover, boot: st.boot});
  const v = {filter: st.filter, sel: st.sel, hover: st.hover};
  labels.update(dt, stage.screen, free, v, sim.act);
  const c = st.sel >= 0 ? st.sel : st.hover;
  hud.leader(stage.screen[Math.max(0, c)], c >= 0 && !hud.card.hidden && mqDesktop.matches);
  hud.update(dt, sim);
}

// adaptive quality: half second averages; two slow ones in a row step down a tier, and a long clean run may step back once
const perf = {t: 0, n: 0, slow: 0, good: 0, age: 0, raised: false, fps: 60};
const pinned = q.has('q');
function watch(dt) {
  if (dt > 0.25) return; // a hidden tab or a stall says nothing about the GPU
  perf.age += dt;
  perf.t += dt;
  perf.n++;
  if (perf.t < 0.5) return;
  perf.fps = perf.n / perf.t;
  perf.t = perf.n = 0;
  if (pinned || perf.age < 1) return;
  if (perf.fps < 50) {
    perf.good = 0;
    if (++perf.slow >= (perf.fps < 30 ? 1 : 2) && stage.tier < TIERS.length - 1) {
      stage.setTier(stage.tier + 1);
      perf.slow = 0;
      perf.age = 0;
    }
  } else {
    perf.slow = 0;
    if (++perf.good > 40 && perf.fps > 57 && !perf.raised && stage.tier > (coarse ? 1 : 0)) {
      perf.raised = true;
      perf.good = 0;
      perf.age = 0;
      stage.setTier(stage.tier - 1);
    }
  }
}

let last = 0;
let manual = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (manual) return;
  const real = (now - last) / 1000;
  last = now;
  watch(real);
  update(Math.min(0.1, Math.max(0, real)));
  stage.render();
}

// a small handle for the screenshot and test scripts: hold the clock, step it, find a bot on screen
window.JB = {
  st,
  stage,
  labels,
  names: BOTS.map((b) => b.name),
  get fps() {
    return perf.fps;
  },
  get free() {
    return free;
  },
  hold: (v = true) => (manual = v),
  advance(sec, render = true) {
    for (let t = 0; t < sec; t += 1 / 60) update(1 / 60);
    if (render) stage.render();
  },
  where: (name) => ({...stage.screen[idOf(name)]}),
};

const fonts = document.fonts ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]) : Promise.resolve();
fonts.then(() => {
  relayout();
  const go = () => {
    last = performance.now();
    window.JB.ready = true;
    requestAnimationFrame(frame);
  };
  stage.compile().then(go, go);
});
