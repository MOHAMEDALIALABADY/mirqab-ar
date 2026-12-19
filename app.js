import * as THREE from './vendor/three.module.min.js';
import { D2R, R2D, makeENU, haversine, wrapPi, pathLength, polyArea3, dist3, fitRigid2D, rotY, fmtLen, fmtArea, coverFov, demoRoad } from './geo.js';
import { CRS_PRESETS, parseFiles, fetchArcGIS, eachCoord } from './parsers.js';
import { classifyPoint, classifyLine, makeModel, makePipe, hitBox, labelHeight, addLights } from './models.js';
import { createGuide } from './guide.js';

const $ = id => document.getElementById(id);
const PALETTE = ['#3d6ff2', '#e5484d', '#2fb574', '#ffc53d', '#22c3dd', '#c4a7ff', '#ff8b3e', '#f4f4f0'];
const FONT = '"IBM Plex Sans Arabic","Noto Sans Arabic","Segoe UI",Tahoma,sans-serif';
const MEASURE_COLOR = '#e07bff';

// ---------- الأيقونات ----------
const ICONS = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14"/>',
  layers: '<path d="m12 3-9 5 9 5 9-5-9-5ZM3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
  target: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  tools: '<rect x="4" y="4" width="6" height="6" rx="1"/><circle cx="17" cy="7" r="3"/><path d="m4 20 3-6 3 6ZM17 14v6M14 17h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  undo: '<path d="M8 6 3 11l5 5M3 11h11a5 5 0 0 1 0 10h-3"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  area: '<path d="M5 8 14 4l5 9-7 7-7-4Z"/><circle cx="5" cy="8" r="1.5" fill="currentColor"/><circle cx="14" cy="4" r="1.5" fill="currentColor"/><circle cx="19" cy="13" r="1.5" fill="currentColor"/><circle cx="12" cy="20" r="1.5" fill="currentColor"/><circle cx="5" cy="16" r="1.5" fill="currentColor"/>',
  ruler: '<path d="M3 17 17 3l4 4L7 21ZM7 13l2 2M10 10l2 2M13 7l2 2"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4Z"/><circle cx="12" cy="13" r="3.5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM4 4l16 16"/>',
  arrow: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  rot: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  go: '<path d="M4 11 20 4l-7 16-2-7-7-2Z"/>',
  cube: '<path d="m12 3-8 4.5v9L12 21l8-4.5v-9L12 3ZM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="m9 21 2.5-6-2-3 1-5 4 1.5 2 3.5M11.500 15l3 2 1 4M7 10l3.5-3"/>',
  road: '<path d="M8 3 4 21M16 3l4 18M12 4v3M12 11v3M12 18v3"/>',
};
const svg = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
document.querySelectorAll('[data-i]').forEach(el => el.insertAdjacentHTML('afterbegin', svg(el.dataset.i)));

// ---------- الحالة ----------
const SIM_ORIGIN = { lat: 24.7136, lon: 46.6753 };
const S = {
  mode: 'sim', // sim | sensor | xr
  enu: makeENU(SIM_ORIGIN.lat, SIM_ORIGIN.lon),
  user: { lat: SIM_ORIGIN.lat, lon: SIM_ORIGIN.lon, e: 0, n: 0 },
  headingDeg: 0,
  layers: [],
  zMode: 'flat', zRef: 0,
  adj: { e: 0, n: 0, up: 0, yaw: 0 },
  eyeH: 1.5, fovLong: 68, follow: true, decl: 3.5,
  models: true, under: true,
  step: 0.5, rotStep: 2,
  gps: null, gpsEN: null, gpsOrigin: false,
  geo: { phi: 0, tx: 0, ty: 0, tz: 0, ready: false },
  tool: null,
  stn: { step: 0, st: null, bs: null }, // إعداد المحطة: 1 = نقطة الوقوف، 2 = نقطة التوجيه
  align: [], // أزواج المحاذاة: {name, a:[x,z] تصميم, b:[x,z] واقع}
  alPick: null,
  cur: [], // نقاط القياس الجاري: [x,y,z] في إحداثيات التصميم المحلية
  measures: [],
  reticle: null, // {local:[x,y,z], lon, lat} أو null
};
const sim = { yaw: 0, pitch: -0.16 };
const ori = { has: false, abs: false, a: 0, b: 0, g: 0, compass: null, iosYaw: null };
const keys = {};
const joy = { x: 0, y: 0 };
let uid = 0;

// ---------- three.js ----------
const canvas = $('gl');
const video = $('cam');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 3000);
camera.rotation.order = 'YXZ';
const world = new THREE.Group();
const measG = new THREE.Group();
const liveG = new THREE.Group();
const simEnv = new THREE.Group();
scene.add(simEnv, world);
addLights(scene);
world.add(measG, liveG);
measG.renderOrder = 400;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), fwdV = new THREE.Vector3();
const qDev = new THREE.Quaternion(), qYaw = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
const qScreen = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // -90° حول X
const eul = new THREE.Euler();
const raycaster = new THREE.Raycaster();

function buildSimEnv() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#b3a487';
  g.fillRect(0, 0, 512, 512);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9000; i++) {
    const v = 140 + rnd() * 80 | 0;
    g.fillStyle = `rgba(${v},${v - 14},${v - 42},.28)`;
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  g.strokeStyle = 'rgba(70,58,40,.28)';
  g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(400, 400); // مربع كل 10 م
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({ map: tex, depthWrite: false, depthTest: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = -10;
  const sg = new THREE.SphereGeometry(1800, 32, 16);
  const col = [], pos = sg.attributes.position;
  const top = new THREE.Color('#5d93c9'), hor = new THREE.Color('#dfe6e4'), low = new THREE.Color('#b3a487');
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / 1800;
    const k = t >= 0 ? hor.clone().lerp(top, Math.min(1, t * 2.2)) : hor.clone().lerp(low, Math.min(1, -t * 12));
    col.push(k.r, k.g, k.b);
  }
  sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const sky = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, depthTest: false }));
  sky.renderOrder = -20;
  simEnv.add(sky, ground);
}
buildSimEnv();

// مؤشر القياس على الأرض
const reticle = new THREE.Group();
{
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.095, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.95 }));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.018, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false, transparent: true }));
  ring.rotation.x = dot.rotation.x = -Math.PI / 2;
  ring.renderOrder = dot.renderOrder = 500;
  reticle.add(ring, dot);
  reticle.visible = false;
  scene.add(reticle);
}

// ---------- بناء هندسة الطبقات ----------
function disposeGroup(g) {
  g.traverse(o => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { if (m.userData.shared) continue; if (m.map) m.map.dispose(); m.dispose(); }
  });
}

// اتجاه أقرب خط تصميم لنقطة محلية (لتوجيه المجسمات مع الطريق)
let segCache = null;
function invalidateSegs() { segCache = null; }
function roadSegs() {
  if (segCache) return segCache;
  const out = [];
  for (const L of S.layers) for (const f of L.features) {
    const g = f.geometry; if (!g) continue;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates : [];
    for (const cs of lines) {
      if (cs.length < 2 || out.length > 40000) continue;
      let prev = S.enu.fwd(cs[0][0], cs[0][1]);
      for (let i = 1; i < cs.length; i++) { const q = S.enu.fwd(cs[i][0], cs[i][1]); out.push(prev[0], -prev[1], q[0], -q[1]); prev = q; }
    }
  }
  return (segCache = out);
}
function roadYaw(v) {
  const A = roadSegs();
  let best = 400, yaw = 0; // في حدود 20 م فقط
  for (let i = 0; i < A.length; i += 4) {
    const ax = A[i], az = A[i + 1], dx = A[i + 2] - ax, dz = A[i + 3] - az, l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((v[0] - ax) * dx + (v[2] - az) * dz) / l2));
    const ex = ax + t * dx - v[0], ez = az + t * dz - v[2], d2 = ex * ex + ez * ez;
    if (d2 < best) { best = d2; yaw = Math.atan2(-dz, dx); }
  }
  return yaw;
}

function toLocal(c) {
  const [e, n] = S.enu.fwd(c[0], c[1]);
  const y = S.zMode === 'elev' && c.length > 2 && isFinite(c[2]) ? c[2] - S.zRef : 0;
  return [e, y, -n];
}

function ribbon(acc, P, w, fi, lift) {
  const n = P.length;
  if (n < 2) return;
  const off = [];
  for (let i = 0; i < n; i++) {
    let dx = 0, dz = 0;
    if (i > 0) { const x = P[i][0] - P[i - 1][0], z = P[i][2] - P[i - 1][2], l = Math.hypot(x, z) || 1; dx += x / l; dz += z / l; }
    if (i < n - 1) { const x = P[i + 1][0] - P[i][0], z = P[i + 1][2] - P[i][2], l = Math.hypot(x, z) || 1; dx += x / l; dz += z / l; }
    const l = Math.hypot(dx, dz) || 1;
    off.push([-dz / l * w / 2, dx / l * w / 2]);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = P[i], b = P[i + 1], oa = off[i], ob = off[i + 1], ya = a[1] + lift, yb = b[1] + lift;
    acc.p.push(a[0] + oa[0], ya, a[2] + oa[1], a[0] - oa[0], ya, a[2] - oa[1], b[0] + ob[0], yb, b[2] + ob[1],
      a[0] - oa[0], ya, a[2] - oa[1], b[0] - ob[0], yb, b[2] - ob[1], b[0] + ob[0], yb, b[2] + ob[1]);
    acc.f.push(fi, fi);
  }
}

function polygonTris(acc, rings, fi, lift) {
  const strip = r => { const n = r.length; return n > 1 && r[0][0] === r[n - 1][0] && r[0][2] === r[n - 1][2] ? r.slice(0, -1) : r; };
  const R = rings.map(strip).filter(r => r.length >= 3);
  if (!R.length) return;
  const all = R.flat();
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(R[0].map(p => new THREE.Vector2(p[0], -p[2])), R.slice(1).map(h => h.map(p => new THREE.Vector2(p[0], -p[2])))); }
  catch { return; }
  for (const t of tris) {
    for (const k of t) { const p = all[k]; acc.p.push(p[0], p[1] + lift, p[2]); }
    acc.f.push(fi);
  }
}

function marker(acc, v, fi) {
  const [x, y, z] = v, r = 0.035, h = 1.3, d = 0.16;
  const a = [0, 1, 2].map(k => [x + r * Math.cos(k * 2.0944), z + r * Math.sin(k * 2.0944)]);
  for (let k = 0; k < 3; k++) {
    const p = a[k], q = a[(k + 1) % 3];
    acc.p.push(p[0], y, p[1], q[0], y, q[1], q[0], y + h, q[1], p[0], y, p[1], q[0], y + h, q[1], p[0], y + h, p[1]);
    acc.f.push(fi, fi);
  }
  const cy = y + h + d, ring = [[x + d, cy, z], [x, cy, z + d], [x - d, cy, z], [x, cy, z - d]];
  for (let k = 0; k < 4; k++) {
    const p = ring[k], q = ring[(k + 1) % 4];
    acc.p.push(x, cy + d, z, ...p, ...q, x, cy - d, z, ...q, ...p);
    acc.f.push(fi, fi);
  }
}

function makeLabel(text, bg = 'rgba(14,20,23,.88)', fg = '#ffffff') {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 40;
  g.font = `600 ${fs}px ${FONT}`;
  const w = Math.ceil(g.measureText(text).width) + 32;
  c.width = w; c.height = fs + 24;
  g.font = `600 ${fs}px ${FONT}`;
  g.fillStyle = bg;
  g.beginPath(); g.roundRect(0, 0, w, c.height, 16); g.fill();
  g.fillStyle = fg; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillText(text, w / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, transparent: true }));
  const h = 0.034;
  s.scale.set(h * w / c.height, h, 1);
  s.renderOrder = 300;
  return s;
}

function labelOf(props) {
  if (!props) return null;
  for (const k of ['label', 'name', 'Name', 'NAME', 'الاسم']) if (props[k] != null && props[k] !== '') return String(props[k]).slice(0, 24);
  return null;
}

function buildLayer(L) {
  if (L.group) { world.remove(L.group); disposeGroup(L.group); }
  const G = new THREE.Group();
  G.visible = L.visible;
  L.group = G;
  const idx = S.layers.indexOf(L), lift = 0.01 + idx * 0.004;
  const fill = { p: [], f: [] }, rib = { p: [], f: [] }, pts = { p: [], f: [] }, hit = { p: [], f: [] }, thin = [], labels = [], models = [];
  const seg = (P, l) => { for (let i = 1; i < P.length; i++) thin.push(P[i - 1][0], P[i - 1][1] + l, P[i - 1][2], P[i][0], P[i][1] + l, P[i][2]); };
  L.features.forEach((f, fi) => {
    const g = f.geometry;
    if (!g) return;
    const pkind = S.models ? classifyPoint(f.properties, L.name) : null;
    const doPoint = c => {
      const v = toLocal(c);
      let lh = 1.95;
      if (pkind && models.length < 3000) {
        const yaw = roadYaw(v) + (pkind === 'lp' ? Math.PI / 2 : 0);
        const m = makeModel(pkind, v, yaw, f.properties);
        if (m) { models.push(m); hitBox(hit, pkind, v, yaw, f.properties, fi); lh = labelHeight(pkind, f.properties); }
        else marker(pts, v, fi);
      } else marker(pts, v, fi);
      const t = labelOf(f.properties);
      if (t && labels.length < 200) labels.push([t, v, lh]);
    };
    const lkind = S.models ? classifyLine(f.properties, L.name) : null;
    const doLine = cs => {
      const P = cs.map(toLocal);
      ribbon(rib, P, 0.14, fi, lift + 0.006); seg(P, lift + 0.006);
      if (lkind === 'pipe' && models.length < 3000) { const m = makePipe(P, f.properties); if (m) models.push(m); }
    };
    const doPoly = rings => { const R = rings.map(r => r.map(toLocal)); polygonTris(fill, R, fi, lift); for (const P of R) { ribbon(rib, P, 0.07, fi, lift + 0.004); seg(P, lift + 0.004); } };
    if (g.type === 'Point') doPoint(g.coordinates);
    else if (g.type === 'MultiPoint') g.coordinates.forEach(doPoint);
    else if (g.type === 'LineString') doLine(g.coordinates);
    else if (g.type === 'MultiLineString') g.coordinates.forEach(doLine);
    else if (g.type === 'Polygon') doPoly(g.coordinates);
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(doPoly);
    else if (g.type === 'TIN') {
      const Vx = g.vertices.map(toLocal);
      for (const t of g.faces) {
        for (const k of t) fill.p.push(Vx[k][0], Vx[k][1] + lift, Vx[k][2]);
        fill.f.push(fi);
        if (g.faces.length <= 60000) seg([Vx[t[0]], Vx[t[1]], Vx[t[2]], Vx[t[0]]], lift + 0.004);
      }
    }
  });
  const mesh = (acc, opacity, order) => {
    if (!acc.p.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.p, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: L.color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
    m.renderOrder = order;
    m.userData = { layer: L, tri: acc.f, base: opacity };
    G.add(m);
  };
  mesh(fill, L.opacity, idx);
  mesh(rib, Math.min(1, L.opacity + 0.4), 100 + idx);
  mesh(pts, 1, 200 + idx);
  for (const m of models) { m.traverse(o => { if (o.userData.under) o.visible = S.under; }); G.add(m); }
  if (hit.p.length) { // صناديق التقاط غير مرئية للمجسمات
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(hit.p, 3));
    const hm = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    hm.renderOrder = 200 + idx;
    hm.userData = { layer: L, tri: hit.f, hit: true };
    G.add(hm);
  }
  if (thin.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(thin, 3));
    const ls = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: L.color, transparent: true, opacity: Math.min(1, L.opacity + 0.4), depthTest: false }));
    ls.renderOrder = 100 + idx;
    G.add(ls);
  }
  G.userData.labels = [];
  for (const [t, v, lh] of labels) {
    const s = makeLabel(t);
    s.position.set(v[0], v[1] + lh, v[2]);
    G.add(s);
    G.userData.labels.push(s);
  }
  world.add(G);
}

