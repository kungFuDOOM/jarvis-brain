// Where every bot sits. The orbits are designed on the screen, in pixels, for the free area the HUD leaves, and then
// projected back into the 3D scene. That way rows keep their distance at the back as well as at the front, the core
// stays clear, and bots are spaced evenly along an orbit at every turn of the camera.
//   tower  : tall screens. Four flat rings, two above the core and two below it, so eight evenly spaced rows.
//   orrery : wide screens. Three concentric rings, or two long ones when the screen is as low as a phone on its side.
// An orbit always faces the camera; turning the view moves the bots along it. Pure numbers, no three.js.
import {BOTS, GROUPS, idOf, membersOf, N} from './roster.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const g = (id) => GROUPS.findIndex((x) => x.id === id);
const ids = (...names) => names.map(idOf);
// Mind Place sits between ClaudeBot and p-cBot so their violet ties stay short
const RELAYS = ids('ClaudeBot', 'Mind Place', 'p-cBot', 'Gemini Bot', 'Backupr', 'Comfy', 'Supr', 'Fairway');
const BUILDERS = ids('Swimr', 'golfr', 'motd', 'Drivr', 'FPSbot', 'Scapr', 'Honr', 'robjamBot', 'GtaBot');
const all = (id) => [g(id), membersOf(g(id))];
const SAMPLES = 240;

// rings in px: half width a, half height b, centre height cy (down is positive), corner fullness n (2 is an ellipse)
function tower(w, h) {
  const R0 = clamp(Math.min(w * 0.125, h * 0.095), 34, 92); // radius of the core's shell
  const node = clamp(Math.min(w * 0.0385, h * 0.0268), 12, 25);
  const top = node * 1.3 + 2;
  const bottom = node * 1.3 + 20;
  const gap = 2 * (R0 * 1.42 + node * 1.15);
  const s = (h - top - bottom - gap) / 6; // one row to the next
  const a = w / 2 - node * 1.3 - 8;
  const ring = (cy, sets, turn, k = 1) => ({a: a * k, b: s / 2, cy, n: 2.5, sets, turn});
  return {
    kind: 'tower', fov: 30, el: 15, R: R0, node, cy: (top - bottom) / 2, unit: a / 2.85,
    rings: [
      ring(-gap / 2 - 2.5 * s, [all('sales'), all('crypto')], 0.02, 0.97),
      ring(-gap / 2 - 0.5 * s, [[g('coding'), RELAYS]], -0.045),
      ring(gap / 2 + 0.5 * s, [[g('coding'), BUILDERS]], 0.03),
      ring(gap / 2 + 2.5 * s, [all('others'), all('crew')], 0.055, 0.97),
    ],
  };
}
function orrery(w, h) {
  const low = h < 430;
  const node = low ? clamp(h * 0.049, 12, 17) : clamp(Math.min(w * 0.0265, h * 0.031), 17, 27);
  const top = node * 1.3 + (low ? 16 : 4);
  const bottom = node * 1.3 + 20;
  const a = Math.min(w / 2 - node * 1.3 - (low ? 46 : 26), ((h - top - bottom) / 2) * 2.9);
  const b = Math.min((h - top - bottom) / 2, a * 0.84); // never face-on, or the depth is gone
  const base = {kind: 'orrery', cy: (top - bottom) / 2, node, unit: a / 5.6, fov: 30};
  if (low) {
    const R = b * 0.3;
    return {...base, el: 34, R, rings: [
      {a, b, cy: 0, n: 2.7, sets: [[g('coding'), [...RELAYS, ...BUILDERS]], all('crypto')], turn: 0.3},
      {a: a * 0.69, b: b * 0.555, cy: 0, n: 2.5, sets: [all('sales'), all('others'), all('crew')], turn: 0.02},
    ]};
  }
  const R = Math.min(b, a) * 0.235;
  const inner = R * 1.5 + node * 1.25 + 8;
  const wide = (k) => 1 + (a / b - 1) * k;
  return {...base, el: clamp(((Math.asin(Math.min(1, b / a)) * 180) / Math.PI) * 0.9, 34, 56), R, rings: [
    {a, b, cy: 0, n: 2.15, sets: [[g('coding'), [...RELAYS, ...BUILDERS]]], turn: -0.06},
    {a: ((b + inner) / 2) * wide(0.95), b: (b + inner) / 2, cy: 0, n: 2.1, sets: [all('sales'), all('crew')], turn: 0.05},
    {a: inner * wide(0.85), b: inner, cy: 0, n: 2, sets: [all('crypto'), all('others')], turn: 0.12},
  ]};
}

