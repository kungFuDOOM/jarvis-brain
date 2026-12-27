// The model: one input, the thought cycle u in 0..1, and every readout as a pure function of it. No three.js here.
// One cycle dispatches one task per bot in equal slots. A task is a pulse with six legs:
// intake -> route -> dispatch -> work -> return -> report. A pulse lasts SPAN slots, so SPAN are always in flight.
import {BOTS, GROUPS, membersOf, N} from './roster.js';

// dispatch order: coding on the even beats, the other groups dealt round robin between them
const ORDER = (() => {
  const lanes = GROUPS.map((_, g) => membersOf(g));
  const rest = [];
  const q = lanes.slice(1).map((l) => [...l]);
  while (q.some((l) => l.length)) for (const l of q) if (l.length) rest.push(l.shift());
  const code = [...lanes[0]];
  // alternate the relays and the game builders so the pulses do not walk round the ring
  const half = Math.ceil(code.length / 2);
  const mix = [];
  for (let i = 0; i < half; i++) mix.push(code[i], code[i + half]);
  const c = mix.filter((x) => x !== undefined);
  const out = [];
  while (c.length || rest.length) {
    if (rest.length) out.push(rest.shift());
    if (c.length) out.push(c.shift());
  }
  return out;
})();
export const SLOTS = ORDER.length;
export const SPAN = 4;
export const SLOT_SECONDS = 2.3;
export const CYCLE_SECONDS = SLOTS * SLOT_SECONDS;

const weightOf = (id) => 0.45 + 0.55 * Math.abs(Math.sin(id * 2.399 + 0.6));
export const TASKS = ORDER.map((bot, slot) => ({slot, bot, group: BOTS[bot].group, weight: weightOf(bot)}));
export const SLOT_OF = Array.from({length: N}, (_, id) => ORDER.indexOf(id));

export const LEGS = [
  {id: 'intake', name: 'Intake', a: 0, b: 0.14},
  {id: 'route', name: 'Route', a: 0.14, b: 0.24},
  {id: 'dispatch', name: 'Dispatch', a: 0.24, b: 0.42},
  {id: 'work', name: 'Work', a: 0.42, b: 0.72},
  {id: 'return', name: 'Return', a: 0.72, b: 0.88},
  {id: 'report', name: 'Report', a: 0.88, b: 1},
];
const DISPATCH_AT = LEGS[2].a;
export const wrap01 = (u) => ((u % 1) + 1) % 1;
const legOf = (p) => {
  const i = Math.max(0, LEGS.findIndex((l) => p < l.b));
  return {leg: i, k: (p - LEGS[i].a) / (LEGS[i].b - LEGS[i].a)};
};

// pulses alive at u, newest first, as [slot, phase]. Slot i dispatches at exactly u = i / SLOTS.
export const pulsesAt = (u) => {
  const y = (wrap01(u) * SLOTS + DISPATCH_AT * SPAN) % SLOTS;
  const k = Math.floor(y);
  return Array.from({length: SPAN}, (_, n) => [(k - n + SLOTS) % SLOTS, Math.min(0.999999, (y - k + n) / SPAN)]);
};
const envelope = (p) => Math.sin(Math.PI * p) ** 2;
const rawLoad = (u) => pulsesAt(u).reduce((s, [i, p]) => s + TASKS[i].weight * envelope(p), 0);
const CURVE = Array.from({length: 361}, (_, i) => rawLoad(i / 360));
const PEAK = Math.max(...CURVE);
export const LOAD_CURVE = CURVE.map((v) => v / PEAK);

const smooth = (x) => x * x * (3 - 2 * x);
export function stateAt(uIn) {
  const u = wrap01(uIn);
  const tracked = Math.min(SLOTS - 1, Math.floor(u * SLOTS));
  const act = new Float32Array(N); // how lit each bot is
  const groupLoad = new Float32Array(GROUPS.length);
  const legByBot = new Map();
  let core = 0;
  let raw = 0;
  const live = pulsesAt(u).map(([slot, p]) => {
    const t = TASKS[slot];
    const {leg, k} = legOf(p);
    const e = t.weight * envelope(p);
    raw += e;
    groupLoad[t.group] += e / PEAK;
    const id = LEGS[leg].id;
    if (id === 'intake') core = Math.max(core, smooth(k) * 0.5);
    if (id === 'route') core = Math.max(core, 0.5 + 0.5 * Math.sin(Math.PI * k));
    if (id === 'dispatch') {
      core = Math.max(core, 0.5 * (1 - k));
      act[t.bot] = 0.55 * k;
    }
    if (id === 'work') act[t.bot] = 0.55 + 0.45 * smooth(Math.min(1, k * 4));
    if (id === 'return') act[t.bot] = 1 - 0.7 * k;
    if (id === 'report') {
      act[t.bot] = 0.3 * (1 - k);
      core = Math.max(core, 0.4 * Math.sin(Math.PI * k));
    }
    const o = {slot, bot: t.bot, group: t.group, leg, k, p, tracked: slot === tracked};
    legByBot.set(t.bot, o);
    return o;
  });
  live.sort((a, b) => b.p - a.p);
  act[0] = core;
  return {u, tracked, bot: TASKS[tracked].bot, live, legByBot, act, core, groupLoad, load: raw / PEAK, routed: tracked + 1, inFlight: live.length};
}

// what the info card says about one bot at u. All of it follows from the cycle, so it is simulated by construction.
export function statusOf(id, s) {
  const acts = BOTS[id].acts;
  if (id === 0) {
    const t = s.live.find((l) => l.tracked) || s.live[0];
    return {status: s.core > 0.45 ? 'Routing' : 'Listening', tone: 'on', activity: acts[Math.floor(s.u * SLOTS) % acts.length], leg: t.leg, k: t.k, next: null, load: s.load, target: t.bot};
  }
  const l = s.legByBot.get(id);
  const x = s.u * SLOTS;
  const wait = (((SLOT_OF[id] - x) % SLOTS) + SLOTS) % SLOTS;
  const activity = acts[Math.floor(x / SLOTS * 3 + id * 0.37) % acts.length];
  if (l) {
    const name = ['Task incoming', 'Being assigned', 'Receiving task', 'Working', 'Sending result', 'Reported'][l.leg];
    return {status: name, tone: l.leg === 3 ? 'work' : 'on', activity, leg: l.leg, k: l.k, load: s.act[id], next: null};
  }
  const queued = wait < 5;
  return {status: queued ? 'Up next' : 'Background work', tone: queued ? 'on' : 'idle', activity, leg: -1, k: 0, load: 0.12 + 0.1 * Math.abs(Math.sin(id * 1.7 + x * 0.35)), next: Math.ceil(wait * SLOT_SECONDS)};
}