function applyLayerStyle(L) {
  if (!L.group) return;
  L.group.visible = L.visible;
  L.group.traverse(o => {
    if (!o.material || o.isSprite || o.userData.model || o.userData.hit) return;
    o.material.color.set(L.color);
    if (o.isLineSegments) o.material.opacity = Math.min(1, L.opacity + 0.4);
    else if (o.userData.base !== undefined) o.material.opacity = o.renderOrder < 100 ? L.opacity : o.renderOrder < 200 ? Math.min(1, L.opacity + 0.4) : 1;
  });
}

function addLayer(d) {
  const L = { id: 'L' + (++uid), name: d.name, color: d.color || PALETTE[S.layers.length % PALETTE.length], opacity: d.opacity ?? 0.55, visible: d.visible ?? true, features: d.features, demo: !!d.demo, src: d.src || '', group: null };
  S.layers.push(L);
  invalidateSegs();
  buildLayer(L);
  return L;
}

function removeLayer(L) {
  if (L.group) { world.remove(L.group); disposeGroup(L.group); }
  S.layers.splice(S.layers.indexOf(L), 1);
  invalidateSegs();
  S.layers.forEach(buildLayer);
}

function layerCenter(L) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of L.features) eachCoord(f.geometry, c => { if (c[0] < x0) x0 = c[0]; if (c[0] > x1) x1 = c[0]; if (c[1] < y0) y0 = c[1]; if (c[1] > y1) y1 = c[1]; });
  return isFinite(x0) ? { lon: (x0 + x1) / 2, lat: (y0 + y1) / 2 } : null;
}

function layerNearest(L) {
  let best = Infinity;
  for (const f of L.features) eachCoord(f.geometry, c => { const d = haversine(S.user.lon, S.user.lat, c[0], c[1]); if (d < best) best = d; });
  return best;
}

function computeZRef() {
  let best = Infinity, z = 0;
  for (const L of S.layers) for (const f of L.features) eachCoord(f.geometry, c => {
    if (c.length > 2 && isFinite(c[2])) { const [e, n] = S.enu.fwd(c[0], c[1]); const d = (e - S.user.e) ** 2 + (n - S.user.n) ** 2; if (d < best) { best = d; z = c[2]; } }
  });
  S.zRef = z;
}

function setOrigin(lat, lon) {
  S.enu = makeENU(lat, lon);
  const [e, n] = S.enu.fwd(S.user.lon, S.user.lat);
  S.user.e = e; S.user.n = n;
  invalidateSegs();
  S.layers.forEach(buildLayer);
  for (const m of S.measures) m.local = m.pts.map(p => { const [x, y] = S.enu.fwd(p[0], p[1]); return [x, p[2] || 0, -y]; });
  S.cur = S.cur.map(p => { const [x, y] = S.enu.fwd(p.lon, p.lat); const q = [x, p[1], -y]; q.lon = p.lon; q.lat = p.lat; return q; });
  rebuildMeasures();
}

function placeDemo() {
  for (const L of S.layers.filter(l => l.demo)) { if (L.group) { world.remove(L.group); disposeGroup(L.group); } S.layers.splice(S.layers.indexOf(L), 1); }
  const h = S.headingDeg * D2R;
  const e0 = S.user.e - Math.sin(h) * 10 - Math.cos(h) * 2.83, n0 = S.user.n - Math.cos(h) * 10 + Math.sin(h) * 2.83;
  for (const l of demoRoad(S.enu, e0, n0, S.headingDeg)) addLayer({ ...l, demo: true });
  invalidateSegs();
  S.layers.forEach(buildLayer);
  renderLayers();
}

// ---------- حفظ البيانات ----------
const DB = {
  open: () => new Promise((res, rej) => { const r = indexedDB.open('mirqab', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }),
  async set(k, v) { try { const db = await this.open(); await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); } catch { /* التخزين غير متاح */ } },
  async get(k) { try { const db = await this.open(); return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { return undefined; } },
};
let saveT = 0;
function saveLayers() {
  clearTimeout(saveT);
  saveT = setTimeout(() => DB.set('layers', S.layers.filter(l => !l.demo).map(l => ({ name: l.name, color: l.color, opacity: l.opacity, visible: l.visible, features: l.features, src: l.src }))), 150);
}
function saveMeasures() { try { localStorage.setItem('mirqab.measures', JSON.stringify(S.measures.map(m => ({ type: m.type, pts: m.pts, length: m.length, area: m.area, t: m.t, q: m.q })))); } catch { /* لا تخزين */ } }
function savePrefs() { try { localStorage.setItem('mirqab.prefs', JSON.stringify({ models: S.models, under: S.under, eyeH: S.eyeH, fovLong: S.fovLong, decl: S.decl, crs: $('crs').value, custom: $('crs-custom').value, url: $('ags-url').value })); } catch { /* لا تخزين */ } }

// ---------- واجهة: أدوات عامة ----------
let toastT = 0;
function toast(msg, ms = 3200) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

const SHEETS = { 'tb-layers': 'sh-layers', 'tb-adjust': 'sh-adjust', 'tb-tools': 'sh-tools', 'btn-menu': 'sh-menu' };
function openSheet(id) {
  if (id) $('start').hidden = true; // نافذة البدء لا تغطي القوائم
  for (const [b, s] of Object.entries(SHEETS)) {
    const on = s === id && $(s).hidden;
    $(s).hidden = !on;
    $(b).classList.toggle('on', on);
  }
  $('ident').hidden = true;
  if (id === 'sh-layers') renderLayers();
  if (id === 'sh-tools') renderMeasureList();
  if (id === 'sh-adjust') renderAdjust();
}
for (const b of Object.keys(SHEETS)) $(b).onclick = () => openSheet(SHEETS[b]);
document.querySelectorAll('[data-close]').forEach(b => (b.onclick = () => openSheet(null)));

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function renderLayers() {
  const box = $('layer-list');
  if (!S.layers.length) { box.innerHTML = '<p class="hint">لا توجد طبقات. استورد ملفات التصميم من قائمة البيانات.</p>'; return; }
  box.innerHTML = '';
  [...S.layers].reverse().forEach(L => {
    const d = layerNearest(L);
    const row = document.createElement('div');
    row.className = 'layer' + (L.visible ? '' : ' off');
    row.innerHTML = `<button class="ib" data-a="vis" aria-label="إظهار أو إخفاء">${svg(L.visible ? 'eye' : 'eyeoff')}</button>
      <input type="color" value="${L.color}" aria-label="لون الطبقة" id="c-${L.id}">
      <div class="nm">${esc(L.name)}<div class="meta"><span class="num">${L.features.length}</span> عنصر · على بُعد <span class="num">${esc(fmtLen(d))}</span></div></div>
      <div style="display:flex;gap:6px">${S.mode === 'sim' ? `<button class="ib" data-a="go" aria-label="الانتقال إلى الطبقة">${svg('go')}</button>` : ''}<button class="ib" data-a="del" aria-label="حذف الطبقة">${svg('trash')}</button></div>
      <input class="op" type="range" min="0.1" max="1" step="0.05" value="${L.opacity}" aria-label="شفافية الطبقة" id="o-${L.id}">`;
    row.querySelector('[data-a="vis"]').onclick = () => { L.visible = !L.visible; applyLayerStyle(L); renderLayers(); saveLayers(); };
    row.querySelector('[data-a="del"]').onclick = () => { removeLayer(L); renderLayers(); saveLayers(); };
    const go = row.querySelector('[data-a="go"]');
    if (go) go.onclick = () => { const c = layerCenter(L); if (c) { teleport(c.lat, c.lon); renderLayers(); } };
    row.querySelector('input[type="color"]').oninput = e => { L.color = e.target.value; applyLayerStyle(L); saveLayers(); };
    row.querySelector('.op').oninput = e => { L.opacity = +e.target.value; applyLayerStyle(L); saveLayers(); };
    box.appendChild(row);
  });
}

$('mdl-on').onchange = e => { S.models = e.target.checked; S.layers.forEach(buildLayer); savePrefs(); };
$('mdl-under').onchange = e => { S.under = e.target.checked; for (const L of S.layers) if (L.group) L.group.traverse(o => { if (o.userData.under) o.visible = S.under; }); savePrefs(); };
$('z-elev').onchange = e => {
  S.zMode = e.target.checked ? 'elev' : 'flat';
  if (S.zMode === 'elev') computeZRef();
  S.layers.forEach(buildLayer);
};

// ---------- الضبط ----------
function camYawENU() { // اتجاه الكاميرا عكس عقارب الساعة من الشمال، في إطار التصميم
  return -S.headingDeg * D2R;
}

function shift(fwdM, rightM) {
  if (S.mode === 'xr') {
    xrFwd(fwdV);
    S.geo.tx += fwdV.x * fwdM - fwdV.z * rightM;
    S.geo.tz += fwdV.z * fwdM + fwdV.x * rightM;
    setFollow(false);
  } else {
    const h = S.headingDeg * D2R;
    S.adj.e += Math.sin(h) * fwdM + Math.cos(h) * rightM;
    S.adj.n += Math.cos(h) * fwdM - Math.sin(h) * rightM;
  }
  renderAdjust();
}

function rotate(deg) { // موجب = مع عقارب الساعة عند النظر من أعلى
  const d = deg * D2R;
  if (S.mode === 'xr') {
    const [x, z] = rotY(-d, S.geo.tx - xr.pos.x, S.geo.tz - xr.pos.z);
    S.geo.phi -= d; S.geo.tx = xr.pos.x + x; S.geo.tz = xr.pos.z + z;
    setFollow(false);
  } else S.adj.yaw += d;
  renderAdjust();
}

function setFollow(v) {
  S.follow = v;
  $('follow').checked = v;
  if (S.mode === 'xr') { if (v) xrDropAnchor(); else xrRebind(); }
}

function renderAdjust() {
  const xrm = S.mode === 'xr';
  $('adj-sensor').hidden = xrm;
  $('adj-ground').hidden = !xrm;
  $('follow-t').textContent = xrm ? 'محاذاة تلقائية بـ GPS والبوصلة' : 'تتبّع الموقع بـ GPS';
  const a = S.adj;
  const parts = [];
  if (!xrm) {
    if (Math.abs(a.e) > 1e-3 || Math.abs(a.n) > 1e-3) parts.push(`شرق ${a.e.toFixed(2)} م، شمال ${a.n.toFixed(2)} م`);
    if (Math.abs(a.yaw) > 1e-4) parts.push(`دوران ${(a.yaw * R2D).toFixed(1)}°`);
  }
  if (Math.abs(xrm ? 0 : a.up) > 1e-3) parts.push(`ارتفاع ${a.up.toFixed(2)} م`);
  $('adj-read').textContent = parts.length ? 'الإزاحة الحالية: ' + parts.join(' · ') : xrm ? (S.follow ? 'جارٍ تحديد موضع التصميم من GPS والبوصلة… قف ثابتاً.' : 'التصميم مثبّت على الأرض ويتتبّعه ARCore.') : 'بدون إزاحة';
  renderAlign();
  $('eye-v').textContent = S.eyeH.toFixed(2) + ' م';
  $('decl-v').textContent = (S.decl >= 0 ? '+' : '') + S.decl.toFixed(1) + '°';
  $('fov-v').textContent = S.fovLong + '°';
}

document.querySelectorAll('[data-mv]').forEach(b => (b.onclick = () => { const k = b.dataset.mv, s = S.step; shift(k === 'f' ? s : k === 'b' ? -s : 0, k === 'r' ? s : k === 'l' ? -s : 0); }));
document.querySelectorAll('[data-rot]').forEach(b => (b.onclick = () => rotate(+b.dataset.rot * S.rotStep)));
document.querySelectorAll('[data-up]').forEach(b => (b.onclick = () => { const d = +b.dataset.up * Math.min(S.step, 0.5); if (S.mode === 'xr') { S.geo.ty += d; setFollow(false); } else S.adj.up += d; renderAdjust(); }));
const segPick = (id, fn) => $(id).querySelectorAll('button').forEach(b => (b.onclick = () => { $(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn(+b.dataset.v); }));
segPick('seg-step', v => (S.step = v));
segPick('seg-rot', v => (S.rotStep = v));
$('follow').onchange = e => { setFollow(e.target.checked); if (S.follow) { S.align.length = 0; if (S.mode === 'xr') { xrSettle(); toast('قف ثابتاً بضع ثوانٍ لإعادة تحديد موضع التصميم'); } } renderAdjust(); };
$('decl').oninput = e => { S.decl = +e.target.value; renderAdjust(); savePrefs(); };
$('eye').oninput = e => { S.eyeH = +e.target.value; renderAdjust(); savePrefs(); };
$('fov').oninput = e => { S.fovLong = +e.target.value; renderAdjust(); resize(); savePrefs(); };
$('adj-reset').onclick = () => { S.adj = { e: 0, n: 0, up: 0, yaw: 0 }; S.align.length = 0; if (S.mode === 'xr') { xrSettle(); setFollow(true); } renderAdjust(); toast('أُعيد ضبط موضع التصميم'); };
$('adj-ground').onclick = () => { if (xr.hitY != null) { S.geo.ty = xr.hitY; if (S.mode === 'xr') setFollow(false); toast('ثُبّت مستوى الأرض عند المؤشر'); } else toast('وجّه الهاتف نحو الأرض حتى يظهر المؤشر'); };

// ---------- المحاذاة على نقاط معلومة ----------
// نقاط التصميم المعروفة (نقاط، أركان، رؤوس) في الطبقات الظاهرة
function designPoints() {
  const out = [], seen = new Set();
  const add = (name, c, ctl = false) => { const k = c[0].toFixed(7) + ',' + c[1].toFixed(7); if (seen.has(k)) return; seen.add(k); out.push({ name, c, ctl }); };
  // النقاط المسمّاة أولاً (نقاط التحكم والمناهل...) حتى لا تحجبها رؤوس مضلع لها الإحداثيات نفسها
  for (const L of S.layers) {
    if (!L.visible) continue;
    L.features.forEach((f, i) => {
      const g = f.geometry;
      if (g && g.type === 'Point') add(labelOf(f.properties) || `${L.name} · نقطة ${i + 1}`, g.coordinates, !!(f.properties && (f.properties.control === true || +f.properties.control === 1)));
    });
  }
  for (const L of S.layers) {
    if (!L.visible) continue;
    L.features.forEach((f, i) => {
      const g = f.geometry; if (!g) return;
      const lab = labelOf(f.properties);
      if (g.type === 'Point') return;
      else if (g.type === 'Polygon') { const r = g.coordinates[0]; for (let k = 0; k < r.length - 1; k++) add(`${lab || L.name} · ركن ${k + 1}`, r[k]); }
      else if (g.type === 'LineString') { const cs = g.coordinates; if (cs.length <= 12) cs.forEach((c, k) => add(`${lab || L.name} · رأس ${k + 1}`, c)); else { add(`${lab || L.name} · البداية`, cs[0]); add(`${lab || L.name} · النهاية`, cs[cs.length - 1]); } }
    });
  }
  // نقاط التحكم المرصودة أولاً، ثم نقاط المطابقة السابقة
  let prev = [];
  try { prev = JSON.parse(localStorage.getItem('mirqab.lastCal') || '[]'); } catch { /* لا تخزين */ }
  for (const p of out) p.prev = prev.some(q => q.c && Math.abs(q.c[0] - p.c[0]) < 1e-8 && Math.abs(q.c[1] - p.c[1]) < 1e-8);
  return out.sort((a, b) => (b.ctl - a.ctl) || (b.prev - a.prev));
}
// ---------- إعداد المحطة: نقطة وقوف ونقطة توجيه معلومتان ----------
function alignTitle() { return S.stn.step === 1 ? 'المحطة ١/٢: نقطة الوقوف' : S.stn.step === 2 ? 'المحطة ٢/٢: نقطة التوجيه' : 'محاذاة: ' + (S.alPick ? S.alPick.name : ''); }
function alignHint() {
  const n = S.alPick ? S.alPick.name : '';
  return S.stn.step === 1 ? `ضع المؤشر على علامة «${n}» عند قدميك ثم اضغط +`
    : S.stn.step === 2 ? `وجّه المؤشر إلى علامة «${n}» ثم اضغط +. كلما ثبّتّ الهاتف كانت النتيجة أدق`
    : `ضع المؤشر على «${n}» في الواقع ثم اضغط +`;
}
function stnLocalDist(a, b) { const p = S.enu.fwd(a.c[0], a.c[1]), q = S.enu.fwd(b.c[0], b.c[1]); return Math.hypot(p[0] - q[0], p[1] - q[1]); }
function renderStation() {
  const P = designPoints().filter(p => !/ · (ركن|رأس|البداية|النهاية)/.test(p.name) || p.ctl);
  S.stnCands = P;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('mirqab.station') || '{}'); } catch { /* لا تخزين */ }
  const idx = name => P.findIndex(p => p.name === name);
  let si = idx(S.stn.st ? S.stn.st.name : saved.st), bi = idx(S.stn.bs ? S.stn.bs.name : saved.bs);
  if (si < 0) { // الافتراضي: أقرب نقطة تحكم إليك (أو أول نقطة تحكم)
    let best = -1, bd = Infinity;
    P.forEach((p, i) => { if (!p.ctl && P.some(q => q.ctl)) return; const [e, n] = S.enu.fwd(p.c[0], p.c[1]); const d = Math.hypot(e - S.user.e, n - S.user.n); if (d < bd) { bd = d; best = i; } });
    si = Math.max(0, best);
  }
  if (bi < 0 || bi === si) { // الافتراضي: أبعد نقطة (من النوع نفسه) في حدود 40 م، وإلا الأقرب بعد ذلك
    let best = -1, bd = -1, alt = -1, ad = Infinity;
    P.forEach((p, i) => {
      if (i === si || (P[si] && P[si].ctl && !p.ctl)) return;
      const d = P[si] ? stnLocalDist(P[si], p) : 0;
      if (d >= 5 && d <= 40 && d > bd) { bd = d; best = i; }
      if (d > 40 && d < ad) { ad = d; alt = i; }
    });
    bi = best >= 0 ? best : alt >= 0 ? alt : (si === 0 ? 1 : 0);
  }
  const opts = P.map((p, i) => `<option value="${i}">${p.ctl ? '◆ ' : ''}${esc(p.name)}</option>`).join('');
  $('stn-pt').innerHTML = $('stn-bs').innerHTML = opts || '<option value="">لا توجد نقاط مسمّاة في الطبقات الظاهرة</option>';
  if (P.length) { $('stn-pt').value = String(si); $('stn-bs').value = String(Math.min(bi, P.length - 1)); }
  stationInfo();
}
function stationInfo() {
  const P = S.stnCands || [], a = P[+$('stn-pt').value], b = P[+$('stn-bs').value];
  let t = '', ok = !!(a && b);
  if (a && b && a === b) { t = 'اختر نقطتين مختلفتين.'; ok = false; }
  else if (a && b) {
    const d = stnLocalDist(a, b);
    t = `المسافة بين النقطتين ${d.toFixed(2)} م.`;
    if (d < 5) t += ' قريبتان جداً: اختر نقطة توجيه أبعد (10 إلى 40 م) ليكون الاتجاه دقيقاً.';
    else if (d > 60) t += ' بعيدتان: قد يصعب وضع المؤشر بدقة على نقطة التوجيه. الأفضل 10 إلى 40 م.';
    else t += ' مسافة مناسبة.';
  }
  const C = S.stnCheck;
  if (C && !S.stn.step) t += `\nآخر إعداد: الفرق بين المسافة في التصميم والواقع ${cm(C.df)}${C.ok ? ' (مقبول)' : ' (كبير، أعد الإعداد)'}.`;
  $('stn-info').textContent = t;
  $('stn-go').disabled = !ok;
}
$('stn-pt').onchange = $('stn-bs').onchange = () => { S.stn.st = null; S.stn.bs = null; stationInfo(); };
$('stn-go').onclick = () => {
  const P = S.stnCands || [], a = P[+$('stn-pt').value], b = P[+$('stn-bs').value];
  if (!a || !b || a === b) return;
  if (S.mode !== 'xr') return toast('إعداد المحطة يحتاج وضع ARCore الدقيق: القائمة ☰ ← ARCore الدقيق');
  try { localStorage.setItem('mirqab.station', JSON.stringify({ st: a.name, bs: b.name })); } catch { /* لا تخزين */ }
  S.stn = { step: 1, st: a, bs: b };
  S.align.length = 0; S.alignFit = null; S.stnCheck = null;
  S.alPick = a;
  startTool('align');
  S.stn.step = 1; // startTool لا يغيّرها، لكن stopTool السابق قد يصفّرها
  $('m-title').textContent = alignTitle(); $('m-hint').textContent = alignHint();
};