/** w, h: the free area in px. H: the canvas height. */
export function layoutFor(w, h, H) {
  const D = w / h < 1 ? tower(w, h) : orrery(w, h);
  const el = (D.el * Math.PI) / 180;
  const sn = Math.sin(el);
  const cs = Math.cos(el);
  const f = H / 2 / Math.tan((D.fov * Math.PI) / 360);
  const d = f / D.unit; // camera distance at which one unit at the core is D.unit px
  let depth = 0;
  const slot = BOTS.map(() => null);
  const arcs = [];
  const rings = D.rings.map((q, ri) => {
    const y = -q.cy / (D.unit * cs); // the ring's height in the scene
    // a screen point on the ring's plane, back into the scene (camera frame: x right, z toward the viewer)
    const back = (sx, down) => {
      const v = -down;
      const z = (f * y * cs - v * (d - y * sn)) / (f * sn - v * cs);
      return [(sx * (d - y * sn - z * cs)) / f, y, z, (d - y * sn - z * cs) / d];
    };
    // walk the outline finely, then resample it by equal steps of screen length per node size
    const pts = [];
    const len = [0];
    const M = 1440;
    for (let i = 0; i <= M; i++) {
      const t = (i / M) * TAU;
      const p = (c) => Math.sign(c) * Math.abs(c) ** (2 / q.n);
      // the back of a ring is drawn a little narrower than its front: that reads as perspective
      const sx = q.a * p(Math.sin(t)) * (0.955 + 0.045 * p(Math.cos(t)));
      const down = q.cy + q.b * p(Math.cos(t));
      const o = back(sx, down);
      pts.push(o);
      if (i) len.push(len[i - 1] + Math.hypot(sx - pts[i - 1].sx, down - pts[i - 1].sy) * (0.5 + 0.5 * o[3]));
      o.sx = sx;
      o.sy = down;
    }
    const path = new Float32Array((SAMPLES + 1) * 3);
    let j = 0;
    for (let i = 0; i <= SAMPLES; i++) {
      const L = (len[M] * i) / SAMPLES;
      while (j < M - 1 && len[j + 1] < L) j++;
      const k = clamp((L - len[j]) / Math.max(1e-9, len[j + 1] - len[j]), 0, 1);
      for (let c = 0; c < 3; c++) path[i * 3 + c] = pts[j][c] + (pts[j + 1][c] - pts[j][c]) * k;
      depth = Math.max(depth, Math.abs(path[i * 3 + 1] * sn + path[i * 3 + 2] * cs));
    }
    // every bot on the ring gets the same share of its length, whichever group it is in
    const n = q.sets.reduce((s, [, m]) => s + m.length, 0);
    let at = 0;
    for (const [group, members] of q.sets) {
      members.forEach((id, i) => (slot[id] = {ring: ri, s: q.turn + (at + i) / n}));
      const whole = members.length === n;
      arcs.push({ring: ri, group, members, mid: q.turn + (at + (members.length - 1) / 2) / n, half: whole ? 1 : (members.length - 0.3) / n / 2});
      at += members.length;
    }
    return {path, y, px: len[M]};
  });
  const pad = D.kind === 'tower' ? Math.min(...rings.map((r) => r.y)) - 0.7 : -1.1;
  return {
    kind: D.kind, low: h < 430 && D.kind === 'orrery', fov: D.fov, el: D.el, d, f, unit: D.unit, node: D.node, cy: D.cy, coreK: D.R / (1.06 * D.unit), depth,
    // the projector pad stays inside the free area too
    floorY: pad, floorR: D.kind === 'tower' ? 3 : (h / 2 - Math.abs(D.cy) + pad * cs * D.unit - 6) / (sn * D.unit), w, h, rings, arcs, slot,
  };
}

/** The point at share s of a ring, in the camera frame. s = 0 is the front, growing to the right. */
export function pointAt(ring, s, out) {
  const x = (((s % 1) + 1) % 1) * SAMPLES;
  const i = Math.min(SAMPLES - 1, Math.floor(x));
  const k = x - i;
  const p = ring.path;
  for (let c = 0; c < 3; c++) out[c] = p[i * 3 + c] + (p[i * 3 + 3 + c] - p[i * 3 + c]) * k;
  return out;
}

/** Screen position (px from the centre) and size of every bot at camera angle theta: the home view, without three.js. */
export function project(L, theta) {
  const el = (L.el * Math.PI) / 180;
  const p = [0, 0, 0];
  const out = [{x: 0, y: 0, r: 1.12 * L.coreK * L.unit, front: 1, vis: 1}];
  for (let i = 1; i < N; i++) {
    pointAt(L.rings[L.slot[i].ring], L.slot[i].s - theta / TAU, p);
    const z = L.d - p[1] * Math.sin(el) - p[2] * Math.cos(el);
    out.push({x: (p[0] * L.f) / z, y: (-(p[1] * Math.cos(el) - p[2] * Math.sin(el)) * L.f) / z, r: (L.node * L.d) / z, front: clamp((L.d - z) / L.depth / 2 + 0.5, 0, 1), vis: 1});
  }
  return out;
}
export {SAMPLES};
