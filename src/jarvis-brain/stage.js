// The holographic stage. It owns the renderer, the post chain, the camera and every GPU object.
// update(dt, sim, view) moves things, render() draws, and `screen` holds each bot's projected position for the HUD.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {drawAtlas} from './icons.js';
import {layoutFor, pointAt, project, SAMPLES} from './layout.js';
import {LEGS, SLOTS, SPAN, TASKS} from './model.js';
import {BOTS, colorOf, CREW_LINK, CREW_LINKS, GROUPS, inFilter, JARVIS_COLOR, MIND_CREW, N} from './roster.js';
import * as S from './shaders.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const wrapPi = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
const ease = (x) => 1 - (1 - clamp(x, 0, 1)) ** 3;
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const CYAN = new THREE.Color('#2cc4ff');
const ICE = new THREE.Color('#c9f3ff');
const ADD = {blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false};
const OVER = {blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true, depthWrite: false, depthTest: false};
const attr = (a, n) => new THREE.Float32BufferAttribute(a, n);

// pixel ratio cap, bloom, MSAA samples, share of particles drawn
export const TIERS = [
  {pr: 2, bloom: 0.5, msaa: 4, parts: 1},
  {pr: 2, bloom: 0.5, msaa: 0, parts: 1},
  {pr: 1.5, bloom: 0.5, msaa: 0, parts: 0.7},
  {pr: 1.15, bloom: 0.4, msaa: 0, parts: 0.45},
  {pr: 1, bloom: 0, msaa: 0, parts: 0.3},
];