function alignCandidates() {
  return designPoints().map(p => { const [e, n] = S.enu.fwd(p.c[0], p.c[1]); return { ...p, d: Math.hypot(e - S.user.e, n - S.user.n) }; }).sort((a, b) => (b.ctl - a.ctl) || (a.d - b.d)).slice(0, 120);
}

function renderAlign() {
  if (!S.stn.step) renderStation();
  const sel = $('al-pick'), prev = sel.value;
  const C = alignCandidates();
  S.alCands = C;
  sel.innerHTML = C.length ? C.map((c, i) => `<option value="${i}">${c.ctl ? '◆ ' : ''}${esc(c.name)} — على بعد ${c.d < 1000 ? c.d.toFixed(0) + ' م' : (c.d / 1000).toFixed(1) + ' كم'}</option>`).join('') : '<option value="">لا توجد نقاط في الطبقات الظاهرة</option>';
  if (prev && +prev < C.length) sel.value = prev;
  $('al-go').disabled = !C.length;
  const A = S.align, F = S.alignFit;
  let t = '';
  if (F && F.n >= 3) {
    t = `مطابقة على ${F.n} نقاط (${calName(F)}). الخطأ المتبقي لكل نقطة: ` + F.per.map(p => `${p.name} ${cm(p.res)}`).join('، ') + `. الجذر التربيعي للمتوسط ${cm(F.rms)}، الأكبر ${cm(F.max)}.`;
    if (F.max > 0.10) t += ' خطأ أكبر من 10 سم: أعد رصد تلك النقطة أو تحقّق من إحداثياتها.';
  } else if (A.length) {
    t = 'نقاط المحاذاة: ' + A.map(a => a.name).join('، ') + '.';
    if (A.length >= 2) {
      const a0 = A[A.length - 2], a1 = A[A.length - 1];
      const dd = Math.hypot(a1.a[0] - a0.a[0], a1.a[1] - a0.a[1]), dr = Math.hypot(a1.b[0] - a0.b[0], a1.b[1] - a0.b[1]);
      t += ` المسافة بين النقطتين: في التصميم ${dd.toFixed(2)} م، وفي الواقع ${dr.toFixed(2)} م (الفرق ${Math.abs(dd - dr) < 1 ? (Math.abs(dd - dr) * 100).toFixed(0) + ' سم' : Math.abs(dd - dr).toFixed(2) + ' م'}).`;
      t += ' أضف نقطة ثالثة للتحقق من الدقة.';
    } else if (S.mode === 'xr') t += ' أضف نقطة ثانية بعيدة عن الأولى لتصحيح الاتجاه.';
  }
  $('al-read').textContent = t;
}

let alMark = null;
function showAlignMark(on) {
  if (alMark) { world.remove(alMark); disposeGroup(alMark); alMark = null; }
  if (!on || !S.alPick) return;
  const v = toLocal(S.alPick.c);
  alMark = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 40), new THREE.MeshBasicMaterial({ color: 0xffb21e, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.95 }));
  ring.rotation.x = -Math.PI / 2;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 8), new THREE.MeshBasicMaterial({ color: 0xffb21e, depthTest: false, transparent: true }));
  pin.position.y = 0.8;
  ring.renderOrder = pin.renderOrder = 450;
  alMark.add(ring, pin);
  alMark.position.set(v[0], v[1] + 0.03, v[2]);
  const s = makeLabel(S.alPick.name, 'rgba(255,178,30,.95)', '#14202b');
  s.position.set(0, 1.9, 0);
  alMark.add(s);
  world.add(alMark);
}

$('al-go').onclick = () => {
  const c = S.alCands && S.alCands[+$('al-pick').value];
  if (!c) return;
  S.alPick = c;
  startTool('align');
};
// نقاط تحكم مرصودة يدخلها المستخدم (اختياري): تُضاف طبقةً وتُقدَّم في قائمة المحاذاة
$('ctl-add').onclick = async () => {
  const lines = $('ctl-txt').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const feats = [], bad = [];
  lines.forEach((ln, i) => {
    const f = ln.split(/[,;\t]+|\s{2,}/).map(x => x.trim()).filter(x => x !== '');
    let name, nums;
    if (f.length >= 3 && !isFinite(+f[0])) { name = f[0]; nums = f.slice(1).map(Number); } else { name = `CP${i + 1}`; nums = f.map(Number); }
    if (nums.length < 2 || !nums.slice(0, 3).every(isFinite)) { bad.push(i + 1); return; }
    const c = nums.length >= 3 ? [nums[0], nums[1], nums[2]] : [nums[0], nums[1]];
    feats.push({ type: 'Feature', properties: { name, control: true, ...(c.length > 2 ? { z: c[2] } : {}) }, geometry: { type: 'Point', coordinates: c } });
  });
  if (!feats.length) return toast('لم أجد نقاطاً صالحة. اكتب كل نقطة في سطر: الاسم, شرقي, شمالي', 5000);
  try {
    const file = new File([JSON.stringify({ type: 'FeatureCollection', features: feats })], 'control.geojson', { type: 'application/geo+json' });
    const r = await parseFiles([file], { crs: $('crs').value, customDef: $('crs-custom').value.trim(), userLon: S.user.lon });
    for (const L of S.layers.filter(l => l.name === 'نقاط التحكم')) removeLayer(L);
    addImported([{ name: 'نقاط التحكم', color: '#ffb21e', opacity: 1, features: r.layers[0].features }], [...r.notes, bad.length ? `تُركت أسطر غير مفهومة: ${bad.join('، ')}.` : '']);
    renderAlign();
  } catch (err) { toast('تعذّرت قراءة نقاط التحكم: ' + (err && err.message ? err.message : err), 7000); }
};
$('al-clear').onclick = () => { S.align.length = 0; S.alignFit = null; renderAlign(); toast('مُسحت نقاط المحاذاة'); };

function captureAlign(r) {
  const D = toLocal(S.alPick.c), H = r.scene;
  // أزل أي زوج سابق للنقطة نفسها، ثم أضف الجديد
  const name = S.alPick.name;
  for (let i = S.align.length - 1; i >= 0; i--) if (S.align[i].name === name) S.align.splice(i, 1);
  S.align.push({ name, a: [D[0], D[2]], b: [H[0], H[2]], w: 1, ctl: !!S.alPick.ctl, c: S.alPick.c });
  // تُحفظ النقاط المستخدمة ليوجّهك المرشد إليها نفسها بعد إعادة تشغيل ARCore
  try { localStorage.setItem('mirqab.lastCal', JSON.stringify(S.align.map(p => ({ name: p.name, c: p.c })))); } catch { /* لا تخزين */ }
  if (S.align.length > 10) S.align.shift();
  S.alignFit = null;
  if (S.mode === 'xr') {
    let phi = S.geo.phi, tx, tz;
    if (S.align.length >= 2) { const f = fitRigid2D(S.align); phi = f.phi; tx = f.tx; tz = f.tz; S.alignFit = alignStats(S.align, phi, tx, tz); xr.lostAtAlign = xr.lostCount; }
    else { const [rx, rz] = rotY(phi, D[0], D[2]); tx = H[0] - rx; tz = H[2] - rz; }
    S.geo.phi = phi; S.geo.tx = tx; S.geo.tz = tz; S.geo.ty = H[1] - D[1];
    world.position.set(S.geo.tx, S.geo.ty, S.geo.tz);
    world.rotation.y = S.geo.phi;
  } else {
    // خارج ARCore: إزاحة فقط (الدوران يتطلب تتبّع ARCore)
    S.adj.e = H[0] - D[0];
    S.adj.n = -(H[2] - D[2]);
    S.adj.up = H[1] - D[1];
  }
  setFollow(false);
  if (navigator.vibrate) try { navigator.vibrate([20, 40, 20]); } catch { /* غير مدعوم */ }
  if (S.stn.step === 1) { // ثُبّتت نقطة الوقوف: انتقل إلى نقطة التوجيه دون إغلاق الأداة
    S.stn.step = 2; S.alPick = S.stn.bs;
    showAlignMark(true);
    $('m-title').textContent = alignTitle(); $('m-hint').textContent = alignHint();
    toast(`ثُبّتت نقطة الوقوف «${name}». الآن وجّه المؤشر إلى نقطة التوجيه «${S.stn.bs.name}»`, 6000);
    renderAlign();
    return;
  }
  if (S.stn.step === 2) { // اكتمل إعداد المحطة: تحقّق من المسافة بين العلامتين
    S.stn.step = 0;
    const A = S.align, a0 = A[A.length - 2], a1 = A[A.length - 1];
    const dd = Math.hypot(a1.a[0] - a0.a[0], a1.a[1] - a0.a[1]), dr = Math.hypot(a1.b[0] - a0.b[0], a1.b[1] - a0.b[1]), df = Math.abs(dd - dr);
    S.stnCheck = { dd, dr, df, ok: df <= Math.max(0.10, dd * 0.01), at: Date.now() };
    toast(S.stnCheck.ok ? `المحطة جاهزة. المسافة بين العلامتين ${dd.toFixed(2)} م في التصميم و${dr.toFixed(2)} م في الواقع (الفرق ${cm(df)}).`
      : `انتبه: الفرق بين المسافتين ${cm(df)} (${dd.toFixed(2)} م في التصميم و${dr.toFixed(2)} م في الواقع). تأكد أن المؤشر كان على العلامتين، وأن إحداثياتهما صحيحة، ثم أعد الإعداد.`, 9000);
    stopTool();
    renderAlign();
    return;
  }
  const F = S.alignFit;
  toast(F && F.n >= 3 ? `حُوذي التصميم على ${F.n} نقاط · الخطأ المتبقي ${cm(F.rms)} (الأكبر ${cm(F.max)})` : S.align.length >= 2 && S.mode === 'xr' ? `حُوذي التصميم على ${S.align.length} نقاط. أضف نقطة ثالثة للتحقق من الدقة` : `حُوذي التصميم على «${name}»`, 5500);
  stopTool();
  renderAlign();
}

