// Label placement with collision avoidance. A few times a second every label tries a set of spots around its node and
// takes the first that clears the labels already placed, every other node, the core and the HUD. If none is left it may
// ask one neighbour to move over. Between solves labels ride along with their nodes.
import {BOTS, colorOf, N} from './roster.js';

// spot = [horizontal anchor, vertical anchor]: the label's centre sits h label widths and v node radii off the node
const SPOTS = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.3, 1], [-0.3, 1], [0.3, -1], [-0.3, -1], [0.15, 1], [-0.15, 1], [0.15, -1], [-0.15, -1], [0.42, 0.95], [-0.42, 0.95], [0.42, -0.95], [-0.42, -0.95], [0.58, 0.75], [-0.58, 0.75], [0.58, -0.75], [-0.58, -0.75]];
const GAP = 2;
export function rectOf(l, s, spot, out) {
  const [h, v] = SPOTS[spot];
  const r = s.r * 1.02 + GAP;
  if (v === 0) {
    out[0] = h > 0 ? s.x + r + 1 : s.x - r - 1 - l.w;
    out[1] = s.y - l.h / 2;
  } else {
    out[0] = s.x + h * l.w - l.w / 2;
    out[1] = v > 0 ? s.y + r * v : s.y - r * -v - l.h;
  }
  return out;
}

/** ls: [{w, h, on, spot}], screen: [{x, y, r, front, vis}]. Sets on and spot. Pure, so it can be checked without a page. */
export function solveLabels(ls, screen, free, v, act) {
  const core = screen[0];
  const boxes = Array.from({length: N}, () => null);
  const tmp = [0, 0];
  // is this spot clear of everything that does not move: HUD, core, nodes
  const clear = (i, spot) => {
    const l = ls[i];
    const s = screen[i];
    const [x, y] = rectOf(l, s, spot, tmp);
    const x1 = x + l.w;
    const y1 = y + l.h;
    if (x < free.x0 + 1 || x1 > free.x1 - 1 || y < free.y0 || y1 > free.y1) return null;
    const near = (n, k) => Math.hypot(Math.max(x - n.x, 0, n.x - x1), Math.max(y - n.y, 0, n.y - y1)) < n.r * k;
    if (core.vis > 0.3 && near(core, 1.12)) return null;
    for (let j = 1; j < N; j++) if (screen[j].vis > 0.25 && near(screen[j], j === i ? 0.78 : 0.98)) return null;
    return [x, y, x1, y1];
  };
  const hits = (b, skip) => {
    const out = [];
    for (let j = 1; j < N; j++) {
      const p = boxes[j];
      if (p && j !== skip && b[0] < p[2] + 3 && b[2] > p[0] - 3 && b[1] < p[3] + 1.5 && b[3] > p[1] - 1.5) out.push(j);
    }
    return out;
  };
  const order = [];
  for (let i = 1; i < N; i++) {
    if (screen[i].vis < 0.5 || screen[i].r < 2) continue;
    // selected first, then hovered, then whoever is working, then the nearest; a label already up gets a head start
    order.push([(i === v.sel ? 100 : 0) + (i === v.hover ? 50 : 0) + act[i] * 0.6 + screen[i].front + (ls[i].on ? 0.8 : 0), i]);
  }
  order.sort((a, b) => b[0] - a[0]);
  const opts = new Map();
  const spots = Array(N).fill(-1);
  for (const [, i] of order) {
    const l = ls[i];
    const seq = SPOTS.map((_, k) => k);
    if (l.on && l.spot >= 0 && i !== v.sel) seq.unshift(...seq.splice(l.spot, 1));
    const list = seq.map((k) => [k, clear(i, k)]).filter((o) => o[1]);
    // the selected bot is always named, even in a crowd
    if (i === v.sel && !list.length) list.push([0, (([x, y]) => [x, y, x + l.w, y + l.h])(rectOf(l, screen[i], 0, tmp))]);
    opts.set(i, list);
  }
  const place = (i, depth, locked) => {
    for (const [k, b] of opts.get(i)) if (!hits(b, i).length) return ((boxes[i] = b), (spots[i] = k), true);
    if (depth <= 0) return false;
    for (const [k, b] of opts.get(i)) {
      const h = hits(b, i);
      if (h.length !== 1 || locked.includes(h[0]) || h[0] === v.sel) continue;
      const j = h[0];
      const keep = [boxes[j], spots[j]];
      boxes[i] = b;
      spots[i] = k;
      boxes[j] = null;
      if (place(j, depth - 1, [...locked, i])) return true;
      [boxes[j], spots[j]] = keep;
      boxes[i] = null;
      spots[i] = -1;
    }
    return false;
  };
  for (const [, i] of order) place(i, 3, [i]);
  for (let i = 1; i < N; i++) {
    ls[i].on = spots[i] >= 0;
    if (ls[i].on) ls[i].spot = spots[i];
  }
}

export function createLabels(root) {
  const els = BOTS.map((b) => {
    const e = document.createElement('span');
    e.textContent = b.id ? b.name : 'JARVIS';
    e.style.setProperty('--c', colorOf(b.id));
    if (!b.id) e.className = 'core';
    root.appendChild(e);
    return {e, w: 0, h: 0, spot: -1, cur: -1, on: false, up: false, sel: false, t: 1};
  });
  const measure = () => {
    for (const l of els) {
      l.w = l.e.offsetWidth;
      l.h = l.e.offsetHeight;
    }
  };
  let clock = 1;
  const tmp = [0, 0];
  const update = (dt, screen, free, v, act) => {
    for (let i = 1; i < N; i++) {
      const sel = i === v.sel;
      if (els[i].sel !== sel) {
        els[i].sel = sel;
        els[i].e.classList.toggle('sel', sel);
        els[i].w = els[i].e.offsetWidth;
        els[i].h = els[i].e.offsetHeight;
        clock = 1;
      }
    }
    clock += dt;
    if (clock > 0.12) {
      clock = 0;
      solveLabels(els, screen, free, v, act);
    }
    for (let i = 0; i < N; i++) {
      const l = els[i];
      const s = screen[i];
      let o;
      if (i === 0) {
        tmp[0] = s.x - l.w / 2;
        tmp[1] = s.y + s.r * 0.5 - (s.r < 45 ? 4 : 0);
        l.on = v.filter === 'all' || v.filter === 'mind';
        o = l.on && v.sel <= 0 ? 0.95 : 0;
      } else {
        // a label that changes sides fades out, moves, and fades back in
        l.t += dt;
        if (l.spot !== l.cur && l.spot >= 0) {
          if (l.up) {
            l.up = false;
            l.t = 0;
          } else if (l.t > 0.13) l.cur = l.spot;
        }
        l.up = l.on && l.spot === l.cur;
        rectOf(l, s, Math.max(0, l.cur), tmp);
        o = l.up ? 0.72 + 0.28 * s.front : 0;
      }
      l.e.style.opacity = o.toFixed(2);
      l.e.style.transform = `translate3d(${tmp[0].toFixed(1)}px,${tmp[1].toFixed(1)}px,0)`;
      l.x = tmp[0];
      l.y = tmp[1];
    }
  };
  // a tap on a label counts as a tap on its bot
  const hit = (x, y, slop) => els.findIndex((l, i) => i > 0 && l.up && x > l.x - 2 && x < l.x + l.w + 2 && y > l.y - slop && y < l.y + l.h + slop);
  return {measure, update, hit, els};
}