// ------------------------------------------------------------ geometry helpers
function strip(n, a0, a1) {
  const p = [];
  const idx = [];
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) p.push(a0 + ((a1 - a0) * i) / n, s, 0);
  for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', attr(p, 3));
  g.setIndex(idx);
  return g;
}
// a polyhedron as glass faces (aEdge 0) plus square struts along its real edges (aEdge 1), in one geometry
function cage(solid, strut) {
  const s = solid.index ? solid.toNonIndexed() : solid;
  s.computeVertexNormals();
  const pos = [...s.attributes.position.array];
  const nor = [...s.attributes.normal.array];
  const edge = new Array(pos.length / 3).fill(0);
  const e = new THREE.EdgesGeometry(solid, 12).attributes.position;
  const a = new V3();
  const b = new V3();
  for (let i = 0; i < e.count; i += 2) {
    a.fromBufferAttribute(e, i);
    b.fromBufferAttribute(e, i + 1);
    const len = a.distanceTo(b);
    const box = new THREE.BoxGeometry(strut, strut, len + strut).toNonIndexed();
    const m = new THREE.Matrix4().lookAt(a, b, Math.abs(a.clone().sub(b).normalize().y) > 0.95 ? new V3(1, 0, 0) : new V3(0, 1, 0));
    m.setPosition(a.clone().add(b).multiplyScalar(0.5));
    box.applyMatrix4(m);
    pos.push(...box.attributes.position.array);
    nor.push(...box.attributes.normal.array);
    for (let j = 0; j < box.attributes.position.count; j++) edge.push(1);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', attr(pos, 3));
  g.setAttribute('normal', attr(nor, 3));
  g.setAttribute('aEdge', attr(edge, 1));
  return g;
}
const CAGES = [
  () => new THREE.CylinderGeometry(0.98, 0.98, 0.92, 6, 1),
  () => new THREE.OctahedronGeometry(1.22),
  () => new THREE.DodecahedronGeometry(1.06),
  () => new THREE.CylinderGeometry(0.62, 1.06, 1.2, 5, 1),
  () => new THREE.IcosahedronGeometry(1.1),
];

// ------------------------------------------------------------ cortex: points kept only near the folds of a two lobed surface
function cortex(count) {
  const r = rng(7001);
  const pos = [];
  const seed = [];
  const depth = [];
  const fold = (x, y, z) => Math.sin(x * 5.2 + 2.1 * Math.sin(y * 4.3 + 0.6) + 1.2 * Math.sin(z * 6.1)) * 0.6 + Math.sin(z * 6.4 + 1.9 * Math.sin(x * 4.4) + y * 3.1) * 0.6;
  while (seed.length < count) {
    const u = r() * 2 - 1;
    const a = r() * TAU;
    const s = Math.sqrt(1 - u * u);
    const x = s * Math.cos(a);
    const z = s * Math.sin(a);
    const f = Math.abs(fold(x, u, z));
    const inner = r() < 0.16;
    if (!inner && f > 0.05 + 0.16 * r() * r()) continue;
    if (Math.abs(x) < 0.05) continue;
    const k = inner ? 0.5 + 0.42 * r() : 1 - 0.05 * f + 0.02 * (r() - 0.5);
    const side = Math.sign(x);
    pos.push(x * k * 0.84 + side * 0.055, (u < 0 ? u * 0.8 : u * 0.9) * k, z * k * 1.04);
    seed.push(r());
    depth.push(k * (inner ? 0.8 : 0.6 + 0.4 * Math.abs(u)));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', attr(pos, 3));
  g.setAttribute('aS', attr(seed, 1));
  g.setAttribute('aD', attr(depth, 1));
  // synapses: a point to a neighbour a short hop away
  const seg = [];
  const ss = [];
  for (let i = 0; i < count; i += 4) {
    let best = -1;
    let bd = 0.09;
    for (let j = 0; j < count; j += 3) {
      const d = (pos[i * 3] - pos[j * 3]) ** 2 + (pos[i * 3 + 1] - pos[j * 3 + 1]) ** 2 + (pos[i * 3 + 2] - pos[j * 3 + 2]) ** 2;
      if (d > 0.012 && d < bd) {
        bd = d;
        best = j;
      }
    }
    if (best < 0) continue;
    seg.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], pos[best * 3], pos[best * 3 + 1], pos[best * 3 + 2]);
    ss.push(seed[i], seed[i]);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', attr(seg, 3));
  lg.setAttribute('aS', attr(ss, 1));
  return {g, lg};
}

export function createStage({canvas, reduced = false, tier: tier0 = 0, onContextLost}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false});
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // applied by OutputPass only: three skips it for render targets
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 1);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    onContextLost?.();
  });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  camera.position.set(0, 3, 14);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, {enableDamping: true, dampingFactor: 0.06, enablePan: false, rotateSpeed: 0.55, zoomSpeed: 0.7, minPolarAngle: 0.25, maxPolarAngle: 1.85, autoRotate: true, autoRotateSpeed: 0});

  // HalfFloat target: the scene stays linear and unclamped until OutputPass
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples: TIERS[tier0].msaa}));
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.55, 0.62);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ------------------------------------------------------------ shared uniforms
  const col3 = (hex) => new THREE.Color(hex);
  const U = {
    uTime: {value: 0},
    uCore: {value: 0},
    uBoot: {value: 0},
    uPos: {value: BOTS.map(() => new V3())},
    uSt: {value: BOTS.map(() => new THREE.Vector4(0, 1, 0, 0))},
    uCol: {value: BOTS.map((b) => col3(colorOf(b.id)))},
    uFlow: {value: BOTS.map(() => new THREE.Vector4(0, 0, 1, 0))},
    uNodeR: {value: 0.3},
    uDepth: {value: new THREE.Vector2(14, 3)},
    uCoreR: {value: 1.2},
    uCrew: {value: 0},
    uCrewCol: {value: col3(CREW_LINK.color)},
    uRes: {value: new THREE.Vector2(1, 1)},
    uPx: {value: 1},
    uSize: {value: 30},
    uA: {value: CYAN},
    uB: {value: ICE},
  };
  const mat = (vertexShader, fragmentShader, extra = {}, opts = ADD) => new THREE.ShaderMaterial({vertexShader, fragmentShader, uniforms: {...U, ...extra}, ...opts});
  const put = (obj, order, parent = scene) => {
    obj.renderOrder = order;
    obj.frustumCulled = false;
    parent.add(obj);
    return obj;
  };

  // ------------------------------------------------------------ backdrop, dust, projector
  const back = {uC: {value: new THREE.Vector2(0.5, 0.5)}};
  put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(S.BACK_V, S.BACK_F, back, {depthTest: false, depthWrite: false})), 0);
  {
    const r = rng(4242);
    const p = [];
    const s = [];
    for (let i = 0; i < 420; i++) {
      const a = r() * TAU;
      const R = 5 + r() * 13;
      p.push(Math.sin(a) * R, (r() - 0.5) * 18, Math.cos(a) * R);
      s.push(r());
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', attr(p, 3));
    g.setAttribute('aS', attr(s, 1));
    put(new THREE.Points(g, mat(S.DUST_V, S.DOT_F)), 1);
  }
  const floorU = {uR: {value: 5}, uK: {value: 0.8}, uIn: {value: 0}};
  const floor = put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(S.FLOOR_V, S.FLOOR_F, floorU, {...ADD, side: THREE.DoubleSide})), 2);
  floor.rotation.x = -Math.PI / 2;
  const coneU = {uK: {value: 0.2}};
  const cone = put(new THREE.Mesh(new THREE.CylinderGeometry(1, 0.32, 1, 64, 1, true), mat(S.CONE_V, S.CONE_F, coneU, {...ADD, side: THREE.DoubleSide})), 3);

  // ------------------------------------------------------------ orbit tracks, one per arc of the current layout
  // one ribbon per ring, refilled when the layout changes; every group's arc is a window on its ring
  const ringGeo = Array.from({length: 4}, () => {
    const g = strip(SAMPLES, 0, 1);
    const n = g.attributes.position.count;
    g.setAttribute('aS', new THREE.BufferAttribute(g.attributes.position.array.slice(), 3));
    g.setAttribute('aN', attr(new Float32Array(n * 2), 2));
    return g;
  });
  const fillRing = (g, ring) => {
    const p = g.attributes.position;
    const nn = g.attributes.aN;
    const a = [0, 0, 0];
    const b = [0, 0, 0];
    for (let i = 0; i <= SAMPLES; i++) {
      pointAt(ring, (i - 0.5) / SAMPLES, a);
      pointAt(ring, (i + 0.5) / SAMPLES, b);
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      const nx = (b[2] - a[2]) / -l;
      const nz = (b[0] - a[0]) / l;
      pointAt(ring, i / SAMPLES, a);
      for (const k of [0, 1]) {
        p.setXYZ(i * 2 + k, a[0], a[1], a[2]);
        nn.setXY(i * 2 + k, nx, nz);
      }
    }
    p.needsUpdate = nn.needsUpdate = true;
  };
  const uTurn = {value: 0};
  const tracks = Array.from({length: 7}, () => {
    const u = {uR: {value: 1}, uW: {value: 0.2}, uC: {value: new THREE.Color()}, uMid: {value: 0}, uHalf: {value: 9}, uK: {value: 0}, uLoad: {value: 0}, uTurn};
    const m = put(new THREE.Mesh(ringGeo[0], mat(S.TRACK_V, S.TRACK_F, u, {...ADD, side: THREE.DoubleSide})), 4);
    return {m, u, t: null, k: 0};
  });

  // ------------------------------------------------------------ links and data streams
  const LINKS = [...BOTS.slice(1).map((b) => [0, b.id, 0]), ...CREW_LINKS.map(([a, b]) => [a, b, 1])];
  const linkGeo = new THREE.InstancedBufferGeometry().copy(strip(30, 0, 1));
  linkGeo.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(LINKS.flat()), 3));
  linkGeo.instanceCount = LINKS.length;
  put(new THREE.Mesh(linkGeo, mat(S.LINK_V, S.LINK_F, {}, {...ADD, side: THREE.DoubleSide})), 5);
  const streamGeo = new THREE.BufferGeometry();
  let streamN = 0;
  {
    const r = rng(99);
    const rows = [];
    // dealt round robin, so drawing only the first part of the buffer thins every link evenly
    for (let k = 0; k < 44; k++) for (const l of LINKS) rows.push([...l, r(), r(), r(), r()]);
    streamN = rows.length;
    streamGeo.setAttribute('position', attr(new Float32Array(streamN * 3), 3));
    streamGeo.setAttribute('aL', attr(rows.flatMap((x) => x.slice(0, 3)), 3));
    streamGeo.setAttribute('aR', attr(rows.flatMap((x) => x.slice(3)), 4));
  }
  put(new THREE.Points(streamGeo, mat(S.STREAM_V, S.DOT_F)), 6);
  const TRAIL = 14;
  const cometGeo = new THREE.BufferGeometry();
  const cPos = new Float32Array(SPAN * TRAIL * 4);
  const cCol = new Float32Array(SPAN * TRAIL * 3);
  cometGeo.setAttribute('position', attr(new Float32Array(SPAN * TRAIL * 3), 3));
  cometGeo.setAttribute('aC', new THREE.BufferAttribute(cPos, 4).setUsage(THREE.DynamicDrawUsage));
  cometGeo.setAttribute('aK', new THREE.BufferAttribute(cCol, 3).setUsage(THREE.DynamicDrawUsage));

  // ------------------------------------------------------------ the core
  const core = new THREE.Group();
  scene.add(core);
  const raysU = {uS: {value: 4.6}};
  put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(S.FACE_V, S.RAYS_F, raysU)), 7, core);
  const dialU = {uS: {value: 2.05}, uSeg: {value: TASKS.map(() => new THREE.Color())}};
  put(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(S.FACE_V, S.DIAL_F, dialU)), 7.5, core);
  const gimGeo = strip(140, 0, TAU);
  const gimbals = [
    [1.2, 0.055, 24, 0.95, 0.25, 0.22],
    [1.3, 0.035, 60, -0.75, 0.9, -0.16],
    [1.12, 0.03, 40, 1.35, -0.6, 0.3],
  ].map(([R, w, n, tx, tz, sp]) => {
    const u = {uR: {value: R}, uW: {value: w}, uN: {value: n}};
    const pivot = new THREE.Group();
    pivot.rotation.set(tx, 0, tz);
    core.add(pivot);
    const m = put(new THREE.Mesh(gimGeo, mat(S.GIMBAL_V, S.GIMBAL_F, u, {...ADD, side: THREE.DoubleSide})), 12, pivot);
    return {m, pivot, sp, tx, tz};
  });
  const ball = new THREE.SphereGeometry(1, 64, 48);
  const glitch = {uGlitch: {value: 0}};
  const shell = (side, backK, order) => {
    const m = put(new THREE.Mesh(ball, mat(S.SHELL_V, S.SHELL_F, {...glitch, uBack: {value: backK}}, {...ADD, side})), order, core);
    m.scale.setScalar(1.06);
    return m;
  };
  const shells = [shell(THREE.BackSide, 1, 8), shell(THREE.FrontSide, 0, 14)];
  const heart = put(new THREE.Mesh(ball, mat(S.SURF_V, S.HEART_F)), 9, core);
  heart.scale.setScalar(0.27);
  const waveU = {uWave: {value: 0}};
  const CORTEX_N = 3400;
  const cx = cortex(CORTEX_N);
  const brain = new THREE.Group();
  brain.scale.setScalar(0.93);
  core.add(brain);
  const cortexU = {...waveU, uSize: {value: 10}};
  put(new THREE.Points(cx.g, mat(S.CORTEX_V, S.DOT_F, cortexU)), 13, brain);
  put(new THREE.LineSegments(cx.lg, mat(S.SYN_V, S.SYN_F)), 13, brain);

  // ------------------------------------------------------------ the bots: glass plates with icons, inside turning cages
  const atlas = new THREE.CanvasTexture(drawAtlas(BOTS.map((b) => b.name)));
  atlas.flipY = false;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.anisotropy = 4;
  const nodeMat = mat(S.NODE_V, S.NODE_F, {uAtlas: {value: atlas}, uSides: {value: BOTS.map((b) => (b.id ? GROUPS[b.group].sides : 6))}}, OVER);
  const quad = new THREE.PlaneGeometry(2, 2);
  // two halves, behind and in front of the core, each sorted back to front every frame
  const halves = [10, 21].map((order) => {
    const g = new THREE.InstancedBufferGeometry().copy(quad);
    const a = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aId', a);
    g.instanceCount = 0;
    put(new THREE.Mesh(g, nodeMat), order);
    return {g, a, n: 0};
  });
  CAGES.forEach((make, gi) => {
    const list = BOTS.filter((b) => b.group === gi).map((b) => b.id);
    const g = cage(make(), 0.045);
    g.setAttribute('aId', new THREE.InstancedBufferAttribute(new Float32Array(list), 1));
    g.instanceCount = list.length;
    put(new THREE.Mesh(g, mat(S.CAGE_V, S.CAGE_F)), 9);
  });
  put(new THREE.Points(cometGeo, mat(S.COMET_V, S.DOT_F)), 20);

  // ------------------------------------------------------------ size, layout and framing
  const size = {w: 1, h: 1, pr: 1};
  let tier = tier0;
  let L = null;
  let free = {x0: 0, y0: 0, x1: 1, y1: 1};
  let home = free;
  let key = '';
  const cur = {fov: 34, cx: 0, cy: 0, floorY: -5, coreK: 0.8, ready: false};
  let goal = {d: 14, cx: 0, cy: 0, el: 15, fov: 34, theta: null};
  // o: what is left of the way from the previous layout, in the camera frame
  const bots = BOTS.map(() => ({o: [0, 0, 0], p: [0, 0, 0], vis: 1, hi: 0, act: 0, pop: 0}));
  const screen = BOTS.map(() => ({x: -1, y: 0, r: 0, z: 0, front: 1, vis: 1}));
  let glide = null; // {t}: camera on its way somewhere; any drag cancels it
  let view = {filter: 'all', sel: -1, hover: -1};

  const applySize = () => {
    const t = TIERS[tier];
    const pr = Math.min(window.devicePixelRatio || 1, t.pr);
    size.pr = pr;
    renderer.setPixelRatio(pr);
    renderer.setSize(size.w, size.h, false);
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
      if (rt.samples !== t.msaa) {
        rt.samples = t.msaa;
        rt.dispose();
      }
    }
    composer.setPixelRatio(pr);
    composer.setSize(size.w, size.h);
    bloom.enabled = t.bloom > 0;
    // bloom is a blur: a reduced buffer looks the same and costs a fraction. Its radius is tied to CSS px, not to the pixel ratio
    if (bloom.enabled) bloom.setSize(size.w * Math.min(pr, 1.5) * (t.bloom * 2), size.h * Math.min(pr, 1.5) * (t.bloom * 2));
    U.uRes.value.set(size.w * pr, size.h * pr);
    U.uPx.value = pr;
    streamGeo.setDrawRange(0, Math.floor(streamN * t.parts));
    cx.g.setDrawRange(0, Math.floor(CORTEX_N * (0.45 + 0.55 * t.parts)));
  };

  const reframe = (snap = false) => {
    const hw = home.x1 - home.x0;
    const hh = home.y1 - home.y0;
    const k = `${Math.round(hw)},${Math.round(hh)},${size.h}`;
    // the arrangement follows the screen, never the card, so opening one does not reshuffle the bots
    if (k !== key) {
      key = k;
      const old = cur.ready ? bots.map((b) => [...b.p]) : null;
      L = layoutFor(hw, hh, size.h);
      L.rings.forEach((r, i) => fillRing(ringGeo[i], r));
      tracks.forEach((tr, i) => {
        tr.t = L.arcs[i] || null;
        tr.m.visible = !!tr.t;
        tr.k = 0;
        if (!tr.t) return;
        tr.m.geometry = ringGeo[tr.t.ring];
        tr.u.uMid.value = tr.t.mid * TAU;
        tr.u.uHalf.value = tr.t.half >= 0.5 ? 9 : tr.t.half * TAU;
        tr.u.uR.value = L.rings[tr.t.ring].px / L.unit / TAU;
        tr.u.uC.value.set(GROUPS[tr.t.group].color);
      });
      const th = camera.position.lengthSq() ? Math.atan2(camera.position.x, camera.position.z) : 0;
      for (let i = 1; i < N; i++) {
        pointAt(L.rings[L.slot[i].ring], L.slot[i].s - th / TAU, tmpP);
        if (old) bots[i].o = old[i].map((x, c) => x - tmpP[c]);
      }
    }
    goal = {d: L.d, el: L.el, fov: L.fov, theta: null, cx: (home.x0 + home.x1) / 2, cy: (home.y0 + home.y1) / 2 + L.cy};
    if (view.sel >= 0) {
      // focus is a pan, not a dive: turn the bot to the front, shrink the scene a touch if the card took room,
      // and slide it so the bot sits in view while as much of the field as possible stays on screen
      const fh = free.y1 - free.y0;
      const scale = clamp((fh / L.h) * 1.12, L.low ? 0.76 : 0.8, 1);
      goal.d = L.d / scale;
      if (view.sel) goal.theta = (L.slot[view.sel].s - (L.kind === 'tower' ? 0.07 : 0.085)) * TAU;
      const y = view.sel ? project(L, goal.theta)[view.sel].y * scale : 0;
      const top = (L.h / 2 + L.cy) * scale;
      const bottom = (L.h / 2 - L.cy) * scale + (scale < 1 ? 6 : 0);
      const lo = free.y1 - bottom;
      const hi = free.y0 + top;
      goal.cx = (free.x0 + free.x1) / 2;
      goal.cy = lo >= hi ? (lo + hi) / 2 : clamp((free.y0 + free.y1) / 2 - y, lo, hi);
    } else if (view.filter === 'mind') goal.theta = L.slot[MIND_CREW[1]].s * TAU;
    else if (view.filter !== 'all') {
      // a group that owns only part of a ring comes round to the front
      const own = L.arcs.filter((a) => GROUPS[a.group].id === view.filter);
      if (own.length === 1 && own[0].half < 0.4) goal.theta = own[0].mid * TAU;
    }
    controls.minDistance = L.d * 0.45;
    controls.maxDistance = L.d * 1.7;
    if (snap || !cur.ready) {
      Object.assign(cur, {fov: goal.fov, cx: goal.cx, cy: goal.cy, floorY: L.floorY, coreK: L.coreK, ready: true});
      const e = goal.el * D2R;
      const th = 0;
      camera.position.set(Math.sin(th) * Math.cos(e), Math.sin(e), Math.cos(th) * Math.cos(e)).multiplyScalar(goal.d);
      glide = null;
    } else glide = {t: 0};
  };
  const tmpP = [0, 0, 0];
  const resize = (w, h, f, homeRect) => {
    const changed = w !== size.w || h !== size.h;
    free = f;
    home = homeRect;
    if (changed) {
      size.w = w;
      size.h = h;
      applySize();
    }
    reframe(changed && !cur.ready);
  };

  // ------------------------------------------------------------ who is driving the camera
  let held = false;
  let quiet = 99; // seconds since the visitor last touched the camera
  let spin = 0;
  controls.addEventListener('start', () => {
    held = true;
    quiet = 0;
    glide = null;
  });
  controls.addEventListener('end', () => {
    held = false;
    quiet = 0;
  });
  canvas.addEventListener('wheel', () => {
    quiet = 0;
    glide = null;
  }, {passive: true});

  const sph = new THREE.Spherical();
  const off = new V3();
  const tmp = new V3();
  const tmp2 = new V3();
  let T = 0;
  let boot = 0;
  let nextGlitch = 7;
  let glitchT = -9;

  // the same curve the link shader draws, for the comets
  const bezier = (id, t, out) => {
    const B = U.uPos.value[id];
    const c = {x: B.x * 0.22, y: B.y * 0.86 + 0.25, z: B.z * 0.22};
    tmp2.set(c.x + B.x * 0.3, c.y, c.z + B.z * 0.3).normalize().multiplyScalar(U.uCoreR.value);
    const i = 1 - t;
    return out.set(tmp2.x * i * i + c.x * 2 * i * t + B.x * t * t, tmp2.y * i * i + c.y * 2 * i * t + B.y * t * t, tmp2.z * i * i + c.z * 2 * i * t + B.z * t * t);
  };
  const pulseAt = (bot, p, out) => {
    const leg = Math.max(0, LEGS.findIndex((l) => p < l.b));
    const k = (p - LEGS[leg].a) / (LEGS[leg].b - LEGS[leg].a);
    const R = U.uCoreR.value;
    if (leg === 0) out.set(0, cur.floorY + (-R * 0.2 - cur.floorY) * k, 0);
    else if (leg === 1) return 0;
    else if (leg === 2) bezier(bot, k, out);
    else if (leg === 3) return 0;
    else if (leg === 4) bezier(bot, 1 - k, out);
    else {
      out.set(0, R * 0.2 + (1.6 + R) * k, 0);
      return 1 - k;
    }
    return 1;
  };

  const update = (dt, sim, v) => {
    const mo = reduced ? 0.35 : 1; // decorative motion runs slow when the visitor asked for less of it
    T += dt * mo;
    U.uTime.value = T;
    boot = Math.min(1, v.boot);
    U.uBoot.value = ease(boot * 1.25);
    U.uCore.value = damp(U.uCore.value, sim.core, 9, dt);
    waveU.uWave.value = (T * 0.42) % 1.5;
    if (v.filter !== view.filter || v.sel !== view.sel) {
      view = {...v};
      reframe();
    } else view.hover = v.hover;

    // ---- camera
    quiet += dt;
    const idle = !held && quiet > 5 && v.sel < 0 && v.hover < 0 && !reduced;
    spin = damp(spin, idle ? 1 : 0, idle ? 0.8 : 5, dt);
    controls.autoRotateSpeed = 0.55 * spin;
    off.copy(camera.position).sub(controls.target);
    sph.setFromVector3(off);
    if (glide) {
      glide.t += dt;
      const rate = reduced ? 30 : 3.4;
      sph.radius = damp(sph.radius, goal.d, rate, dt);
      sph.phi = damp(sph.phi, (90 - goal.el) * D2R, rate, dt);
      if (goal.theta !== null) sph.theta += wrapPi(goal.theta - sph.theta) * (1 - Math.exp(-rate * dt));
      if (glide.t > 2.4) glide = null;
    } else if (!held && !reduced) sph.phi += Math.cos(T * 0.31) * 0.0075 * dt * spin; // idle drift
    camera.position.setFromSpherical(sph).add(controls.target);
    controls.update(dt);
    const vr = reduced ? 30 : 4.2;
    cur.fov = damp(cur.fov, goal.fov, vr, dt);
    cur.cx = damp(cur.cx, goal.cx, vr, dt);
    cur.cy = damp(cur.cy, goal.cy, vr, dt);
    cur.floorY = damp(cur.floorY, L.floorY, vr, dt);
    cur.coreK = damp(cur.coreK, L.coreK, vr, dt);
    camera.fov = cur.fov;
    camera.aspect = size.w / size.h;
    camera.setViewOffset(size.w, size.h, size.w / 2 - cur.cx, size.h / 2 - cur.cy, size.w, size.h);
    camera.updateMatrixWorld();
    back.uC.value.set(cur.cx / size.w, 1 - cur.cy / size.h);

    // ---- scale things in pixels at the depth of the core
    const dist = camera.position.length();
    const f = size.h / 2 / Math.tan((cur.fov * Math.PI) / 360);
    const near = L.d / Math.max(1, dist); // zooming in grows the nodes, but gently
    U.uNodeR.value = ((L.node * dist) / f) * clamp(near, 0.82, 1.4);
    U.uDepth.value.set(dist, L.depth * (v.filter === 'all' ? 1 : 2.4));
    U.uSize.value = 0.115 * f * size.pr * (L.kind === 'tower' ? 0.72 : 0.92);
    cortexU.uSize.value = 0.040 * f * size.pr;
    coneU.uK.value = L.kind === 'tower' ? 0.2 : 0.13;

    // ---- core
    const ck = cur.coreK * (0.55 + 0.45 * ease(boot * 1.6)) * (1 + 0.018 * Math.sin(T * 1.1) + 0.03 * U.uCore.value);
    core.scale.setScalar(ck);
    U.uCoreR.value = 1.15 * cur.coreK;
    brain.rotation.y = T * 0.09;
    shells[0].rotation.y = shells[1].rotation.y = -T * 0.05;
    gimbals.forEach((g, i) => {
      g.m.rotation.y = T * g.sp * 2;
      g.pivot.rotation.set(g.tx + 0.35 * Math.sin(T * 0.17 + i * 2), 0, g.tz + 0.35 * Math.cos(T * 0.13 + i));
    });
    if (!reduced && T > nextGlitch) {
      glitchT = T;
      nextGlitch = T + 9 + (T % 5);
    }
    glitch.uGlitch.value = reduced ? 0 : (T - glitchT < 0.28 ? 1 : 0) + (boot < 1 ? 0.8 * (1 - boot) : 0);
    const seen = sim.u * SLOTS;
    TASKS.forEach((t, i) => {
      const age = seen - i;
      const k = age < 0 ? 0.1 : age < 1 ? 2.1 : 0.62;
      dialU.uSeg.value[i].copy(U.uCol.value[t.bot]).multiplyScalar(k);
    });
    floor.position.y = cur.floorY;
    floorU.uR.value = damp(floorU.uR.value, L.floorR, 4, dt);
    floorU.uK.value = L.kind === 'tower' ? 0.8 : 0.36;
    floorU.uIn.value = sim.live.some((l) => l.leg === 0) ? 1 : 0.2;
    const coneH = -cur.floorY;
    cone.position.y = cur.floorY + coneH / 2;
    cone.scale.set(cur.coreK * 1.5, coneH, cur.coreK * 1.5);

    // ---- bots
    const order = [];
    const theta = Math.atan2(camera.position.x, camera.position.z);
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const left = Math.exp(-3.4 * dt);
    camera.getWorldDirection(off);
    for (let i = 1; i < N; i++) {
      const b = bots[i];
      // orbits face the camera, so the turn of the camera is what carries a bot along its ring
      pointAt(L.rings[L.slot[i].ring], L.slot[i].s - theta / TAU, b.p);
      for (let c = 0; c < 3; c++) b.p[c] += b.o[c] *= left;
      const on = inFilter(i, v.filter) || i === v.sel;
      // focus: with a card open the rest steps back, its own group a little less. Nothing shines through the HUD,
      // and a bot passing right behind the core fades instead of tangling with it.
      const s = screen[i];
      let want = on ? 1 : 0.13;
      if (v.sel >= 0 && i !== v.sel) want *= v.sel === 0 ? 0.6 : BOTS[i].group === BOTS[v.sel].group ? 0.62 : 0.4;
      if (i !== v.sel) {
        const edge = Math.min(s.y - free.y0, free.y1 - s.y, s.x - free.x0, free.x1 - s.x);
        want *= clamp((edge - s.r * 0.45) / 14, 0, 1);
        if (s.front < 0.5 && Math.hypot(s.x - screen[0].x, s.y - screen[0].y) < screen[0].r * 0.95) want *= 0.4;
      }
      b.vis = damp(b.vis, want, 6, dt);
      b.hi = damp(b.hi, i === v.sel ? 1 : i === v.hover ? 0.7 : 0, 9, dt);
      b.act = damp(b.act, sim.act[i], 7, dt);
      b.pop = ease((boot - 0.25 - (i / N) * 0.45) / 0.3);
      const bob = reduced ? 0 : 0.03 * Math.sin(T * 0.8 + i * 1.9);
      U.uPos.value[i].set(b.p[0] * ct + b.p[2] * st, b.p[1] + bob, b.p[2] * ct - b.p[0] * st);
      U.uSt.value[i].set(b.act, b.vis, b.hi, b.pop);
      const l = sim.legByBot.get(i);
      const fl = U.uFlow.value[i];
      if (l && l.leg === 2) fl.set(l.k, 1, 1, 0);
      else if (l && l.leg === 4) fl.set(1 - l.k, 1, -1, 0);
      else fl.y = damp(fl.y, 0, 6, dt);
      order.push([tmp.copy(U.uPos.value[i]).sub(camera.position).dot(off), i]);
    }
    U.uSt.value[0].set(U.uCore.value, 1, 0, U.uBoot.value);
    U.uCrew.value = damp(U.uCrew.value, v.filter === 'mind' ? 1 : v.sel > 0 && MIND_CREW.includes(v.sel) ? 0.42 : 0.16, 5, dt);
    order.sort((a, b) => b[0] - a[0]);
    const coreZ = tmp.set(0, 0, 0).sub(camera.position).dot(off);
    halves[0].n = halves[1].n = 0;
    for (const [z, i] of order) {
      const h = halves[z > coreZ ? 0 : 1];
      h.a.array[h.n++] = i;
    }
    for (const h of halves) {
      h.g.instanceCount = h.n;
      h.a.needsUpdate = true;
    }
    uTurn.value = theta;
    tracks.forEach((tr) => {
      if (!tr.t) return;
      const g = GROUPS[tr.t.group].id;
      const on = v.filter === 'all' || v.filter === g || (v.filter === 'mind' && tr.t.members.some((id) => MIND_CREW.includes(id)));
      const own = v.sel <= 0 || tr.t.group === BOTS[v.sel].group;
      tr.k = damp(tr.k, (on ? 1 : 0.12) * (own ? 1 : 0.4), 6, dt);
      tr.u.uK.value = tr.k * (v.filter === g ? 1.5 : 1);
      tr.u.uLoad.value = damp(tr.u.uLoad.value, Math.min(1, sim.groupLoad[tr.t.group] * 1.6), 5, dt);
      tr.u.uW.value = L.kind === 'tower' ? 0.17 : 0.2;
      tr.m.rotation.y = theta;
    });
    // ---- comets
    sim.live.forEach((l, n) => {
      const c = U.uCol.value[l.bot];
      const vis = bots[l.bot].vis;
      for (let j = 0; j < TRAIL; j++) {
        const p = l.p - j * 0.0052;
        const o = (n * TRAIL + j) * 4;
        const sameLeg = p > LEGS[l.leg].a;
        const k = sameLeg ? pulseAt(l.bot, p, tmp) : 0;
        const w = (1 - j / TRAIL) ** 1.6;
        cPos.set([tmp.x, tmp.y, tmp.z, k * w * vis * U.uBoot.value], o);
        const m = j === 0 ? 0.75 : 0.25;
        cCol.set([c.r + (1 - c.r) * m, c.g + (1 - c.g) * m, c.b + (1 - c.b) * m], (n * TRAIL + j) * 3);
      }
    });
    cometGeo.attributes.aC.needsUpdate = true;
    cometGeo.attributes.aK.needsUpdate = true;

    // ---- projections for the HUD
    for (let i = 0; i < N; i++) {
      const s = screen[i];
      tmp.copy(U.uPos.value[i]).applyMatrix4(camera.matrixWorldInverse);
      const z = -tmp.z;
      s.z = z;
      s.r = i ? (U.uNodeR.value * bots[i].pop * (1 + 0.1 * bots[i].act + 0.22 * bots[i].hi) * f) / z : (1.12 * ck * f) / dist;
      tmp.applyMatrix4(camera.projectionMatrix);
      s.x = (tmp.x * 0.5 + 0.5) * size.w;
      s.y = (-tmp.y * 0.5 + 0.5) * size.h;
      s.front = i ? clamp((dist - z) / L.depth / 2 + 0.5, 0, 1) : 1;
      s.vis = i ? bots[i].vis * bots[i].pop : 1;
    }
  };

  // the bot under a point: nearest centre wins, bots in front get a head start, and the reach never drops under 24 px
  const pick = (x, y, touch) => {
    let best = -1;
    let bs = 1e9;
    for (let i = 1; i < N; i++) {
      const s = screen[i];
      if (s.vis < 0.3) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d > Math.max(s.r * 1.15, touch ? 24 : 14)) continue;
      const k = d - s.front * 12;
      if (k < bs) {
        bs = k;
        best = i;
      }
    }
    if (best < 0 && Math.hypot(screen[0].x - x, screen[0].y - y) < Math.max(26, screen[0].r)) best = 0;
    return best;
  };

  return {
    renderer, scene, camera, controls, composer, bloom, screen, pick, update, resize,
    render: () => composer.render(),
    // compile in parallel where the driver can, so the first frame does not freeze the page
    compile: () => (renderer.getContext().getExtension('KHR_parallel_shader_compile') ? renderer.compileAsync(scene, camera) : Promise.resolve()),
    get tier() {
      return tier;
    },
    setTier(t) {
      tier = clamp(t, 0, TIERS.length - 1);
      applySize();
    },
    setReduced(r) {
      reduced = r;
    },
    get layout() {
      return L;
    },
    get coreColor() {
      return JARVIS_COLOR;
    },
    get spinning() {
      return spin;
    },
    poke() {
      quiet = 0;
    },
  };
}