// ---------- الدقة: أخطاء المطابقة وتقدير الدقة في أي مكان ----------
const cm = v => (v < 1 ? (v * 100).toFixed(1) + ' سم' : v.toFixed(2) + ' م');
function calName(F) { return F && F.ctl ? 'نقاط تحكم مرصودة' : 'معالم من التصميم'; }
function alignStats(A, phi, tx, tz) {
  const per = A.map(p => { const [rx, rz] = rotY(phi, p.a[0], p.a[1]); return { name: p.name, res: Math.hypot(rx + tx - p.b[0], rz + tz - p.b[1]) }; });
  const n = A.length, cx = A.reduce((s, p) => s + p.a[0], 0) / n, cz = A.reduce((s, p) => s + p.a[1], 0) / n;
  let span = 0;
  for (const p of A) span = Math.max(span, Math.hypot(p.a[0] - cx, p.a[1] - cz));
  const rms = Math.sqrt(per.reduce((s, p) => s + p.res * p.res, 0) / n);
  let max = 0, maxName = '';
  for (const p of per) if (p.res > max) { max = p.res; maxName = p.name; }
  // مع نقطتين فقط ينطبق الحل عليهما تماماً، فلا يُعرف الخطأ الحقيقي
  return { n, per, rms, max, maxName, span, c: [cx, cz], ctl: A.every(p => p.ctl) };
}
// تقدير خطأ الموضع عند نقطة في إحداثيات التصميم: خطأ المطابقة + أثر خطأ الاتجاه مع البعد عن مركز النقاط
function posErr(l) {
  const F = S.alignFit;
  if (!F || F.n < 3) return null;
  const D = Math.hypot(l[0] - F.c[0], l[2] - F.c[1]);
  return F.rms + D * F.rms * Math.SQRT2 / Math.max(F.span, 1);
}
function userLocal() { return S.mode === 'xr' ? world.worldToLocal(gW.copy(xr.pos)) : null; }
// جودة القياس الحالي لتُحفظ معه
function measureQuality(P) {
  if (S.mode !== 'xr') return { src: S.mode, note: S.mode === 'sim' ? 'محاكاة' : 'مستشعرات الهاتف: تقريبي، لا يصلح للتدقيق' };
  const F = S.alignFit, q = { src: 'xr', lost: xr.lostCount > (S.measLost0 ?? xr.lostCount) };
  if (F && F.n >= 3) { q.cal = F.ctl ? 'ctl' : 'design'; q.n = F.n; q.rms = +F.rms.toFixed(3); q.pos = +Math.max(...P.map(posErr)).toFixed(3); }
  else if (S.align.length >= 2) { q.cal = 'two'; q.n = S.align.length; }
  else q.cal = 'gps', q.gpsAcc = xr.lockAcc ? +xr.lockAcc.toFixed(1) : null;
  return q;
}
function qualityText(q) {
  if (!q) return '';
  if (q.src !== 'xr') return q.note || '';
  let t = q.cal === 'ctl' || q.cal === 'design' ? `موضع ± ${cm(q.pos)} تقديراً (${q.n} نقاط ${q.cal === 'ctl' ? 'تحكم' : 'من التصميم'}، خطأ ${cm(q.rms)})`
    : q.cal === 'two' ? 'مطابق بنقطتين: الدقة غير متحقق منها'
      : `موضع تقريبي من GPS${q.gpsAcc ? ' ± ' + q.gpsAcc + ' م' : ''}`;
  if (q.lost) t += ' · انقطع التتبّع أثناء القياس، أعده';
  return t;
}

// ---------- القياس ----------
function makeMeasureGroup(P, closed, alpha = 1) {
  const G = new THREE.Group();
  const acc = { p: [], f: [] }, fill = { p: [], f: [] };
  const line = closed && P.length > 2 ? [...P, P[0]] : P;
  ribbon(acc, line, 0.045, 0, 0.03);
  if (closed && P.length > 2) polygonTris(fill, [P], 0, 0.025);
  const add = (a, color, opacity, order) => {
    if (!a.p.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
    m.renderOrder = order;
    G.add(m);
  };
  add(fill, MEASURE_COLOR, 0.38 * alpha, 400);
  add(acc, '#ffffff', 0.95 * alpha, 401);
  const coneG = new THREE.ConeGeometry(0.06, 0.2, 12);
  coneG.rotateX(Math.PI);
  const coneM = new THREE.MeshBasicMaterial({ color: '#ff4d4f', depthTest: false, transparent: true, opacity: alpha });
  for (const p of P) { const c = new THREE.Mesh(coneG, coneM); c.position.set(p[0], p[1] + 0.13, p[2]); c.renderOrder = 402; G.add(c); }
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const s = makeLabel(fmtLen(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])), '#ffffff', '#10161a');
    s.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.12, (a[2] + b[2]) / 2);
    s.scale.multiplyScalar(0.8);
    s.renderOrder = 403;
    G.add(s);
  }
  return G;
}

function rebuildMeasures() {
  disposeGroup(measG);
  measG.clear();
  for (const m of S.measures) measG.add(makeMeasureGroup(m.local, m.type === 'area', 0.75));
  if (S.cur.length) measG.add(makeMeasureGroup(S.cur, false));
}

// هندسة حيّة تُحدَّث كل إطار: الخط المطاطي والتعبئة المؤقتة
const live = (() => {
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }));
  line.renderOrder = 404; line.frustumCulled = false;
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 9), 3));
  const fill = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: MEASURE_COLOR, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
  fill.renderOrder = 399; fill.frustumCulled = false;
  liveG.add(line, fill);
  liveG.visible = false;
  return { line, fill };
})();

// في وضع ARCore تُحسب الأطوال من إحداثيات التتبع نفسها، فلا يتأثر القياس بأي تعديل لموضع التصميم بين النقرات
function measurePts(withReticle) {
  const r = withReticle ? S.reticle : null;
  const useXR = S.mode === 'xr' && S.cur.every(p => p.xr && p.sess === xr.sess) && (!r || !!r.scene);
  const P = S.cur.map(p => (useXR ? p.xr : [p[0], p[1], p[2]]));
  if (r) P.push(useXR ? r.scene : r.local);
  return P;
}
function measureStats() {
  const P = measurePts(true);
  const area = S.tool === 'area';
  return { len: pathLength(P, area && P.length > 2), area: area ? polyArea3(P) : 0, n: P.length };
}

function updateMeasureLive() {
  if (!S.tool) { liveG.visible = false; return; }
  const r = S.reticle, n = S.cur.length;
  $('crosshair').classList.toggle('bad', !r);
  $('m-hint').hidden = !!r && n > 0;
  $('m-hint').textContent = S.tool === 'align' ? (r ? alignHint() : `وجّه المؤشر نحو الأرض عند علامة «${S.alPick ? S.alPick.name : ''}»`) : r ? 'اضغط + لتثبيت أول نقطة' : 'وجّه المؤشر نحو الأرض';
  $('m-coord').textContent = r ? `${r.lat.toFixed(6)}  ${r.lon.toFixed(6)}` : '—';
  const st = measureStats();
  $('ro-len').textContent = fmtLen(st.len);
  $('ro-area').textContent = fmtArea(st.area);
  const chip = $('seg-chip');
  if (r && n) {
    const a = S.cur[n - 1], b = r.local;
    chip.hidden = false;
    const MP = measurePts(true);
    chip.textContent = fmtLen(dist3(MP[MP.length - 2], MP[MP.length - 1]));
    const p = live.line.geometry.attributes.position;
    p.setXYZ(0, a[0], a[1] + 0.03, a[2]);
    p.setXYZ(1, b[0], b[1] + 0.03, b[2]);
    const closing = S.tool === 'area' && n > 1;
    if (closing) p.setXYZ(2, S.cur[0][0], S.cur[0][1] + 0.03, S.cur[0][2]);
    p.needsUpdate = true;
    live.line.geometry.setDrawRange(0, closing ? 3 : 2);
    live.fill.visible = closing && n < 60;
    if (live.fill.visible) {
      const acc = { p: [], f: [] };
      polygonTris(acc, [[...S.cur, b]], 0, 0.02);
      const fp = live.fill.geometry.attributes.position;
      fp.array.set(acc.p.slice(0, fp.array.length));
      fp.needsUpdate = true;
      live.fill.geometry.setDrawRange(0, Math.min(acc.p.length, fp.array.length) / 3);
    }
    liveG.visible = true;
  } else { chip.hidden = true; liveG.visible = false; }
}

function startTool(tool) {
  S.tool = tool;
  S.cur = [];
  openSheet(null);
  $('measure').hidden = false;
  $('ui').classList.add('measuring');
  $('toolbar').hidden = $('btn-menu').hidden = $('btn-map').hidden = true;
  $('ro-area-box').hidden = tool !== 'area';
  $('readout').hidden = tool === 'align';
  $('m-done').hidden = $('m-undo').hidden = tool === 'align';
  $('m-hint').textContent = tool === 'align' ? alignHint() : 'وجّه المؤشر نحو الأرض ثم اضغط +';
  showAlignMark(tool === 'align');
  $('ro-len-t').textContent = tool === 'area' ? 'المحيط' : 'المسافة';
  $('m-title').textContent = tool === 'align' ? alignTitle() : tool === 'area' ? 'مساحة' : 'مسافة';
  $('m-ic').innerHTML = svg(tool === 'align' ? 'target' : tool === 'area' ? 'area' : 'ruler');
  rebuildMeasures();
}

function stopTool() {
  const wasAlign = S.tool === 'align';
  S.stn.step = 0;
  S.tool = null;
  showAlignMark(false);
  $('readout').hidden = false;
  $('m-done').hidden = $('m-undo').hidden = false;
  if (wasAlign) setTimeout(() => openSheet('sh-adjust'), 0);
  S.cur = [];
  $('measure').hidden = true;
  $('ui').classList.remove('measuring');
  $('toolbar').hidden = $('btn-menu').hidden = $('btn-map').hidden = false;
  reticle.visible = false;
  rebuildMeasures();
}

function addPoint() {
  const r = S.reticle;
  if (!r) return toast('وجّه المؤشر نحو الأرض أولاً');
  if (S.tool === 'align') return captureAlign(r);
  const p = [...r.local];
  p.lon = r.lon; p.lat = r.lat;
  if (S.mode === 'xr' && r.scene) { p.xr = [...r.scene]; p.sess = xr.sess; }
  if (!S.cur.length) S.measLost0 = xr.lostCount;
  S.cur.push(p);
  rebuildMeasures();
  if (navigator.vibrate) try { navigator.vibrate(15); } catch { /* غير مدعوم */ }
}

function finishMeasure() {
  const need = S.tool === 'area' ? 3 : 2;
  if (S.cur.length < need) return toast(S.tool === 'area' ? 'ثبّت ثلاث نقاط على الأقل لحساب المساحة' : 'ثبّت نقطتين على الأقل لحساب المسافة');
  const P = S.cur.map(p => [p[0], p[1], p[2]]), M = measurePts(false);
  const m = {
    type: S.tool, local: P, pts: S.cur.map(p => [+p.lon.toFixed(8), +p.lat.toFixed(8), +p[1].toFixed(3)]),
    length: pathLength(M, S.tool === 'area'), area: S.tool === 'area' ? polyArea3(M) : 0, t: Date.now(), q: measureQuality(P),
  };
  S.measures.push(m);
  saveMeasures();
  toast(m.type === 'area' ? `حُفظت المساحة: ${fmtArea(m.area)} · المحيط ${fmtLen(m.length)}` : `حُفظت المسافة: ${fmtLen(m.length)}`, 4200);
  S.cur = [];
  rebuildMeasures();
}

function measuresGeoJSON() {
  return {
    type: 'FeatureCollection',
    features: S.measures.map((m, i) => ({
      type: 'Feature',
      properties: { id: i + 1, type: m.type, length_m: +m.length.toFixed(3), area_m2: +m.area.toFixed(3), time: new Date(m.t).toISOString(), ...(m.q ? { accuracy: qualityText(m.q), calibration: m.q.cal || m.q.src, calib_points: m.q.n ?? null, calib_rms_m: m.q.rms ?? null, pos_err_est_m: m.q.pos ?? null, tracking_lost: !!m.q.lost } : {}) },
      geometry: m.type === 'area' ? { type: 'Polygon', coordinates: [[...m.pts, m.pts[0]]] } : { type: 'LineString', coordinates: m.pts },
    })),
  };
}

function download(name, blob) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch { return false; }
}

function renderMeasureList() {
  const box = $('m-list');
  $('m-export').hidden = !S.measures.length;
  if (!S.measures.length) { box.innerHTML = '<p class="hint">لا توجد قياسات محفوظة بعد.</p>'; return; }
  box.innerHTML = '';
  S.measures.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'mrow';
    const main = m.type === 'area' ? fmtArea(m.area) : fmtLen(m.length);
    const sub = (m.type === 'area' ? `المحيط ${fmtLen(m.length)} · ${m.pts.length} نقاط` : `${m.pts.length} نقاط`) + (m.q ? ' · ' + qualityText(m.q) : '');
    row.innerHTML = `${svg(m.type === 'area' ? 'area' : 'ruler')}<div class="v"><span class="num">${esc(main)}</span><small><span class="num">${esc(sub)}</span></small></div><button class="ib" aria-label="حذف القياس">${svg('trash')}</button>`;
    row.querySelector('button').onclick = () => { S.measures.splice(i, 1); saveMeasures(); rebuildMeasures(); renderMeasureList(); };
    box.appendChild(row);
  });
}

