#!/usr/bin/env node
// Static checks: the model's invariants, the roster, and the copy and privacy rules. Needs no browser.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ICONS} from '../src/jarvis-brain/icons.js';
import {solveLabels} from '../src/jarvis-brain/labels.js';
import {layoutFor, project} from '../src/jarvis-brain/layout.js';
import {SLOTS, SPAN, stateAt, statusOf, TASKS} from '../src/jarvis-brain/model.js';
import {BOTS, GROUPS, membersOf, MIND_CREW, N} from '../src/jarvis-brain/roster.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0;
const ok = (c, m) => {
  if (!c) bad++;
  console.log(c ? 'PASS' : 'FAIL', m);
};
const want = {
  coding: 'ClaudeBot,p-cBot,Backupr,Gemini Bot,Swimr,golfr,motd,Drivr,FPSbot,Scapr,Honr,Comfy,robjamBot,Supr,GtaBot,Fairway,Mind Place',
  sales: 'Scoutr,Pitchr,Closr,Onboardr,Deckr',
  crypto: 'Coinr,Printr,Moddr,Mintr',
  others: 'Crawlr,Directr,Sponsr,Instagramr',
  crew: 'E.D.I.T.H.,F.R.I.D.A.Y.,Ultron,DUM-E,U,Falcon',
};
GROUPS.forEach((g, i) => ok(membersOf(i).map((id) => BOTS[id].name).sort().join() === want[g.id].split(',').sort().join(), `roster: ${g.id} has its ${membersOf(i).length} bots`));
ok(new Set(BOTS.map((b) => b.name)).size === N && BOTS.every((b) => ICONS[b.name] && b.acts.length === 3 && b.role), `${N} unique names, each with an icon, a role and 3 activities`);
ok(MIND_CREW.map((i) => BOTS[i].name).sort().join() === 'ClaudeBot,Jarvis,Mind Place,p-cBot', 'Mind Place crew links existing nodes');
ok(SLOTS === N - 1 && new Set(TASKS.map((t) => t.bot)).size === N - 1, 'every teammate gets one task per cycle');
let jump = 0;
let live = true;
let words = true;
let prev = stateAt(0);
for (let i = 1; i <= 20000; i++) {
  const s = stateAt(i / 20000);
  jump = Math.max(jump, Math.abs(s.load - prev.load));
  live &&= s.inFlight === SPAN && s.load >= 0 && s.load <= 1.001;
  if (i % 200 === 0) for (let b = 0; b < N; b++) words &&= !!statusOf(b, s).status && !!statusOf(b, s).activity;
  prev = s;
}
ok(live, `${SPAN} tasks in flight at every instant, load within 0..1`);
ok(jump < 0.01, `load is continuous and loops, largest step ${jump.toFixed(4)}`);
ok(words, 'every bot has a status and an activity all through the cycle');
// spacing, over a full turn of the camera: bots clear of each other, of the core and of the edges, and named
const width = (n, px) => [...n].reduce((t, c) => t + (/[.\-ilIjt ]/.test(c) ? 0.36 : /[A-Zmw]/.test(c) ? 0.68 : 0.57), 0) * px;
for (const [name, w, h, H, px, least] of [['phone portrait', 428, 588, 956, 12, 34], ['phone Safari', 428, 474, 780, 12, 32], ['phone landscape', 766, 306, 440, 12, 34], ['desktop', 810, 726, 900, 13.5, 35], ['wide desktop', 1290, 906, 1080, 13.5, 35]]) {
  const L = layoutFor(w, h, H);
  const ls = BOTS.map((b) => ({w: width(b.name, px) + 8, h: 18, on: false, spot: -1}));
  const free = {x0: -w / 2, x1: w / 2, y0: -h / 2 - L.cy, y1: h / 2 - L.cy};
  let pair = 9;
  let core = 9;
  let out = 0;
  let up = 99;
  for (let k = 0; k < 180; k++) {
    const p = project(L, (k / 180) * Math.PI * 2);
    for (let i = 1; i < N; i++) {
      core = Math.min(core, (Math.hypot(p[i].x, p[i].y) - p[i].r * 0.75) / p[0].r);
      if (p[i].x - p[i].r < free.x0 || p[i].x + p[i].r > free.x1 || p[i].y - p[i].r < free.y0 || p[i].y + p[i].r > free.y1) out++;
      for (let j = i + 1; j < N; j++) pair = Math.min(pair, Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y) / (p[i].r + p[j].r));
    }
    solveLabels(ls, p, free, {sel: -1, hover: -1}, new Float32Array(N));
    up = Math.min(up, ls.filter((l, i) => i && l.on).length);
  }
  ok(pair >= 1 && core > 1.1 && !out, `${name} (${L.kind}): closest pair ${pair.toFixed(2)} radii sums apart, core clearance ${core.toFixed(2)}, ${out} off the edge`);
  ok(up >= least, `${name}: at least ${up} of 36 labels fit at every angle`);
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
ok(html.length < 1048576, `index.html is ${(html.length / 1024).toFixed(0)} KB`);
const srcDir = path.join(ROOT, 'src/jarvis-brain');
const own = [...fs.readdirSync(srcDir).map((f) => path.join(srcDir, f)), path.join(ROOT, 'README.md'), path.join(ROOT, 'package.json')].map((f) => [path.basename(f), fs.readFileSync(f, 'utf8')]);
const scan = (name, re, texts) => {
  const hits = texts.flatMap(([f, t]) => [...new Set(t.match(re) || [])].map((x) => `${f}: ${x}`));
  ok(!hits.length, `no ${name}${hits.length ? ` -> ${hits.slice(0, 5).join(' , ')}` : ''}`);
};
const page = [['index.html', html.replace(/base64,[A-Za-z0-9+/=]+/g, '')]];
scan('em or en dashes', /[\u2013\u2014]|&[mn]dash;/g, own);
scan('dashes in the built page', /[\u2013\u2014]|&[mn]dash;/g, page);
scan('emails', /[\w.+-]+@[\w-]+\.(com|org|net|io|dev|me)\b/g, [...own, ...page]);
scan('phone numbers', /\+?\d{1,2}[ -]\(?\d{3}\)?[ -]\d{3}[ -]\d{4}/g, [...own, ...page]);
scan('keys or tokens', /(sk-[a-zA-Z0-9]{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|0x[a-fA-F0-9]{40}\b)/g, [...own, ...page]);
// jcgt.org is a paper cited in a three.js shader comment, never fetched
scan('remote URLs in the page', /https?:\/\/(?!www\.w3\.org|jcgt\.org)[^\s"'`)]+/g, page);
process.exit(bad ? 1 : 0);
