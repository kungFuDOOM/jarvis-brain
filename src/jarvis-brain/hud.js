// The DOM side: readouts, groups, thought cycle strip, info card, roster sheet. It renders state and reports intent;
// it never changes the state itself.
import {svgIcon} from './icons.js';
import {LEGS, LOAD_CURVE, SPAN, statusOf, TASKS} from './model.js';
import {BOTS, colorOf, CREW_LINK, GROUPS, groupLabel, idOf, membersOf, MIND_CREW, N} from './roster.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, cls, html = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.innerHTML = html;
  return e;
};
const setText = (e, t) => {
  if (e.textContent !== t) e.textContent = t;
};
const pad = (n) => String(n).padStart(2, '0');

export function createHud(on) {
  const body = document.body;
  // ---- groups
  const nav = $('#groups');
  const mk = (id, name, count, color, label) => {
    const b = el('button', '', `<i class="dot"></i><span>${name}</span><span class="ct">${count}</span><i class="bar"></i>`);
    b.type = 'button';
    b.dataset.g = id;
    b.style.setProperty('--c', color);
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', label);
    b.onclick = () => on.filter(id);
    nav.appendChild(b);
    return b;
  };
  const groupBtns = [mk('all', 'All', N - 1, '#35cdff', 'Show all bots')];
  GROUPS.forEach((g, i) => groupBtns.push(mk(g.id, g.name, membersOf(i).length, g.color, `Isolate ${g.blurb}`)));
  groupBtns.push(mk(CREW_LINK.id, CREW_LINK.name, MIND_CREW.length, CREW_LINK.color, `Isolate ${CREW_LINK.blurb}`));
  const rosterBtn = el('button', 'roster', `${svgIcon('Mind Place').replace(/d="[^"]+"/, 'd="M4 6h.1M8.500 6H20M4 12h.1M8.500 12H20M4 18h.1M8.500 18H20"')}<span>Roster</span>`);
  rosterBtn.type = 'button';
  rosterBtn.onclick = () => on.sheet(true);
  nav.appendChild(rosterBtn);

  // ---- cycle strip
  const ticks = TASKS.map((t) => {
    const i = el('i');
    i.style.setProperty('--c', colorOf(t.bot));
    $('#ticks').appendChild(i);
    return i;
  });
  const scrub = $('#scrub');
  scrub.oninput = () => on.scrub(scrub.value / 1000.001);
  $('#play').onclick = () => on.play();
  const ticker = $('#ticker');

  // ---- load chart
  const pts = LOAD_CURVE.map((v, i) => `${i} ${(98 - v * 92).toFixed(1)}`);
  $('.chart .line').setAttribute('d', `M${pts.join('L')}`);
  $('.chart .area').setAttribute('d', `M0 100L${pts.join('L')}L360 100Z`);
  const chart = $('.chart');
  const now = $('.chart .now');
  chart.style.cursor = 'pointer';
  chart.addEventListener('pointerdown', (e) => {
    const r = chart.getBoundingClientRect();
    on.scrub(Math.min(0.9999, Math.max(0, (e.clientX - r.left) / r.width)));
  });
  const rows = Array.from({length: SPAN}, () => {
    const li = el('li', '', '<b></b><span></span><i></i>');
    $('#trace').appendChild(li);
    return li;
  });

  // ---- info card
  const card = $('#card');
  const legs = $('.legs', card);
  LEGS.forEach((l) => legs.appendChild(el('li', '', l.name)));
  $('[data-act=close]', card).onclick = () => on.select(-1);
  $('[data-act=prev]', card).onclick = () => on.step(-1);
  $('[data-act=next]', card).onclick = () => on.step(1);
  let shown = -1;
  const fill = (id) => {
    const b = BOTS[id];
    card.style.setProperty('--c', colorOf(id));
    $('.badge', card).innerHTML = svgIcon(b.name);
    $('h3', card).textContent = b.name;
    $('.grp', card).innerHTML = `${id ? groupLabel(id) : 'Lead core'}${MIND_CREW.includes(id) ? ' <em>· Mind Place crew</em>' : ''}`;
    $('.role', card).textContent = b.role;
    card.setAttribute('aria-label', `${b.name}, simulated info`);
  };
  // swipe down to dismiss on phones
  let sw = null;
  card.addEventListener('pointerdown', (e) => (sw = e.pointerType === 'mouse' ? null : {y: e.clientY, x: e.clientX}));
  card.addEventListener('pointerup', (e) => {
    if (sw && e.clientY - sw.y > 50) on.select(-1);
    else if (sw && Math.abs(e.clientX - sw.x) > 70) on.step(e.clientX < sw.x ? 1 : -1);
    sw = null;
  });
  card.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && on.cardHover(true));
  card.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && on.cardHover(false));

  // ---- roster sheet
  const sheet = $('#sheet');
  const roster = $('#roster');
  const live = [];
  const section = (name, color, ids) => {
    const h = el('h4', '', name);
    h.style.setProperty('--c', color);
    const g = el('div', 'grid');
    for (const id of ids) {
      const b = el('button', '', `${svgIcon(BOTS[id].name)}<span>${BOTS[id].name}</span><i></i>`);
      b.type = 'button';
      b.style.setProperty('--c', colorOf(id));
      b.onclick = () => {
        on.sheet(false);
        on.select(id);
      };
      g.appendChild(b);
      live.push([id, b]);
    }
    roster.append(h, g);
  };
  section('Lead core', colorOf(0), [0]);
  GROUPS.forEach((g, i) => section(g.blurb, g.color, membersOf(i)));
  section('Mind Place crew, linked across groups', CREW_LINK.color, MIND_CREW);
  $$('[data-act=sheet-close]').forEach((b) => (b.onclick = () => on.sheet(false)));
  const sigHome = $('#signals');
  const sigSheet = $('#sheet-signals');
  const tab = (name) => {
    $$('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    roster.hidden = name !== 'roster';
    sigSheet.hidden = name !== 'signals';
  };
  $$('[data-tab]').forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
  let lastFocus = null;

  // ---- the leader line from a bot to its card, desktop only
  const leader = $('#leader');
  const poly = $('polyline', leader);
  const knob = $('circle', leader);

  const bound = Object.fromEntries(['routed', 'load', 'flight'].map((k) => [k, $(`[data-b=${k}]`)]));
  const clock = $('#clock');
  let acc = 1;
  return {
    card,
    layout(desktop) {
      // the two signal panels live in the left column on desktop and inside the sheet on phones
      for (const p of [$('#p-load'), $('#p-trace')]) (desktop ? sigHome : sigSheet).appendChild(p);
      if (desktop) tab('roster');
    },
    openSheet(o) {
      if (o) {
        lastFocus = document.activeElement;
        sheet.hidden = false;
        tab('roster');
        $('[data-tab=roster]').focus({preventScroll: true});
      } else {
        sheet.hidden = true;
        lastFocus?.focus?.({preventScroll: true});
      }
    },
    showCard(id) {
      if (id === shown) return;
      shown = id;
      card.hidden = id < 0;
      if (id >= 0) fill(id);
      body.classList.toggle('carded', id >= 0);
      acc = 1;
    },
    paused(p) {
      body.classList.toggle('paused', p);
      $('#play').setAttribute('aria-label', p ? 'Play the thought cycle' : 'Pause the thought cycle');
    },
    filter(f) {
      groupBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.g === f)));
    },
    leader(s, on_) {
      leader.classList.toggle('on', on_);
      if (!on_) return;
      const r = card.getBoundingClientRect();
      const y = r.top + 40;
      const dx = r.left - s.x;
      const a = Math.atan2(y - s.y, dx - 40);
      const x0 = s.x + Math.cos(a) * s.r * 1.55;
      const y0 = s.y + Math.sin(a) * s.r * 1.55;
      poly.setAttribute('points', `${x0.toFixed(1)},${y0.toFixed(1)} ${(r.left - 34).toFixed(1)},${y} ${r.left - 1},${y}`);
      knob.setAttribute('cx', x0.toFixed(1));
      knob.setAttribute('cy', y0.toFixed(1));
      leader.style.setProperty('--c', colorOf(shown));
    },
    update(dt, s) {
      acc += dt;
      if (acc < 0.1) return;
      acc = 0;
      const d = new Date();
      setText(clock, `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`);
      setText(bound.routed, pad(s.routed));
      setText(bound.load, String(Math.round(s.load * 100)));
      setText(bound.flight, String(s.inFlight));
      ticks.forEach((t, i) => {
        const c = i === s.tracked ? 'now' : i < s.tracked ? 'done' : '';
        if (t.className !== c) t.className = c;
      });
      if (document.activeElement !== scrub) scrub.value = Math.round(s.u * 1000);
      const t = s.live.find((l) => l.tracked) || s.live[0];
      ticker.style.setProperty('--c', colorOf(t.bot));
      setText(ticker.firstElementChild, BOTS[t.bot].name);
      setText(ticker.lastElementChild, statusOf(t.bot, s).activity);
      now.style.left = `${s.u * 100}%`;
      now.firstElementChild.style.top = `${98 - s.load * 92}%`;
      s.live.forEach((l, i) => {
        const r = rows[i];
        r.style.setProperty('--c', colorOf(l.bot));
        r.style.setProperty('--k', l.p.toFixed(3));
        setText(r.children[0], BOTS[l.bot].name);
        setText(r.children[1], LEGS[l.leg].name);
      });
      groupBtns.forEach((b, i) => {
        const v = i === 0 ? s.load : i <= GROUPS.length ? s.groupLoad[i - 1] : Math.max(...MIND_CREW.slice(1).map((id) => s.act[id]));
        b.lastElementChild.style.transform = `scaleX(${Math.min(1, v).toFixed(3)})`;
      });
      if (!sheet.hidden) for (const [id, b] of live) b.classList.toggle('live', s.legByBot.has(id));
      if (shown >= 0) {
        const c = statusOf(shown, s);
        card.classList.toggle('idle', c.tone === 'idle');
        card.classList.toggle('work', c.tone === 'work');
        setText($('.act', card), c.activity);
        setText($('.st', card), c.status);
        setText($('.eta', card), shown === 0 ? `Now with ${BOTS[c.target].name}` : c.next !== null ? `Next task in ${c.next} s` : `Load ${Math.round(c.load * 100)}%`);
        [...legs.children].forEach((li, i) => {
          li.style.setProperty('--k', i < c.leg ? 1 : i === c.leg ? c.k.toFixed(3) : 0);
          li.classList.toggle('now', i === c.leg);
        });
      }
    },
  };
}
export {idOf};