$('t-area').onclick = () => startTool('area');
$('t-dist').onclick = () => startTool('distance');
$('m-add').onclick = addPoint;
$('m-undo').onclick = () => { if (S.cur.length) { S.cur.pop(); rebuildMeasures(); } };
$('m-done').onclick = finishMeasure;
$('m-close').onclick = stopTool;
$('m-copy').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(measuresGeoJSON(), null, 1)); toast('نُسخت القياسات بصيغة GeoJSON'); } catch { toast('تعذّر النسخ في هذه الصفحة'); } };
$('m-dl').onclick = () => { if (!download('mirqab-measurements.geojson', new Blob([JSON.stringify(measuresGeoJSON(), null, 1)], { type: 'application/geo+json' }))) toast('تعذّر التنزيل. استخدم زر النسخ.'); };
$('m-clear').onclick = () => { S.measures = []; saveMeasures(); rebuildMeasures(); renderMeasureList(); };

$('t-shot').onclick = () => {
  if (S.mode === 'xr') return toast('استخدم لقطة الشاشة من الهاتف في وضع ARCore');
  const W = canvas.width, H = canvas.height, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (S.mode === 'sensor' && video.videoWidth) {
    const s = Math.max(W / video.videoWidth, H / video.videoHeight), w = video.videoWidth * s, h = video.videoHeight * s;
    g.drawImage(video, (W - w) / 2, (H - h) / 2, w, h);
  } else { g.fillStyle = '#0e1417'; g.fillRect(0, 0, W, H); }
  renderer.render(scene, camera);
  g.drawImage(canvas, 0, 0);
  g.font = `600 ${Math.round(H / 46)}px ${FONT}`;
  g.fillStyle = 'rgba(0,0,0,.55)';
  const txt = `${S.user.lat.toFixed(6)}, ${S.user.lon.toFixed(6)}  ·  ${Math.round(S.headingDeg)}°  ·  ${new Date().toLocaleString('en-GB')}`;
  g.fillRect(0, H - H / 26, W, H / 26);
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.direction = 'ltr';
  g.fillText(txt, H / 70, H - H / 52);
  c.toBlob(b => { if (!b || !download(`mirqab-${Date.now()}.png`, b)) toast('تعذّر حفظ الصورة في هذه الصفحة'); else toast('حُفظت الصورة'); }, 'image/png');
  openSheet(null);
};

// ---------- الاستعلام ----------
function featureMeasure(f) {
  const g = f.geometry, en = c => S.enu.fwd(c[0], c[1]);
  const len = cs => { let s = 0; for (let i = 1; i < cs.length; i++) { const a = en(cs[i - 1]), b = en(cs[i]); s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; };
  const ar = r => { let s = 0; const P = r.map(en); for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); };
  const poly = rings => rings.reduce((s, r, i) => s + (i ? -ar(r) : ar(r)), 0);
  if (g.type === 'LineString') return ['الطول المحسوب', fmtLen(len(g.coordinates))];
  if (g.type === 'MultiLineString') return ['الطول المحسوب', fmtLen(g.coordinates.reduce((s, c) => s + len(c), 0))];
  if (g.type === 'Polygon') return ['المساحة المحسوبة', fmtArea(poly(g.coordinates))];
  if (g.type === 'MultiPolygon') return ['المساحة المحسوبة', fmtArea(g.coordinates.reduce((s, p) => s + poly(p), 0))];
  return null;
}

function identify(clientX, clientY) {
  const meshes = [];
  for (const L of S.layers) if (L.visible && L.group) L.group.children.forEach(o => { if (o.isMesh && o.userData.tri) meshes.push(o); });
  const hits = [], ndc = new THREE.Vector2();
  // عدة أشعة حول موضع اللمس حتى يسهل التقاط الخطوط والنقاط الرفيعة
  for (const [ox, oy] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]) {
    ndc.set(((clientX + ox) / innerWidth) * 2 - 1, -((clientY + oy) / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const h = raycaster.intersectObjects(meshes, false);
    if (ox || oy) hits.push(...h.filter(x => x.object.renderOrder >= 100)); else hits.push(...h);
  }
  if (!hits.length) { $('ident').hidden = true; return; }
  // الأولوية للنقاط ثم الخطوط ثم المضلعات، ثم للطبقة الأعلى
  hits.sort((a, b) => b.object.renderOrder - a.object.renderOrder || a.distance - b.distance);
  const h = hits[0], L = h.object.userData.layer, f = L.features[h.object.userData.tri[h.faceIndex]];
  if (!f) return;
  openSheet(null);
  $('id-chip').style.background = L.color;
  $('id-layer').textContent = L.name;
  const rows = Object.entries(f.properties || {}).filter(([k, v]) => v !== null && v !== undefined && v !== '' && typeof v !== 'object').slice(0, 14);
  const fm = featureMeasure(f);
  if (fm) rows.push(fm);
  rows.push(['البعد عنك', fmtLen(h.distance)]);
  $('id-rows').innerHTML = rows.map(([k, v]) => `<tr><td>${esc(k === 'label' ? 'الرمز' : k)}</td><td><span class="num">${esc(v)}</span></td></tr>`).join('');
  $('ident').hidden = false;
}
$('id-close').onclick = () => ($('ident').hidden = true);

// ---------- الإدخال: اللمس والمفاتيح وعصا التحكم ----------
{
  const tap = $('tap');
  let down = null;
  tap.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, id: e.pointerId }; tap.setPointerCapture(e.pointerId); });
  tap.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== down.id) return;
    const dx = e.clientX - down.lx || 0, dy = e.clientY - down.ly || 0;
    if (down.lx !== undefined) {
      down.moved += Math.abs(dx) + Math.abs(dy);
      if (S.mode === 'sim' || (S.mode === 'sensor' && !ori.has)) {
        const k = (camera.fov * D2R) / innerHeight;
        sim.yaw += dx * k;
        sim.pitch = Math.max(-1.45, Math.min(1.2, sim.pitch + dy * k));
      }
    }
    down.lx = e.clientX; down.ly = e.clientY;
  });
  const up = e => {
    if (!down || e.pointerId !== down.id) return;
    const isTap = down.moved < 10 && performance.now() - down.t < 450;
    const { x, y } = down;
    down = null;
    if (isTap && !S.tool) identify(x, y);
  };
  tap.addEventListener('pointerup', up);
  tap.addEventListener('pointercancel', () => (down = null));
  addEventListener('keydown', e => { if (!/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) keys[e.key.toLowerCase()] = true; });
  addEventListener('keyup', e => (keys[e.key.toLowerCase()] = false));

  const j = $('joy'), knob = j.firstElementChild;
  let jid = null;
  const set = e => {
    const r = j.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    joy.x = x; joy.y = y;
    knob.style.transform = `translate(${x * R * 0.6}px,${y * R * 0.6}px)`;
  };
  j.addEventListener('pointerdown', e => { jid = e.pointerId; j.setPointerCapture(jid); set(e); });
  j.addEventListener('pointermove', e => { if (e.pointerId === jid) set(e); });
  const end = () => { jid = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  j.addEventListener('pointerup', end);
  j.addEventListener('pointercancel', end);
}

// ---------- أوضاع التشغيل ----------
const MODE_NAME = { sim: 'محاكاة', sensor: 'كاميرا وحساسات', xr: 'ARCore' };
function setMode(m) {
  S.mode = m;
  simEnv.visible = m === 'sim';
  video.hidden = m !== 'sensor';
  $('joy').hidden = m !== 'sim';
  $('st-mode').textContent = MODE_NAME[m];
  $('mv-tp-box').hidden = m !== 'sim';
  if (m !== 'sim') $('mv-tp').checked = false;
  resize();
  renderAdjust();
}

function teleport(lat, lon) {
  S.user.lat = lat; S.user.lon = lon;
  setOrigin(lat, lon);
}

function screenAngle() {
  return ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D2R;
}

function onOri(ev) {
  if (ev.alpha == null) return;
  const absEvt = ev.type === 'deviceorientationabsolute';
  if (absEvt) ori.absSeen = true; else if (ori.absSeen) return; // نفضّل القراءة المرتبطة بالشمال متى توفرت
  ori.has = true;
  ori.abs = absEvt || ev.absolute === true;
  ori.a = ev.alpha; ori.b = ev.beta; ori.g = ev.gamma;
  if (typeof ev.webkitCompassHeading === 'number' && !(ev.webkitCompassAccuracy < 0)) ori.compass = ev.webkitCompassHeading;
}

// اتجاه الجهاز كرباعي في إطار: X شرق، Y أعلى، Z جنوب
function deviceQuat(out) {
  eul.set(ori.b * D2R, ori.a * D2R, -ori.g * D2R, 'YXZ');
  out.setFromEuler(eul).multiply(qScreen).multiply(qTmp.setFromAxisAngle(tmpV2.set(0, 0, 1), -screenAngle()));
  if (!ori.abs && ori.compass != null) { // iOS: ألفا نسبية، نصححها ببطء نحو قراءة البوصلة
    fwdV.set(0, 0, -1).applyQuaternion(out);
    if (Math.abs(fwdV.y) < 0.85) {
      const want = wrapPi(-ori.compass * D2R - Math.atan2(-fwdV.x, -fwdV.z));
      ori.iosYaw = ori.iosYaw == null ? want : ori.iosYaw + wrapPi(want - ori.iosYaw) * 0.015;
    }
  }
  if (ori.iosYaw != null && !ori.abs) out.premultiply(qYaw.setFromAxisAngle(Y_AXIS, ori.iosYaw));
  // البوصلة تشير إلى الشمال المغناطيسي؛ نصحح بالانحراف المغناطيسي ليطابق التصميم الشمال الجغرافي
  if (ori.abs || ori.iosYaw != null) out.premultiply(qYaw.setFromAxisAngle(Y_AXIS, -S.decl * D2R));
  return out;
}

let sensorsOn = false, watchId = null;
function startSensors() {
  if (sensorsOn) return;
  sensorsOn = true;
  addEventListener('deviceorientationabsolute', onOri);
  addEventListener('deviceorientation', onOri);
  if (navigator.geolocation) {
    watchId = navigator.geolocation.watchPosition(p => {
      S.gps = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy || 99, t: Date.now(), fresh: true };
      if (S.mode === 'sim') return;
      // لا يُعرض التصميم إلا بعد تحديد موقعك بدقة كافية، فيظهر على إحداثياته الحقيقية لا حول مكان وقوفك
      if (!S.gpsOrigin && S.gps.acc <= FIX_ACC) {
        S.gpsOrigin = true;
        const onlyDemo = S.layers.every(l => l.demo);
        teleport(S.gps.lat, S.gps.lon);
        xr.anchor = null; xr.samples.length = 0; S.geo.ready = false;
        if (onlyDemo) { placeDemo(); toast('وُضع الطريق التجريبي أمامك. استورد تصميمك من قائمة البيانات.', 5000); }
        else if (S.mode === 'sensor') toast(`حُدّد موقعك (± ${Math.round(S.gps.acc)} م)، والتصميم الآن في مكانه الحقيقي على الأرض.`, 5000);
        renderLayers();
      }
      if (S.gpsOrigin) { const [e, n] = S.enu.fwd(S.gps.lon, S.gps.lat); S.gpsEN = { e, n, acc: S.gps.acc }; }
    }, err => { if (err.code === 1) toast('لم يُسمح بتحديد الموقع، فلن يظهر التصميم. اسمح بإذن الموقع ليظهر في مكانه الحقيقي على الأرض.', 7000); }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }
  keepAwake();
}

// ---------- إبقاء الشاشة مضاءة ----------
// انطفاء الشاشة أو الخروج من المتصفح يُنهي جلسة ARCore، فنطلب قفل التشغيل ونعيد طلبه كلما سقط
const WL = { lock: null, warned: false };
async function keepAwake() {
  if (S.mode === 'sim' || document.visibilityState !== 'visible' || (WL.lock && !WL.lock.released)) return;
  if (!('wakeLock' in navigator)) {
    if (!WL.warned) { WL.warned = true; toast('هذا المتصفح لا يمنع انطفاء الشاشة. اجعل مهلة إطفاء الشاشة أطول من إعدادات الهاتف.', 7000); }
    return;
  }
  try {
    WL.lock = await navigator.wakeLock.request('screen');
    WL.lock.addEventListener('release', () => { WL.lock = null; setTimeout(keepAwake, 1000); });
  } catch {
    if (!WL.warned && S.mode === 'xr') { WL.warned = true; toast('تعذّر منع انطفاء الشاشة. اجعل مهلة إطفاء الشاشة أطول من إعدادات الهاتف.', 7000); }
  }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });
setTimeout(() => {
  let again = false;
  try { again = sessionStorage.getItem('mirqab.resumeXR') === '1'; sessionStorage.removeItem('mirqab.resumeXR'); } catch { /* لا تخزين */ }
  if (again && navigator.xr) { $('start').hidden = true; showResume(true); }
}, 300);
setInterval(keepAwake, 15000);

// ---------- استئناف ARCore إذا توقفت الجلسة دون أن يطلب المستخدم ----------
function showResume(on) {
  let el = $('xr-resume');
  if (!on) { if (el) el.hidden = true; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'xr-resume'; el.className = 'card';
    el.style.cssText = 'bottom:calc(96px + env(safe-area-inset-bottom));z-index:60';
    el.style.pointerEvents = 'auto';
    el.innerHTML = '<b>توقفت جلسة ARCore</b><p class="hint" style="margin:0">يحدث هذا غالباً إذا انطفأت الشاشة أو انتقلت إلى تطبيق آخر أو وصلت مكالمة. قياساتك المحفوظة باقية. بعد المتابعة طابق النقاط نفسها مرة أخرى ليعود التصميم إلى دقته.</p><p class="hint" id="xr-resume-msg" style="margin:0;color:#ffb21e" hidden></p><div class="row"><button class="btn pri grow" id="xr-resume-go">متابعة ARCore</button><button class="btn" id="xr-resume-re" hidden>إعادة تحميل</button><button class="btn" id="xr-resume-no">لاحقاً</button></div>';
    $('ui').appendChild(el);
    $('xr-resume-go').onclick = resumeXR;
    $('xr-resume-re').onclick = () => { try { sessionStorage.setItem('mirqab.resumeXR', '1'); } catch { /* لا تخزين */ } location.reload(); };
    $('xr-resume-no').onclick = () => showResume(false);
  }
  $('ui').appendChild(el); // آخر عنصر ليبقى فوق غيره
  const go = $('xr-resume-go');
  go.disabled = false; go.textContent = 'متابعة ARCore';
  el.hidden = false;
}
// يُطلب ARCore مباشرة من لمسة الزر، ويُعاد المحاولة مرتين إذا كان الهاتف ما زال يغلق الجلسة السابقة
let resuming = false;
async function resumeXR() {
  if (resuming) return;
  resuming = true;
  const go = $('xr-resume-go'), msg = $('xr-resume-msg');
  go.disabled = true; go.textContent = 'جارٍ تشغيل ARCore…'; msg.hidden = true;
  let err = null;
  try {
    if (xr.session) { xr.userEnded = true; try { await xr.session.end(); } catch { /* انتهت */ } }
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise(r => setTimeout(r, 900));
      if (document.fullscreenElement && document.exitFullscreen) { try { await document.exitFullscreen(); } catch { /* لا شيء */ } }
      const r = await startXR({ req: requestXR(), quiet: true });
      if (r === true) { err = null; break; }
      err = r;
    }
  } finally { resuming = false; }
  if (!err) { showResume(false); $('start').hidden = true; openSheet(null); return; }
  resumeProblem('لم يبدأ ARCore' + (err && err.message ? ': ' + err.message : '.') + ' اضغط «إعادة تحميل» ثم «متابعة ARCore».');
}
function resumeProblem(text) {
  showResume(true);
  $('xr-resume-msg').textContent = text; $('xr-resume-msg').hidden = false;
  $('xr-resume-re').hidden = false;
}
// مراقب: إذا عدت إلى التطبيق وبقي ARCore أو الرسم متوقفاً، تُغلق الجلسة العالقة وتظهر بطاقة المتابعة
let visibleAt = performance.now();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') visibleAt = performance.now(); });
let glLostAt = 0;
canvas.addEventListener('webglcontextlost', () => { glLostAt = performance.now(); });
canvas.addEventListener('webglcontextrestored', () => { glLostAt = 0; });
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  const now = performance.now();
  if (glLostAt && now - glLostAt > 3000 && now - visibleAt > 3000) {
    glLostAt = 0;
    resumeProblem('توقف عرض الرسم بعد الخروج من التطبيق. اضغط «إعادة تحميل» ليعود.');
    return;
  }
  if (xr.session && S.mode === 'xr' && !xr.stuck && now - visibleAt > 4000 && now - (xr.lastFrame || 0) > 4000) {
    xr.stuck = true;
    const s0 = xr.session;
    try { s0.end().catch(() => {}); } catch { /* انتهت */ }
    setTimeout(() => { if (xr.session === s0) resumeProblem('توقفت جلسة ARCore ولم تُغلق. اضغط «إعادة تحميل» ثم «متابعة ARCore».'); }, 2000);
  }
}, 1000);

let stream = null;
function stopCamera() {
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
  video.srcObject = null;
}

async function startSensor() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') toast('لم يُسمح بحساسات الحركة. اسحب بإصبعك لتدوير المشهد.', 5000);
    }
  } catch { /* متصفح لا يطلب الإذن */ }
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nomedia');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    toast(isSecureContext ? 'تعذّر الوصول إلى الكاميرا. اسمح بإذن الكاميرا ثم أعد المحاولة.' : 'الكاميرا تعمل فقط عند فتح التطبيق من رابط HTTPS.', 6000);
    return false;
  }
  video.srcObject = stream;
  video.hidden = false;
  try { await video.play(); } catch { /* يبدأ عند أول لمسة */ }
  startSensors();
  S.gpsOrigin = false; S.gpsEN = null;
  S.adj = { e: 0, n: 0, up: 0, yaw: 0 };
  setMode('sensor');
  toast('بانتظار تحديد موقعك بـ GPS. يظهر التصميم في مكانه الحقيقي بعد ذلك.', 5000);
  video.addEventListener('loadedmetadata', resize, { once: true });
  setTimeout(() => { if (S.mode === 'sensor' && !ori.has) toast('لا توجد حساسات اتجاه في هذا الجهاز. اسحب لتدوير المشهد.', 5000); }, 3000);
  return true;
}

// أسوأ دقة GPS (م) يُقبل عندها عرض التصميم في مكانه الحقيقي
const FIX_ACC = 20;

// وضع ARCore عبر WebXR
const xr = { session: null, hit: null, pos: new THREE.Vector3(), q: new THREE.Quaternion(), yaw: 0, hitY: null, hitP: null, samples: [], phiC: 0, phiN: 0, anchor: null, t0: 0,
  sess: 0, // رقم الجلسة: نقاط القياس من جلسات مختلفة لا تُخلط
  anc: null, ancRel: null, ancDirty: false, ancWant: false, ancBusy: false, tracked: true, hold: false, lostCount: 0, lostAtAlign: 0, lockAcc: 0 }; // مرساة ARCore تُبقي التصميم المثبّت ملتصقاً بالأرض
const mA = new THREE.Matrix4(), mW = new THREE.Matrix4(), vS = new THREE.Vector3(), qW = new THREE.Quaternion(), tmpV3 = new THREE.Vector3();
function xrDropAnchor() {
  try { if (xr.anc) xr.anc.delete(); } catch { /* حُذفت */ }
  xr.anc = null; xr.ancRel = null; xr.ancDirty = false; xr.ancWant = false;
}
// بعد التثبيت أو أي تعديل يدوي أو محاذاة: يُعاد ربط التصميم بمرساة ARCore
function xrRebind() { if (xr.anc) xr.ancDirty = true; else xr.ancWant = true; }
// مرحلة الاستقرار: يُحدَّد موضع التصميم من GPS والبوصلة ثوانيَ معدودة ثم يُثبَّت، ويتولى ARCore تتبّع الحركة وحده.
// (كان التصميم يلاحق GPS باستمرار فيتحرك مع المستخدم وتنكمش القياسات.)
function xrSettle() { xr.samples.length = 0; xr.phiN = 0; xr.t0 = performance.now(); S.align.length = 0; S.alignFit = null; }
function xrFwd(out) { out.set(0, 0, -1).applyQuaternion(xr.q); out.y = 0; return out.normalize(); }

// كل الميزات اختيارية: بعض الأجهزة (مثل أجهزة التابلت) ترفض ميزة مطلوبة فيُرفض الطلب كله.
// بعد بدء الجلسة نفحص ما منحه الجهاز فعلاً ونكمل بما هو متاح.
const XR_FEATS = ['local-floor', 'hit-test', 'dom-overlay', 'anchors'];
async function requestXR() {
  let last = null;
  for (const o of [{ optionalFeatures: XR_FEATS }, { optionalFeatures: ['dom-overlay'] }]) {
    try { return await navigator.xr.requestSession('immersive-ar', { ...o, domOverlay: { root: $('ui') } }); }
    catch (e) { last = e; if (e && e.name === 'SecurityError') break; }
  }
  throw last;
}
// بطاقة إرشاد عامة لوضع ARCore (ميزات ناقصة أو جهاز غير مدعوم)
function xrNote(title, lines, cam) {
  let el = $('xr-note');
  if (!el) {
    el = document.createElement('div');
    el.id = 'xr-note'; el.className = 'card';
    el.style.cssText = 'bottom:calc(96px + env(safe-area-inset-bottom));z-index:61';
    el.style.pointerEvents = 'auto';
  }
  el.innerHTML = `<b>${esc(title)}</b>${lines.map(l => `<p class="hint" style="margin:0">${esc(l)}</p>`).join('')}<div class="row">${cam ? '<button class="btn pri grow" id="xr-note-cam">وضع الكاميرا</button>' : ''}<button class="btn${cam ? '' : ' pri grow'}" id="xr-note-ok">حسناً</button></div>`;
  $('ui').appendChild(el);
  el.hidden = false;
  $('xr-note-ok').onclick = () => { el.hidden = true; };
  if (cam) $('xr-note-cam').onclick = () => { el.hidden = true; goMode('sensor'); };
}
async function xrFailText(e) {
  if (e && e.xrNoUI) return e.message;
  let sup = null;
  try { sup = await navigator.xr.isSessionSupported('immersive-ar'); } catch { /* غير معروف */ }
  if (sup === false) return 'هذا الجهاز لا يدعم ARCore (الواقع المعزز في Chrome)، فلا يعمل عليه وضع ARCore.';
  return 'لم يقبل الجهاز تشغيل ARCore' + (e && e.message ? ` (${e.message})` : '') + '. تأكد أن «خدمات Google Play للواقع المعزز» مثبّتة ومحدّثة من متجر Play، ثم أعد المحاولة.';
}
// ما الذي ينقص الجهاز وأثره على الدقة
function xrFeatNote() {
  const f = xr.feat, L = [];
  if (!f) return;
  if (!f.floor) L.push(`لا يوفّر الجهاز مستوى الأرض من ARCore، فيُقدَّر الأرض ${S.eyeH.toFixed(2)} م تحت الهاتف عند البدء. أمسك الهاتف بارتفاع صدرك عند التشغيل، ويمكن تعديل الارتفاع من «الضبط».`);
  if (!f.hit) L.push('لا يتعرّف الجهاز على سطح الأرض، فيقع المؤشر على أرض مستوية مقدّرة. القياس على أرض مائلة أو غير مستوية أقل دقة، والأطوال الأفقية القريبة أدق من البعيدة.');
  if (!f.anchors) L.push('لا تتوفر مراسي ARCore، فقد ينجرف التصميم قليلاً بعد التثبيت مع المشي الطويل. أعد المطابقة على نقطة قريبة من مكان العمل.');
  if (L.length) xrNote('يعمل ARCore هنا بميزات أقل', L, false);
}
async function startXR(opt = {}) {
  if (!navigator.xr) { const m = 'هذا المتصفح لا يدعم وضع ARCore. استخدم Chrome على أندرويد.'; if (opt.quiet) return new Error(m); toast(m); return false; }
  try {
    stopCamera();
    const session = await (opt.req || requestXR());
    // ما منحه الجهاز فعلاً من الميزات (null = المتصفح لا يخبر)
    const ef = session.enabledFeatures && typeof session.enabledFeatures.includes === 'function' ? [...session.enabledFeatures] : null;
    const has = f => !ef || ef.includes(f);
    let floor = has('local-floor');
    if (floor) { try { await session.requestReferenceSpace('local-floor'); } catch { floor = false; } }
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType(floor ? 'local-floor' : 'local');
    await renderer.xr.setSession(session);
    xr.session = session;
    xr.hit = null;
    if (has('hit-test') && session.requestHitTestSource) {
      try { xr.hit = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') }); } catch { xr.hit = null; }
    }
    xr.feat = { floor, hit: !!xr.hit, anchors: has('anchors') && typeof XRFrame !== 'undefined' && 'createAnchor' in XRFrame.prototype, overlay: ef ? ef.includes('dom-overlay') : !!session.domOverlayState };
    if (!xr.feat.overlay) { // دون عرض الأزرار فوق الكاميرا لا يمكن المطابقة ولا القياس
      try { await session.end(); } catch { /* انتهت */ }
      xr.session = null; xr.hit = null; renderer.xr.enabled = false;
      throw Object.assign(new Error('هذا الجهاز يشغّل ARCore لكنه لا يسمح بعرض أزرار التطبيق فوق الكاميرا، فلا يمكن فيه المطابقة ولا القياس.'), { xrNoUI: true });
    }
    xr.hitY = null; xr.anchor = null; xr.sess++; xr.userEnded = false; xr.lastFrame = performance.now(); xr.stuck = false; guide.reset(); showResume(false);
    xrDropAnchor();
    xrSettle();
    S.geo = { phi: 0, tx: 0, ty: 0, tz: 0, ready: false };
    session.addEventListener('end', () => {
      xr.session = null; xr.hit = null;
      xrDropAnchor();
      renderer.xr.enabled = false;
      world.position.set(0, 0, 0); world.rotation.y = 0;
      setMode('sim');
      if (xr.userEnded) toast('انتهت جلسة ARCore');
      else showResume(true);
    });
    startSensors();
    S.gpsOrigin = false; S.gpsEN = null;
    setFollow(true);
    setMode('xr');
    keepAwake();
    xrFeatNote();
    toast('قف ثابتاً ووجّه الهاتف نحو الأرض بضع ثوانٍ حتى يُثبَّت التصميم', 6000);
    return true;
  } catch (e) {
    if (opt.quiet) return e || new Error('غير مدعوم');
    xrNote('تعذّر تشغيل وضع ARCore', [await xrFailText(e), 'يمكنك استخدام «وضع الكاميرا»: يعرض التصميم في مكانه من GPS والبوصلة، لكن دقته أقل من ARCore (بحدود دقة GPS).'], true);
    return false;
  }
}

async function goMode(m) {
  if (m === S.mode) return;
  if (xr.session && m !== 'xr') { xr.userEnded = true; try { await xr.session.end(); } catch { /* انتهت */ } }
  if (m === 'sim') { stopCamera(); setMode('sim'); }
  else if (m === 'sensor') await startSensor();
  else if (m === 'xr') await startXR();
  $('start').hidden = true;
  openSheet(null);
}
$('st-cam').onclick = $('md-cam').onclick = () => goMode('sensor');
$('st-xr').onclick = $('md-xr').onclick = () => goMode('xr');
$('st-sim').onclick = () => { $('start').hidden = true; };
$('md-sim').onclick = () => goMode('sim');

// ---------- استيراد البيانات ----------
function addImported(list, notes = []) {
  for (const L of S.layers.filter(l => l.demo)) removeLayer(L);
  let first = null;
  for (const l of list) { const L = addLayer(l); first = first || L; }
  saveLayers();
  renderLayers();
  const c = first && layerCenter(first), d = first ? layerNearest(first) : 0;
  const count = list.reduce((s, l) => s + l.features.length, 0);
  let msg = `أُضيفت ${list.length} طبقة (${count} عنصر).`;
  if (c && d > 400) {
    if (S.mode === 'sim') { teleport(c.lat, c.lon); msg += ' نُقلت المحاكاة إلى موقع البيانات.'; }
    else msg += ` البيانات تبعد ${fmtLen(d)} عن موقعك.`;
  }
  toast([msg, ...notes].join(' '), 6000);
  if (S.zMode === 'elev') { computeZRef(); S.layers.forEach(buildLayer); }
}

$('imp-btn').onclick = () => $('imp-file').click();
$('st-file').onclick = () => { $('start').hidden = true; $('imp-file').click(); };
$('imp-file').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  toast('جارٍ قراءة الملفات…', 20000);
  try {
    const r = await parseFiles(files, { crs: $('crs').value, customDef: $('crs-custom').value.trim(), userLon: S.user.lon });
    addImported(r.layers, r.notes);
    openSheet('sh-layers');
  } catch (err) { toast('تعذّر الاستيراد: ' + (err && err.message ? err.message : err), 7000); }
};
$('crs').innerHTML = CRS_PRESETS.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
$('crs').onchange = () => { $('crs-custom-box').hidden = $('crs').value !== 'custom'; savePrefs(); };
$('crs-custom').onchange = savePrefs;

$('ags-go').onclick = async () => {
  const url = $('ags-url').value.trim();
  if (!url) return toast('الصق رابط الطبقة أولاً');
  toast('جارٍ تحميل المعالم…', 20000);
  try {
    const list = await fetchArcGIS(url, { token: $('ags-token').value.trim(), lon: S.user.lon, lat: S.user.lat, radius: +$('ags-r').value });
    const got = list.filter(l => l.features.length);
    if (!got.length) return toast('لا توجد معالم ضمن نصف القطر المحدد حول موقعك. كبّر نصف القطر أو تحقق من الرابط.', 6000);
    addImported(got);
    savePrefs();
    openSheet('sh-layers');
  } catch (err) { toast('تعذّر التحميل: ' + (err && err.message ? err.message : err), 7000); }
};
$('demo-go').onclick = () => { placeDemo(); openSheet(null); toast('وُضع الطريق التجريبي أمامك'); };

// ---------- الخريطة ----------
const MV = { z: 18.2, lat: 0, lon: 0, follow: true, cache: new Map(), dirty: true };
const mvProj = (lon, lat, z) => { const s = 256 * 2 ** z, sy = Math.sin(lat * D2R); return [(lon + 180) / 360 * s, (0.5 - Math.log((1 + sy) / (1 - sy)) / (4 * Math.PI)) * s]; };
const mvInv = (x, y, z) => { const s = 256 * 2 ** z; return [x / s * 360 - 180, R2D * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * y / s))]; };
function tile(z, x, y) {
  const k = `${z}/${y}/${x}`;
  let im = MV.cache.get(k);
  if (!im) {
    if (MV.cache.size > 260) MV.cache.delete(MV.cache.keys().next().value);
    im = new Image();
    im.onload = () => (MV.dirty = true);
    im.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${k}`;
    MV.cache.set(k, im);
  }
  return im;
}

function drawMap() {
  const c = $('mapc'), W = c.clientWidth, H = c.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#1b2226';
  g.fillRect(0, 0, W, H);
  if (MV.follow) { MV.lat = S.user.lat; MV.lon = S.user.lon; }
  const [cx, cy] = mvProj(MV.lon, MV.lat, MV.z);
  const P = c2 => { const [x, y] = mvProj(c2[0], c2[1], MV.z); return [x - cx + W / 2, y - cy + H / 2]; };
  if ($('mv-tiles').checked) {
    const tz = Math.max(1, Math.min(19, Math.round(MV.z))), sc = 2 ** (MV.z - tz), [tx, ty] = mvProj(MV.lon, MV.lat, tz), max = 2 ** tz;
    for (let x = Math.floor((tx - W / 2 / sc) / 256); x <= Math.floor((tx + W / 2 / sc) / 256); x++)
      for (let y = Math.floor((ty - H / 2 / sc) / 256); y <= Math.floor((ty + H / 2 / sc) / 256); y++) {
        if (y < 0 || y >= max) continue;
        const im = tile(tz, ((x % max) + max) % max, y);
        if (im.complete && im.naturalWidth) g.drawImage(im, (x * 256 - tx) * sc + W / 2, (y * 256 - ty) * sc + H / 2, 256 * sc + 0.5, 256 * sc + 0.5);
      }
  } else {
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
    for (let x = (W / 2) % 48; x < W; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = (H / 2) % 48; y < H; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  }
  const path = (cs, close) => { cs.forEach((q, i) => { const [x, y] = P(q); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); if (close) g.closePath(); };
  g.lineJoin = 'round';
  for (const L of S.layers) {
    if (!L.visible) continue;
    g.strokeStyle = g.fillStyle = L.color;
    for (const f of L.features) {
      const t = f.geometry.type, co = f.geometry.coordinates;
      const line = cs => { g.globalAlpha = 1; g.lineWidth = 2; g.beginPath(); path(cs); g.stroke(); };
      const poly = rings => { g.beginPath(); rings.forEach(r => path(r, true)); g.globalAlpha = L.opacity * 0.75; g.fill('evenodd'); g.globalAlpha = 1; g.lineWidth = 1; g.stroke(); };
      const pt = q => { const [x, y] = P(q); g.globalAlpha = 1; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#10161a'; g.stroke(); g.strokeStyle = L.color; };
      if (t === 'Point') pt(co); else if (t === 'MultiPoint') co.forEach(pt);
      else if (t === 'LineString') line(co); else if (t === 'MultiLineString') co.forEach(line);
      else if (t === 'Polygon') poly(co); else if (t === 'MultiPolygon') co.forEach(poly);
      else if (t === 'TIN') {
        g.globalAlpha = 0.6; g.lineWidth = 0.6; g.beginPath();
        const V = f.geometry.vertices, F = f.geometry.faces, stp = Math.max(1, Math.ceil(F.length / 6000));
        for (let i = 0; i < F.length; i += stp) path([V[F[i][0]], V[F[i][1]], V[F[i][2]]], true);
        g.stroke(); g.globalAlpha = 1;
      }
    }
  }
  g.strokeStyle = '#ffffff'; g.fillStyle = MEASURE_COLOR; g.lineWidth = 2;
  for (const m of S.measures) { g.beginPath(); path(m.pts, m.type === 'area'); if (m.type === 'area') { g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1; } g.stroke(); }
  // موقع المستخدم
  const [ux, uy] = P([S.user.lon, S.user.lat]);
  const mpp = 156543.03392 * Math.cos(S.user.lat * D2R) / 2 ** MV.z;
  if (S.mode !== 'sim' && S.gps) { g.beginPath(); g.arc(ux, uy, Math.max(6, S.gps.acc / mpp), 0, 7); g.fillStyle = 'rgba(61,214,140,.16)'; g.fill(); g.strokeStyle = 'rgba(61,214,140,.7)'; g.lineWidth = 1; g.stroke(); }
  const h = S.headingDeg * D2R;
  g.beginPath(); g.moveTo(ux, uy); g.arc(ux, uy, 54, h - Math.PI / 2 - 0.5, h - Math.PI / 2 + 0.5); g.closePath();
  g.fillStyle = 'rgba(255,178,36,.35)'; g.fill();
  g.beginPath(); g.arc(ux, uy, 8, 0, 7); g.fillStyle = '#ffb224'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
  // مقياس الرسم وسهم الشمال
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000].find(v => v / mpp >= 70) || 100000, bw = nice / mpp;
  g.fillStyle = 'rgba(14,20,23,.8)'; g.fillRect(12, H - 46, bw + 16, 26);
  g.fillStyle = '#fff'; g.fillRect(20, H - 28, bw, 3);
  g.font = `600 12px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.direction = 'ltr';
  g.fillText(nice >= 1000 ? nice / 1000 + ' km' : nice + ' m', 20, H - 32);
  MV.dirty = false;
}

{
  const c = $('mapc'), ptrs = new Map();
  let moved = 0, pinch = 0;
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; });
  c.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    moved += Math.abs(dx) + Math.abs(dy);
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 1) {
      if (moved > 6) {
        const [cx, cy] = mvProj(MV.lon, MV.lat, MV.z);
        [MV.lon, MV.lat] = mvInv(cx - dx, cy - dy, MV.z);
        MV.follow = false;
      }
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) MV.z = Math.max(3, Math.min(21, MV.z + Math.log2(d / pinch)));
      pinch = d;
    }
    MV.dirty = true;
  });
  const up = e => {
    const had = ptrs.delete(e.pointerId);
    pinch = 0;
    if (had && moved < 8 && ptrs.size === 0 && $('mv-tp').checked && S.mode === 'sim') {
      const r = c.getBoundingClientRect(), [cx, cy] = mvProj(MV.lon, MV.lat, MV.z);
      const [lon, lat] = mvInv(cx + e.clientX - r.left - r.width / 2, cy + e.clientY - r.top - r.height / 2, MV.z);
      teleport(lat, lon);
      MV.dirty = true;
    }
  };
  c.addEventListener('pointerup', up);
  c.addEventListener('pointercancel', e => ptrs.delete(e.pointerId));
  c.addEventListener('wheel', e => { e.preventDefault(); MV.z = Math.max(3, Math.min(21, MV.z - e.deltaY * 0.002)); MV.dirty = true; }, { passive: false });
  $('btn-map').onclick = () => { openSheet(null); $('mapview').hidden = false; MV.follow = true; MV.dirty = true; };
  $('mv-close').onclick = () => ($('mapview').hidden = true);
  $('mv-in').onclick = () => { MV.z = Math.min(21, MV.z + 0.7); MV.dirty = true; };
  $('mv-out').onclick = () => { MV.z = Math.max(3, MV.z - 0.7); MV.dirty = true; };
  $('mv-me').onclick = () => { MV.follow = true; MV.dirty = true; };
  $('mv-tiles').onchange = () => { $('mv-attr').hidden = !$('mv-tiles').checked; MV.dirty = true; };
}

// ---------- حلقة التحديث ----------
function resize() {
  const W = innerWidth, H = innerHeight;
  if (!renderer.xr.isPresenting) renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.fov = S.mode === 'sensor' && video.videoWidth ? coverFov(video.videoWidth, video.videoHeight, W, H, S.fovLong) : 60;
  camera.updateProjectionMatrix();
  MV.dirty = true;
}
addEventListener('resize', resize);
if (screen.orientation) screen.orientation.addEventListener('change', resize);

function updateSim(dt) {
  const sp = keys.shift ? 9 : 3;
  const f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - joy.y;
  const r = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy.x;
  sim.yaw += ((keys.arrowleft || keys.q ? 1 : 0) - (keys.arrowright || keys.e ? 1 : 0)) * 1.4 * dt;
  if (f || r) {
    const s = Math.sin(sim.yaw), c = Math.cos(sim.yaw);
    S.user.e += (-s * f + c * r) * sp * dt;
    S.user.n -= (-c * f - s * r) * sp * dt;
    [S.user.lon, S.user.lat] = S.enu.inv(S.user.e, S.user.n);
  }
  camera.position.set(S.user.e, S.eyeH, -S.user.n);
  camera.rotation.set(sim.pitch, sim.yaw + S.adj.yaw, 0);
  world.position.set(S.adj.e, S.adj.up, -S.adj.n);
  world.rotation.y = 0;
  simEnv.position.set(Math.round(S.user.e / 10) * 10, 0, Math.round(-S.user.n / 10) * 10);
}

function updateSensor(dt) {
  world.visible = S.gpsOrigin; // قبل تحديد الموقع لا نرسم التصميم حتى لا يظهر حولك في غير مكانه
  const g = S.gpsEN;
  if (g && S.follow && g.acc <= 30 && !S.tool) { // لا نحرّك الكاميرا أثناء القياس
    const d = Math.hypot(g.e - S.user.e, g.n - S.user.n);
    const k = d > 40 ? 1 : 1 - Math.exp(-dt / (g.acc < 6 ? 0.6 : g.acc < 15 ? 1.5 : 4));
    S.user.e += (g.e - S.user.e) * k;
    S.user.n += (g.n - S.user.n) * k;
    [S.user.lon, S.user.lat] = S.enu.inv(S.user.e, S.user.n);
    if (Math.hypot(S.user.e, S.user.n) > 3000) setOrigin(S.user.lat, S.user.lon);
  }
  camera.position.set(S.user.e, S.eyeH, -S.user.n);
  if (ori.has) {
    deviceQuat(qDev);
    qTmp.copy(qYaw.setFromAxisAngle(Y_AXIS, S.adj.yaw)).multiply(qDev);
    // تنعيم خفيف يزيل اهتزاز البوصلة دون تأخير ملحوظ
    if (ori.smooth) camera.quaternion.slerp(qTmp, 1 - Math.exp(-dt / 0.05)); else { camera.quaternion.copy(qTmp); ori.smooth = true; }
  } else camera.rotation.set(sim.pitch, sim.yaw + S.adj.yaw, 0);
  world.position.set(S.adj.e, S.adj.up, -S.adj.n);
  world.rotation.y = 0;
}

function updateXR(frame) {
  if (!frame) { world.visible = false; return; }
  xr.lastFrame = performance.now();
  const ref = renderer.xr.getReferenceSpace(), pose = frame.getViewerPose(ref);
  xr.tracked = !!pose && !pose.emulatedPosition;
  if (!xr.tracked) xr.lostCount++;
  if (!pose) return;
  const p = pose.transform.position, o = pose.transform.orientation;
  xr.pos.set(p.x, p.y, p.z);
  xr.q.set(o.x, o.y, o.z, o.w);
  fwdV.set(0, 0, -1).applyQuaternion(xr.q);
  const level = Math.abs(fwdV.y) < 0.8;
  xr.yaw = Math.atan2(-fwdV.x, -fwdV.z);
  xr.hitP = null;
  if (xr.hit) {
    const hits = frame.getHitTestResults(xr.hit);
    if (hits.length) {
      const hp = hits[0].getPose(ref);
      if (hp) {
        xr.hitP = hp.transform.position;
        const below = xr.pos.y - xr.hitP.y;
        if (below > 0.4 && below < 3) xr.hitY = xr.hitY == null ? xr.hitP.y : xr.hitY + (xr.hitP.y - xr.hitY) * 0.05;
      }
    }
  }
  // دون Hit test: الأرض مستوية مقدّرة (مستوى local-floor، أو ارتفاع العين تحت الهاتف عند البدء)
  if (!xr.hit && xr.hitY == null && xr.tracked) xr.hitY = xr.feat && xr.feat.floor ? 0 : xr.pos.y - S.eyeH;
  // قبل تحديد موقعك بـ GPS لا يُرسم التصميم ولا يُثبَّت: كان يُفترض أنك واقف في وسط التصميم فيظهر حولك أينما كنت
  if (S.follow && (!S.gpsOrigin || !S.gpsEN)) {
    world.visible = false;
    xr.anchor = null; xr.samples.length = 0; S.geo.ready = false; xr.t0 = performance.now();
    return;
  }
  // وأنت بعيد عن التصميم قبل تثبيته يظهر المرشد بالمسافة والاتجاه بدل رسمه
  world.visible = !S.follow || !xr.hold;
  if (!xr.anchor && S.gpsEN) { xr.anchor = { a: [S.gpsEN.e, -S.gpsEN.n], b: [xr.pos.x, xr.pos.z] }; S.geo.ty = 0; }
  if (S.follow && !S.tool) { // أثناء القياس لا يتحرك التصميم
    if (ori.has && level) { // اتجاه الشمال من البوصلة
      deviceQuat(qDev);
      tmpV.set(0, 0, -1).applyQuaternion(qDev);
      const want = wrapPi(xr.yaw - Math.atan2(-tmpV.x, -tmpV.z));
      xr.phiC = xr.phiN ? xr.phiC + wrapPi(want - xr.phiC) * 0.03 : want;
      xr.phiN++;
    }
    if (S.gps && S.gps.fresh && S.gpsOrigin && S.gps.acc <= FIX_ACC) {
      S.gps.fresh = false;
      const [e, n] = S.enu.fwd(S.gps.lon, S.gps.lat);
      xr.samples.push({ a: [e, -n], b: [xr.pos.x, xr.pos.z], w: 1 / (S.gps.acc * S.gps.acc) });
      if (xr.samples.length > 400) xr.samples.shift();
    }
    let phi = xr.phiC, tx, tz;
    const sm = xr.samples;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const s of sm) { x0 = Math.min(x0, s.b[0]); x1 = Math.max(x1, s.b[0]); z0 = Math.min(z0, s.b[1]); z1 = Math.max(z1, s.b[1]); }
    const fit = sm.length >= 6 && Math.hypot(x1 - x0, z1 - z0) >= 12 ? fitRigid2D(sm) : null; // مسار مشي كافٍ: نحسب الاتجاه من GPS نفسه
    if (fit) { phi = fit.phi; tx = fit.tx; tz = fit.tz; }
    else {
      const use = sm.length ? sm : [{ ...xr.anchor, w: 1 }];
      let W = 0; tx = 0; tz = 0;
      for (const s of use) { const [rx, rz] = rotY(phi, s.a[0], s.a[1]); tx += s.w * (s.b[0] - rx); tz += s.w * (s.b[1] - rz); W += s.w; }
      tx /= W; tz /= W;
    }
    const k = S.geo.ready ? 0.08 : 1;
    S.geo.phi += wrapPi(phi - S.geo.phi) * k;
    S.geo.tx += (tx - S.geo.tx) * k;
    S.geo.tz += (tz - S.geo.tz) * k;
    if (xr.hitY != null) S.geo.ty += (xr.hitY - S.geo.ty) * 0.05;
    S.geo.ready = true;
    // التثبيت بعد الاستقرار: 4 قراءات GPS جيدة خلال 5 ثوانٍ مع رصد الأرض، أو قراءتان على الأقل بعد 12 ثانية (لا تثبيت دون GPS)
    if (xr.hold) xr.t0 = performance.now(); // المرشد يؤجّل التثبيت ما دام المستخدم بعيداً عن التصميم
    const el = (performance.now() - xr.t0) / 1000;
    if ((xr.samples.length >= 4 && el >= 5 && xr.hitY != null) || (el >= 12 && xr.samples.length >= 2)) {
      if (xr.hitY != null) S.geo.ty = xr.hitY;
      { let W = 0; for (const q of xr.samples) W += q.w; xr.lockAcc = W ? Math.sqrt(xr.samples.length / W) : 0; }
      setFollow(false);
      renderAdjust();
      toast('ثُبّت التصميم على الأرض. لمطابقته بدقة: الضبط ← محاذاة على نقطة معلومة', 6000);
    }
  }
  // التصميم المثبّت يُربط بمرساة ARCore فيتبع تصحيحات خريطة ARCore بدل أن ينجرف عن الأرض
  if (!S.follow) {
    if (xr.ancWant && !xr.ancBusy && frame.createAnchor) {
      xr.ancBusy = true; xr.ancWant = false;
      const gy = xr.hitY != null ? xr.hitY : S.geo.ty;
      try {
        frame.createAnchor(new XRRigidTransform({ x: xr.pos.x, y: gy, z: xr.pos.z }), ref).then(a => {
          xr.ancBusy = false;
          if (S.follow || !xr.session) { a.delete(); return; }
          if (xr.anc) try { xr.anc.delete(); } catch { /* */ }
          xr.anc = a; xr.ancDirty = true;
        }, () => { xr.ancBusy = false; });
      } catch { xr.ancBusy = false; }
    }
    if (xr.anc && frame.trackedAnchors && frame.trackedAnchors.has(xr.anc)) {
      const ap = frame.getPose(xr.anc.anchorSpace, ref);
      if (ap) {
        mA.fromArray(ap.transform.matrix);
        if (xr.ancDirty || !xr.ancRel) {
          mW.compose(tmpV3.set(S.geo.tx, S.geo.ty, S.geo.tz), qW.setFromAxisAngle(Y_AXIS, S.geo.phi), vS.set(1, 1, 1));
          xr.ancRel = mA.clone().invert().multiply(mW);
          xr.ancDirty = false;
        } else {
          mW.multiplyMatrices(mA, xr.ancRel).decompose(tmpV3, qW, vS);
          tmpV2.set(1, 0, 0).applyQuaternion(qW);
          S.geo.phi = Math.atan2(-tmpV2.z, tmpV2.x);
          S.geo.tx = tmpV3.x; S.geo.ty = tmpV3.y; S.geo.tz = tmpV3.z;
        }
      }
    }
  }
  world.position.set(S.geo.tx, S.geo.ty, S.geo.tz);
  world.rotation.y = S.geo.phi;
  const [ue, uz] = rotY(-S.geo.phi, xr.pos.x - S.geo.tx, xr.pos.z - S.geo.tz);
  S.user.e = ue; S.user.n = -uz;
  [S.user.lon, S.user.lat] = S.enu.inv(ue, -uz);
}

function updateReticle() {
  let hit = null;
  if (S.tool) {
    if (S.mode === 'xr') {
      if (xr.hitP) hit = tmpV.set(xr.hitP.x, xr.hitP.y, xr.hitP.z);
      else if (!xr.hit && xr.hitY != null) { // دون Hit test: تقاطع اتجاه النظر مع الأرض المقدّرة
        fwdV.set(0, 0, -1).applyQuaternion(xr.q);
        if (fwdV.y < -0.03) { const t = (xr.pos.y - xr.hitY) / -fwdV.y; if (t > 0 && t < 90) hit = tmpV.copy(xr.pos).addScaledVector(fwdV, t); }
      }
    }
    else {
      camera.getWorldDirection(fwdV);
      if (fwdV.y < -0.03) {
        const t = camera.position.y / -fwdV.y;
        if (t < 90) hit = tmpV.copy(camera.position).addScaledVector(fwdV, t);
      }
    }
  }
  if (!hit) { reticle.visible = false; S.reticle = null; return; }
  reticle.visible = true;
  reticle.position.copy(hit);
  reticle.position.y += 0.02;
  const d = hit.distanceTo(S.mode === 'xr' ? xr.pos : camera.position);
  reticle.scale.setScalar(Math.max(1, d / 2.5));
  const l = world.worldToLocal(tmpV2.copy(hit));
  const [lon, lat] = S.enu.inv(l.x, -l.z);
  S.reticle = { local: [l.x, l.y, l.z], lon, lat, scene: [hit.x, hit.y, hit.z] };
}

let hudT = 0;
function updateHUD(now) {
  // الاتجاه في إطار التصميم
  if (S.mode === 'xr') S.headingDeg = (((-(xr.yaw - S.geo.phi)) * R2D) % 360 + 360) % 360;
  else { camera.getWorldDirection(fwdV); S.headingDeg = (Math.atan2(fwdV.x, -fwdV.z) * R2D + 360) % 360; }
  if (now - hudT < 200) return;
  hudT = now;
  const dirs = ['ش', 'ش ق', 'ق', 'ج ق', 'ج', 'ج غ', 'غ', 'ش غ'];
  $('st-head').textContent = `${dirs[Math.round(S.headingDeg / 45) % 8]} ${Math.round(S.headingDeg) % 360}°`;
  const dot = $('st-dot');
  if (S.mode === 'sim') { dot.className = 'dot'; $('st-acc').textContent = `${S.user.lat.toFixed(5)}, ${S.user.lon.toFixed(5)}`; }
  else if (!S.gps) { dot.className = 'dot bad'; $('st-acc').textContent = 'بانتظار GPS'; }
  else {
    const a = S.gps.acc, stale = Date.now() - S.gps.t > 45000;
    dot.className = 'dot ' + (stale || a > 20 ? 'bad' : a > 8 ? 'warn' : 'ok');
    $('st-acc').textContent = stale ? 'انقطع GPS' : `± ${a < 10 ? a.toFixed(1) : Math.round(a)} م`;
  }
  // إخفاء التسميات البعيدة
  const cp = S.mode === 'xr' ? xr.pos : camera.position;
  for (const L of S.layers) if (L.group && L.visible) for (const s of L.group.userData.labels || []) s.visible = s.getWorldPosition(tmpV2).distanceTo(cp) < 45;
  if (!$('mapview').hidden) MV.dirty = true;
}

// ---------- مرشد التثبيت (ARCore) ----------
const gFwd = new THREE.Vector3(), gW = new THREE.Vector3();
const guide = createGuide({
  root: $('ui'),
  active: () => S.mode === 'xr' && !!xr.session,
  busy: () => !!S.tool || !$('start').hidden || !$('ident').hidden || !$('mapview').hidden || [...document.querySelectorAll('.sheet')].some(x => !x.hidden),
  targets: designPoints,
  gps: () => (S.gps && Date.now() - S.gps.t < 45000 ? S.gps : null),
  headingDeg: () => S.headingDeg,
  pose: () => ({ pos: xr.pos, fwd: gFwd.set(0, 0, -1).applyQuaternion(xr.q), tracked: xr.tracked !== false }),
  ground: () => xr.hitY != null,
  locked: () => !S.follow,
  // شروط التثبيت التلقائي في updateXR: 4 قراءات GPS (± 20 م أو أفضل) و5 ثوانٍ مع رصد الأرض، أو قراءتان بعد 12 ثانية
  lockProgress: () => { const el = (performance.now() - xr.t0) / 1000; return { accMax: FIX_ACC, frac: Math.max(Math.min(xr.samples.length / 4, el / 5, xr.hitY != null ? 1 : 0), Math.min(el / 12, xr.samples.length / 2)) }; },
  fix: () => S.gpsOrigin && !!S.gpsEN,
  fixAcc: FIX_ACC,
  hold: v => { xr.hold = !!v; },
  toLocal,
  toWorld: l => world.localToWorld(gW.set(l[0], l[1], l[2])),
  aligned: () => {
    const A = S.align;
    let info = '';
    if (A.length >= 2) {
      const a0 = A[A.length - 2], a1 = A[A.length - 1];
      const dd = Math.hypot(a1.a[0] - a0.a[0], a1.a[1] - a0.a[1]), dr = Math.hypot(a1.b[0] - a0.b[0], a1.b[1] - a0.b[1]);
      info = `المسافة بين نقطتي المطابقة: ${dd.toFixed(2)} م في التصميم و${dr.toFixed(2)} م في الواقع.`;
    }
    const F = S.alignFit, u = userLocal();
    const r = { n: A.length, used: A.map(a => [a.a[0], 0, a.a[1]]), names: A.map(a => a.name), info, can3: designPoints().length > A.length, lost: xr.lostCount > xr.lostAtAlign && A.length > 0 };
    if (F && F.n >= 3) Object.assign(r, { rms: F.rms, max: F.max, maxName: F.maxName, span: F.span, ctl: F.ctl, errHere: u ? posErr([u.x, 0, u.z]) : null, distHere: u ? Math.hypot(u.x - F.c[0], u.z - F.c[1]) : null, note: calName(F) });
    else if (!A.length && !S.follow) r.note = `ثُبّت التصميم بدقة GPS تقريباً${xr.lockAcc ? ' (± ' + xr.lockAcc.toFixed(0) + ' م)' : ''}.` + (designPoints().some(p => p.prev) ? ' السهم يوجّهك إلى النقاط التي طابقتها سابقاً.' : '');
    return r;
  },
  alignHow: 'عند الوصول ضع المؤشر على النقطة في الأرض تماماً ثم اضغط +.',
  doAlign: t => { if (!t) { openSheet('sh-adjust'); return; } S.alPick = t; startTool('align'); },
});

let last = performance.now(), lastErrToast = 0;
function frameError(err) {
  console.error(err);
  if (performance.now() - lastErrToast > 15000) { lastErrToast = performance.now(); toast('تعذّر رسم إطار: ' + (err && err.message ? err.message : err), 5000); }
}
renderer.setAnimationLoop((t, frame) => {
  try {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (S.mode === 'sim') { world.visible = true; updateSim(dt); }
    else if (S.mode === 'sensor') updateSensor(dt);
    else updateXR(frame);
    world.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    updateReticle();
    updateMeasureLive();
    updateHUD(now);
    renderer.render(scene, camera);
    if (!$('mapview').hidden && MV.dirty) drawMap();
  } catch (err) { frameError(err); }
});

// ---------- التشغيل ----------
async function init() {
  try {
    const p = JSON.parse(localStorage.getItem('mirqab.prefs') || '{}');
    if (p.models === false) { S.models = false; $('mdl-on').checked = false; }
    if (p.under === false) { S.under = false; $('mdl-under').checked = false; }
    if (p.eyeH) { S.eyeH = p.eyeH; $('eye').value = p.eyeH; }
    if (typeof p.decl === 'number') { S.decl = p.decl; $('decl').value = p.decl; }
    if (p.fovLong) { S.fovLong = p.fovLong; $('fov').value = p.fovLong; }
    if (p.crs) $('crs').value = p.crs;
    if (p.custom) $('crs-custom').value = p.custom;
    if (p.url) $('ags-url').value = p.url;
    $('crs-custom-box').hidden = $('crs').value !== 'custom';
    for (const m of JSON.parse(localStorage.getItem('mirqab.measures') || '[]')) S.measures.push({ ...m, local: [] });
  } catch { /* لا تخزين */ }
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]); } catch { /* لا خطوط */ }
  const saved = await DB.get('layers');
  if (saved && saved.length) {
    for (const l of saved) addLayer(l);
    const c = layerCenter(S.layers[0]);
    if (c) teleport(c.lat, c.lon);
  } else placeDemo();
  setOrigin(S.user.lat, S.user.lon);
  setMode('sim');
  renderLayers();

  const fp = document.featurePolicy || document.permissionsPolicy;
  const camOK = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && isSecureContext && (!fp || !fp.allowsFeature || fp.allowsFeature('camera'));
  if (!camOK) {
    $('st-note').hidden = false;
    $('st-note').textContent = 'هذه الصفحة لا تتيح الكاميرا وتحديد الموقع، لذا تعمل هنا بوضع المحاكاة. للواقع المعزز افتح التطبيق على الجوال من رابط HTTPS.';
    $('st-cam').hidden = true;
    $('st-sim').classList.add('pri');
    $('md-cam').disabled = true;
  }
  if (navigator.xr && navigator.xr.isSessionSupported && (!fp || !fp.allowsFeature || fp.allowsFeature('xr-spatial-tracking'))) {
    try { if (await navigator.xr.isSessionSupported('immersive-ar')) { $('st-xr').hidden = false; $('md-xr').hidden = false; $('st-xr').classList.add('pri'); $('st-cam').classList.remove('pri'); } } catch { /* غير مدعوم */ }
  }
  try { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* غير متاح داخل إطار معزول */ }
}
init();

// منفذ للاختبارات الآلية
window.__mirqab = { S, sim, ori, xr, camera, world, addPoint, finishMeasure, startTool, stopTool, identify, teleport, placeDemo, setMode, goMode, MV, updateXR, rotate, shift, setFollow };
