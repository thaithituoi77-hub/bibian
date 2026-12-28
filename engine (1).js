// 마을 엔진: town.js 의 배치대로 3D 마을을 짓고 돌아다니게 한다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import TOWN from './town.js';
import { parseTown } from './parser.js';
import { statue } from './bibibig.js';
import { vivian } from './vivian.js';

const $ = id => document.getElementById(id);
const TS = 5; // 땅 한 칸 = 5m
const UP = new THREE.Vector3(0, 1, 0);

// ── 물건 목록: 새 모델을 추가하려면 glb 를 models 에 넣고 여기에 한 줄 ──
// m 모델들, s 배율, r 부딪히는 반지름(0 = 지나감)
const NAT = x => 'kenney-nat/' + x;
const THINGS = {
  벤치: { m: ['kenney-furn/bench'], s: 4, sx: 1.6, sy: 0.55, r: 0.8, center: true }, // sx·sy = 가로·높이만 따로
  나무: { m: ['kenney-sub/tree-large'], s: 6, r: 0.4 },
  작은나무: { m: ['kenney-sub/tree-small'], s: 5, r: 0.35 },
  덤불: { m: [NAT('plant_bushLarge')], s: 4, r: 0.6 },
  풀: { m: [NAT('grass_large')], s: 3, r: 0 },
  화분: { m: ['kenney-sub/planter'], s: 4.5, r: 0.8 },
  파라솔: { m: ['kenney-com/detail-parasol-a'], s: 6, r: 0.5 },
  자판기: { m: ['kenney-arcade/vending-machine'], s: 3.2, r: 0.9 },
  가로등: { m: ['kenney-holiday/lantern'], s: 2, r: 0.35 },
  버섯: { m: [NAT('mushroom_redGroup')], s: 3, r: 0 },
  그루터기: { m: [NAT('stump_round')], s: 3, r: 0.5 },
  통나무: { m: [NAT('log')], s: 3, r: 0.6 },
  모닥불: { m: [NAT('campfire_stones'), NAT('campfire_logs')], s: 3, r: 0.9 },
  눈사람: { m: ['kenney-holiday/snowman'], s: 2, r: 0.9 },
  트리: { m: ['kenney-holiday/tree-decorated'], s: 3, r: 1.2 },
  선물: { m: ['kenney-holiday/present-a-cube'], s: 2, r: 0.5 },
  꽃밭: {}, 분수: {}, 동상: {}, 비비안: {}, // 아래에서 따로 만든다
};
const list = (s, f) => [...s].map(f);
const POOL = {
  h: list('cefhikmoqrtu', x => 'kenney-sub/building-type-' + x),
  k: [...list('abcdfgh', x => 'kenney-com/building-' + x), ...list('abd', x => 'kenney/building-small-' + x)],
  K: [...list('abcde', x => 'kenney-com/building-skyscraper-' + x), ...list('lm', x => 'kenney-com/building-' + x)],
};
const HUES = [0, 35, 190, 320]; // 건물 색 변형
const FLOWERS = ['flower_purpleA', 'flower_redA', 'flower_redC', 'flower_yellowA'].map(NAT);

// ── 설계도 읽기 ──
const town = parseTown(TOWN, Object.keys(THINGS));
const MAP = town.map, H = MAP.length, W = H ? MAP[0].length : 0;
if (!H) throw new Error('town.js 의 [지도] 가 비어 있어요');
document.title = $('name').textContent = town.set.이름;
if (town.set.방송국) { $('live').href = town.set.방송국; $('live').hidden = false; }
if (town.errors.length) {
  const b = document.createElement('b'); b.textContent = 'town.js 에서 고칠 곳이 있어요'; $('errors').append(b);
  for (const e of town.errors) { const d = document.createElement('div'); d.textContent = e; $('errors').append(d); }
  $('errors').hidden = false;
}

// ── 칸 계산. 칸 번호는 town.js 와 같이 1부터 ──
const at = (c, r) => MAP[r]?.[c];
const cellPos = (c, r) => new THREE.Vector3(c * TS, 0, r * TS);
const cellOf = v => Math.round(v / TS);
// 칸마다 고정된 난수: 순서가 아니라 위치로 정해서, 마을을 넓혀도 있던 건물이 안 바뀐다
function cellRng(c, r, salt = 0) {
  let s = Math.imul(c + 1, 73856093) ^ Math.imul(r + 1, 19349663) ^ Math.imul(salt + 1, 83492791);
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (a, f) => a[f() * a.length | 0];

// ── 도로 자동 연결 ──
const ORDER = ['E', 'N', 'W', 'S'], STEP = { E: [1, 0], N: [0, -1], W: [-1, 0], S: [0, 1] };
const ROADS = { 'road-straight': ['N', 'S'], 'road-corner': ['W', 'S'], 'road-split': ['W', 'E', 'S'], 'road-intersection': ORDER };
const near = (c, r, d) => at(c + STEP[d][0], r + STEP[d][1]);
function roadPiece(c, r) {
  const open = ORDER.filter(d => near(c, r, d) === '=');
  for (const [name, base] of Object.entries(ROADS)) for (let k = 0; k < 4; k++) {
    const rot = base.map(d => ORDER[(ORDER.indexOf(d) + k) % 4]);
    if (rot.length === open.length && rot.every(d => open.includes(d))) return [name, k];
  }
  return ['road-straight', open.some(d => d === 'E' || d === 'W') ? 1 : 0]; // 막다른 길·외딴 칸
}
function faceK(c, r) { // 건물 정면: 광장 > 도로 > 잔디 쪽
  for (const ok of 'P=.') for (const d of ['S', 'E', 'W', 'N']) if (near(c, r, d) === ok) return (ORDER.indexOf(d) + 1) % 4;
  return 0;
}

// ── 놓을 것 모으기 ──
const items = [];      // { model, pos, k, size, v }
const solids = [];     // 네모난 것 { x0, x1, z0, z1, h }
const rounds = [];     // 둥근 것 { x, z, r }
const buildings = new Map();
const covers = [];     // 캐릭터를 가릴 수 있는 것 (가리면 반투명해진다) { box, parts, r }
const cover = (o = {}) => { covers.push(Object.assign(o, { box: new THREE.Box3(), parts: [], a: 1, hold: 0 })); return o; };
const put = (model, pos, k, size, o = {}) => items.push({ model, pos, k, size, v: 0, ...o });
const local = (c, r, k, x, z) => new THREE.Vector3(x, 0, z).applyAxisAngle(UP, k * Math.PI / 2).add(cellPos(c, r));
function flowerBed(x, z, n, rad, f) {
  for (let i = 0; i < n; i++) { const a = f() * 6.283, d = Math.sqrt(f()) * rad; put(pick(FLOWERS, f), new THREE.Vector3(x + Math.cos(a) * d, 0, z + Math.sin(a) * d), f() * 4, TS * (0.32 + f() * 0.16), { lift: true }); }
}
MAP.forEach((row, r) => [...row].forEach((ch, c) => {
  const f = cellRng(c, r), p = cellPos(c, r);
  if (ch === '=') {
    let [n, k] = roadPiece(c, r);
    if (n === 'road-intersection') for (const i of [0, 2]) { const q = local(c, r, i, 2.2, 2.2); put('kenney-road/traffic-light', q, i, 6.5, { lift: true }); rounds.push({ x: q.x, z: q.z, r: 0.25 }); }
    if (n === 'road-straight' && (c + r) % 3 === 0) n = 'road-straight-lightposts';
    return put('kenney/' + n, p, k, TS, { ground: true });
  }
  if (ch === 'T') return put('kenney/' + (f() < 0.5 ? 'grass-trees' : 'grass-trees-tall'), p, f() * 4 | 0, TS, { ground: true, own: cover({ r: 2.2 }) });
  if (ch === 'P') return put('kenney/pavement', p, 0, TS, { ground: true });
  if (ch === '.') {
    put('kenney/grass', p, 0, TS, { ground: true });
    flowerBed(p.x + (f() - 0.5) * 2, p.z + (f() - 0.5) * 2, 12, 1.6, f);
    put(NAT('plant_bush'), new THREE.Vector3(p.x + 1.7, 0, p.z - 1.7), f() * 4, 3, { lift: true });
    return;
  }
  put('kenney/pavement', p, 0, TS, { ground: true });
  const k = faceK(c, r);
  buildings.set(c + ',' + r, cover({ model: pick(POOL[ch], f), pos: p, k, v: f() * HUES.length | 0, awning: ch === 'k' && f() < 0.5 }));
  if (ch === 'h') {
    for (const x of [-1.6, 0, 1.6]) put('kenney-sub/fence', local(c, r, k, x, -2.25), k, 4.5, { lift: true });
    const side = f() < 0.5 ? -1 : 1, q = local(c, r, k, -side * 1.6, 2.1);
    put('kenney-sub/planter', local(c, r, k, side * 1.7, 2.1), k, 3.5, { lift: true });
    flowerBed(q.x, q.z, 8, 0.45, f);
  }
}));

const signs = [];
for (const t of town.things) {
  const pos = new THREE.Vector3((t.x - 1) * TS, 0, (t.y - 1) * TS), f = cellRng(Math.round(t.x * 10), Math.round(t.y * 10), 7);
  if (t.name === '꽃밭') flowerBed(pos.x, pos.z, Math.min(200, 32 * t.size * t.size), 1.4 * t.size, f);
  else if (t.name === '분수') { put('kenney/pavement-fountain', pos, 0, 2 * TS * t.size, { sy: 0.6, ground: true, own: cover({ r: 3 * t.size }) }); rounds.push({ x: pos.x, z: pos.z, r: 3.6 * t.size }); }
  else if (t.name === '동상' || t.name === '비비안' || t.text) signs.push({ ...t, pos });
  else {
    const T = THINGS[t.name], s = T.s * t.size, own = T.r ? cover({ r: Math.max(0.6, T.r) * t.size }) : null;
    for (const m of T.m) put(m, pos, t.k, s, { lift: true, center: T.center, sx: T.sx, sy: T.sy, own });
    if (T.r) rounds.push({ x: pos.x, z: pos.z, r: T.r * t.size });
  }
}

// ── 화면 ──
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
$('stage').append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe6ff');
scene.fog = new THREE.Fog('#cfe6ff', 70, 190);
scene.add(new THREE.HemisphereLight('#ffffff', '#b8cfa0', 1.7));
const sun = new THREE.DirectionalLight('#fff1dc', 1.9), SUN = new THREE.Vector3(-30, 60, 38);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.12; sun.shadow.bias = -0.0006;
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
const field = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshLambertMaterial({ color: '#8fdca0' })); // 지도 밖 들판
field.rotation.x = -Math.PI / 2; field.position.set(W * TS / 2, -0.05, H * TS / 2); scene.add(field);

// ── 모델 불러오기 ──
const AWNING = 'kenney-com/detail-awning';
const names = new Set([AWNING, ...items.map(i => i.model), ...[...buildings.values()].map(b => b.model)]);
const loader = new GLTFLoader(), roots = {};
await Promise.all([...names].map(async n => { const o = (await loader.loadAsync('models/' + n + '.glb')).scene; o.updateMatrixWorld(true); roots[n] = o; }));

// 건물: 칸에 맞게 줄이고 부딪힘 상자를 만든다
const box = new THREE.Box3(), size = new THREE.Vector3();
for (const b of buildings.values()) {
  box.setFromObject(roots[b.model]).getSize(size);
  const s = TS * 0.9 / Math.max(size.x, size.z), hw = size.x * s / 2, hd = size.z * s / 2, side = b.k % 2;
  Object.assign(b, { hd, hw, h: size.y * s });
  // 주택·상가 킷은 현관이 모델 뒤쪽(-z)이라 반 바퀴 돌린다
  put(b.model, b.pos, b.k + (/^kenney-(sub|com)/.test(b.model) ? 2 : 0), s, { v: b.v, lift: true, own: b });
  const ex = side ? hd : hw, ez = side ? hw : hd;
  solids.push({ x0: b.pos.x - ex, x1: b.pos.x + ex, z0: b.pos.z - ez, z1: b.pos.z + ez, h: b.h });
  // 차양이 원래 달린 모델엔 또 달지 않는다
  if (b.awning && !/com\/building-[fgh]$|small-d$/.test(b.model)) put(AWNING, new THREE.Vector3(0, 0, hd - 0.48).applyAxisAngle(UP, b.k * Math.PI / 2).add(b.pos), b.k, 4.8, { lift: true, own: b });
}

// 땅 높이: 인도·차도 높이가 칸 안에서도 달라서, 그 칸 바닥 모델에 위에서 쏴 보고 기억한다
const floorAt = {}, ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), memo = new Map();
for (const i of items) if (i.ground && !/fountain/.test(i.model)) {
  const o = roots[i.model].clone(); o.position.copy(i.pos); o.rotation.y = i.k * Math.PI / 2; o.scale.setScalar(i.size); o.updateMatrixWorld(true);
  floorAt[cellOf(i.pos.x) + ',' + cellOf(i.pos.z)] = o;
}
function groundY(x, z) {
  const gx = Math.round(x * 4) / 4, gz = Math.round(z * 4) / 4, key = gx + ',' + gz;
  if (!memo.has(key)) {
    const o = floorAt[cellOf(gx) + ',' + cellOf(gz)];
    ray.set(new THREE.Vector3(gx, 3, gz), DOWN);
    memo.set(key, o ? ray.intersectObject(o, true).find(h => h.point.y < 0.5)?.point.y ?? 0 : 0);
  }
  return memo.get(key);
}

// ── 같은 모델은 한 번에 그린다 ──
const texCache = {}, col = new THREE.Color(), hsl = {}, SRGB = THREE.SRGBColorSpace;
function tinted(src, kit, v) { // 색상환을 돌린 텍스처 + 전체를 조금 더 밝고 선명하게
  return texCache[kit + v] ??= (() => {
    const cv = document.createElement('canvas'); cv.width = src.image.width; cv.height = src.image.height;
    const g = cv.getContext('2d'); g.drawImage(src.image, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height), p = d.data, seen = new Map(), o = {};
    for (let i = 0; i < p.length; i += 4) {
      const key = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
      let c = seen.get(key);
      if (!c) {
        col.setRGB(p[i] / 255, p[i + 1] / 255, p[i + 2] / 255, SRGB).getHSL(hsl, SRGB);
        if (hsl.s > 0.15) hsl.h = (hsl.h + HUES[v] / 360) % 1;
        col.setHSL(hsl.h, Math.min(1, hsl.s * 1.35), Math.min(0.93, hsl.l * 1.08 + 0.03), SRGB).getRGB(o, SRGB);
        seen.set(key, c = [o.r * 255, o.g * 255, o.b * 255]);
      }
      p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2];
    }
    g.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    for (const k of ['flipY', 'colorSpace', 'magFilter', 'minFilter', 'wrapS', 'wrapT']) t[k] = src[k];
    return t;
  })();
}
const groups = {};
for (const i of items) {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, i.k * Math.PI / 2), p = i.pos.clone();
  if (i.lift) p.y += groundY(p.x, p.z);
  if (/fountain/.test(i.model)) p.y += 0.02; // 광장 바닥과 겹쳐 깜박이지 않게
  if (i.center) p.sub(box.setFromObject(roots[i.model]).getCenter(size).multiply(new THREE.Vector3(i.size * (i.sx ?? 1), 0, i.size)).applyQuaternion(q)); // 원점이 모서리인 모델
  const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(i.size * (i.sx ?? 1), i.size * (i.sy ?? 1), i.size));
  (groups[i.model + '|' + i.v] ??= []).push([m, i.own]);
  if (i.own) {
    i.own.box.union(new THREE.Box3().setFromObject(roots[i.model]).applyMatrix4(m));
    if (i.own.r) for (const [k, v] of [['x', p.x], ['z', p.z]]) { i.own.box.min[k] = v - i.own.r; i.own.box.max[k] = v + i.own.r; }
  }
}
const tmp = new THREE.Matrix4();
for (const [key, mats] of Object.entries(groups)) {
  const [model, v] = key.split('|'), kit = model.split('/')[0];
  roots[model].traverse(o => {
    if (!o.isMesh) return;
    const mat = o.material.clone();
    mat.metalness = 0;
    if (mat.map) mat.map = tinted(mat.map, kit, +v);
    if (/pavement$/.test(model)) mat.color.setRGB(1.5, 1.3, 1.05); // 광장 바닥을 따뜻한 돌색으로
    if (kit === 'kenney-nat') { mat.side = THREE.DoubleSide; if (mat.color.r < 0.3 && mat.color.g > 0.6) mat.color.set('#46c060'); }
    const im = new THREE.InstancedMesh(o.geometry, mat, mats.length);
    mats.forEach(([m, own], n) => { im.setMatrixAt(n, tmp.multiplyMatrices(m, o.matrixWorld)); own?.parts.push({ im, n, m: tmp.clone() }); });
    im.castShadow = !/flower|grass$|pavement$|road-(corner|split|inter|straight$)/.test(model); im.receiveShadow = true;
    im.computeBoundingSphere(); scene.add(im);
  });
}

// ── 상자 쌓기 (캐릭터·전광판) ──
function boxes(parts, unit = 1) {
  const m = new THREE.Mesh(mergeGeometries(parts.map(([x0, x1, y0, y1, z0, z1, hex]) => {
    const g = new THREE.BoxGeometry((x1 - x0) * unit, (y1 - y0) * unit, (z1 - z0) * unit).translate((x0 + x1) / 2 * unit, (y0 + y1) / 2 * unit, (z0 + z1) / 2 * unit);
    const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
    return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  })), new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.castShadow = m.receiveShadow = true; return m;
}
const SIGN_TEXT = town.things.map(t => t.text).join('') + '비비빅';
await Promise.race([document.fonts.load('800 40px Pretendard', SIGN_TEXT), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
function board(text, w, h, bg, fg) { // 글자판: 길면 글자를 줄여서 다 보이게
  const c = document.createElement('canvas'); c.height = 256; c.width = Math.round(256 * w / h);
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  let px = 150; do g.font = `800 ${px}px Pretendard, sans-serif`; while (g.measureText(text).width > c.width * 0.9 && (px -= 6) > 20);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, 134);
  const t = new THREE.CanvasTexture(c); t.colorSpace = SRGB; t.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}
for (const t of signs) {
  const g = new THREE.Group(); g.position.copy(t.pos);
  const b = buildings.get(cellOf(t.pos.x) + ',' + cellOf(t.pos.z));
  if (t.name === '비비안') {
    g.add(vivian()); g.scale.setScalar(t.size); g.rotation.y = t.k * Math.PI / 2;
    const e = 2.1 * t.size; solids.push({ x0: t.pos.x - e, x1: t.pos.x + e, z0: t.pos.z - e, z1: t.pos.z + e, h: 7.5 * t.size });
  } else if (t.name === '동상') {
    g.add(statue(board('비비빅', 2, 0.78, '#4a3524', '#d9ab6c'))); g.scale.setScalar(t.size); g.rotation.y = t.k * Math.PI / 2;
    const e = 2.1 * t.size; solids.push({ x0: t.pos.x - e, x1: t.pos.x + e, z0: t.pos.z - e, z1: t.pos.z + e, h: 7.5 * t.size });
  } else if (t.name === '간판' && b) {
    const s = board(t.text, 3, 0.75, '#7a3b45', '#fff6e8'), y = Math.min(2.75, b.h * 0.7);
    s.position.set(0, y, b.hd + 0.3); g.add(boxes([[-1.58, 1.58, y - 0.45, y + 0.45, b.hd - 0.1, b.hd + 0.28, '#fff6e8']]), s);
    g.position.copy(b.pos); g.rotation.y = b.k * Math.PI / 2;
  } else {
    const big = t.name === '전광판', w = big ? 9 : 2.6, h = big ? 2.4 : 0.8, y = big ? 4.6 : 1.7;
    g.add(boxes([[-w / 2 - 0.2, w / 2 + 0.2, y - h / 2 - 0.2, y + h / 2 + 0.2, -0.2, 0.18, '#7a3b45'], ...[-1, 1].map(s => [s * w * 0.36 - 0.12, s * w * 0.36 + 0.12, 0, y - h / 2, -0.14, 0.1, '#5c2b34'])]));
    for (const back of [0, 1]) { const s = board(t.text, w, h, '#fff6e8', '#7a3b45'); s.position.set(0, y, back ? -0.22 : 0.2); s.rotation.y = back * Math.PI; g.add(s); }
    for (const s of [-1, 1]) rounds.push({ x: t.pos.x + s * w * 0.36, z: t.pos.z, r: 0.25 });
  }
  g.position.y = groundY(g.position.x, g.position.z); scene.add(g); g.updateMatrixWorld(true);
  const own = t.name === '간판' && b ? b : cover();
  own.box.union(new THREE.Box3().setFromObject(g));
  g.traverse(o => { if (o.isMesh) own.parts.push({ mesh: o, m: o.matrixWorld.clone() }); });
}

// ── 캐릭터를 가린 것은 반투명하게 ──
// 가린 것만 원래 그림에서 빼고 그 자리에 반투명 복제본을 놓는다. 깊이만 먼저 그려 두어 겉면만 비친다
const GONE = new THREE.Matrix4().makeScale(0, 0, 0), DEPTH = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
function ghost(c, on) {
  for (const p of c.parts) if (p.im) { p.im.setMatrixAt(p.n, on ? GONE : p.m); p.im.instanceMatrix.needsUpdate = true; } else p.mesh.visible = !on;
  if (!on) { scene.remove(c.ghost); return; }
  if (!c.ghost) {
    c.ghost = new THREE.Group(); c.mats = [];
    for (const p of c.parts) {
      const src = p.im ?? p.mesh, mat = src.material.clone(); mat.transparent = true; c.mats.push(mat);
      for (const [mt, order] of [[DEPTH, 1], [mat, 2]]) { const g = new THREE.Mesh(src.geometry, mt); g.matrixAutoUpdate = false; g.matrix.copy(p.m); g.renderOrder = order; if (order === 2) { g.castShadow = src.castShadow; g.receiveShadow = src.receiveShadow; } c.ghost.add(g); }
    }
  }
  scene.add(c.ghost);
}
const sight = new THREE.Ray(), aim = new THREE.Vector3(), hitAt = new THREE.Vector3();
function fade(dt) {
  for (const c of covers) {
    const hides = c.box.containsPoint(camera.position) || [0.3, 1.1, 2].some(h => { // 발·몸·머리 중 하나라도 가리면
      aim.copy(me.position); aim.y += h; const far = aim.distanceTo(camera.position);
      sight.origin.copy(camera.position); sight.direction.copy(aim).sub(camera.position).normalize();
      return sight.intersectBox(c.box, hitAt) && hitAt.distanceTo(camera.position) < far;
    });
    c.hold = hides ? 0.25 : c.hold - dt; // 스칠 때 깜박이지 않게 잠깐 유지
    const to = c.hold > 0 ? 0.3 : 1;
    if (c.a === to) continue;
    if (c.a === 1) ghost(c, true);
    c.a += (to - c.a) * Math.min(1, dt * 10); if (Math.abs(to - c.a) < 0.02) c.a = to;
    for (const m of c.mats) m.opacity = c.a;
    if (c.a === 1) ghost(c, false);
  }
}

// ── 내 캐릭터 ──
const me = new THREE.Group(), limbs = [];
{
  const HAIR = '#5a3226', TOP = '#8d4a52', SKIN = '#fde6df', PANTS = '#fff1dc', SHOE = '#5c2b34';
  me.add(boxes([[-3, 3, 5, 9, -2, 2, TOP], [-3.2, 3.2, 3, 5, -2.2, 2.2, PANTS], [-1, 1, 7, 9, 2, 2.1, '#fff6e8'], [-4, 4, 9, 17, -4, 4, SKIN],
    [-2.5, -1.5, 11, 13, 4, 4.1, '#1a1a22'], [1.5, 2.5, 11, 13, 4, 4.1, '#1a1a22'], [-3.5, -2.5, 10, 10.8, 4, 4.08, '#f7a8b0'], [2.5, 3.5, 10, 10.8, 4, 4.08, '#f7a8b0'], [-1, 1, 9.8, 10.4, 4, 4.08, '#d0405a'],
    [-4.5, 4.5, 15, 17.8, -4.5, 4.5, HAIR], [-4.5, -1.5, 13.8, 15, 3.9, 4.6, HAIR], [0, 4.5, 14, 15, 3.9, 4.6, HAIR], [-4.7, -3.9, 13, 15, -4.5, 4.4, HAIR], [3.9, 4.7, 13, 15, -4.5, 4.4, HAIR], [-4.5, 4.5, 12, 15, -4.8, -3.9, HAIR]], 0.2));
  const limb = (x0, x1, top, len, c1, c2) => { const m = boxes([[x0, x1, -len, 0, -1, 1, c1], [x0, x1, -len, -len + 1, -1.1, 1.1, c2]], 0.2); m.position.y = top * 0.2; me.add(m); limbs.push(m); };
  limb(-4.8, -3, 9, 4, TOP, SKIN); limb(3, 4.8, 9, 4, TOP, SKIN); limb(-2.2, -0.3, 3, 3, PANTS, SHOE); limb(0.3, 2.2, 3, 3, PANTS, SHOE);
  me.scale.setScalar(0.6);
}
scene.add(me);

const BODY = 0.4;
function blocked(x, z) {
  const ch = at(cellOf(x), cellOf(z));
  if (!ch || ch === 'T') return true;
  return solids.some(s => x > s.x0 - BODY && x < s.x1 + BODY && z > s.z0 - BODY && z < s.z1 + BODY) || rounds.some(o => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + BODY) ** 2);
}
{ // 시작 자리: 막혀 있으면 가까운 빈 곳으로
  const [sx, sy] = town.set.시작 ?? [(W + 1) / 2, (H + 1) / 2], x = (sx - 1) * TS, z = (sy - 1) * TS;
  let ok = null;
  for (let d = 0; d < 2 * Math.max(W, H) * TS && !ok; d += 1) for (let a = 0; a < 16 && !ok; a++) { const p = [x + Math.cos(a * Math.PI / 8) * d, z + Math.sin(a * Math.PI / 8) * d]; if (!blocked(...p)) ok = p; }
  if (!ok) throw new Error('지도에 걸어 다닐 수 있는 칸이 없어요');
  me.position.set(ok[0], groundY(...ok), ok[1]); me.rotation.y = Math.PI;
}

// ── 조작 ──
const keys = new Set(), joy = { x: 0, z: 0 };
let yaw = 0, pitch = 0.2, dist = 9, vy = 0, walk = 0, jumpHeld = false;
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const stage = $('stage'); let drag = null;
stage.addEventListener('pointerdown', e => { if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointermove', e => { if (drag?.id !== e.pointerId) return; yaw -= (e.clientX - drag.x) * 0.006; pitch = THREE.MathUtils.clamp(pitch + (e.clientY - drag.y) * 0.004, -0.1, 1.3); drag.x = e.clientX; drag.y = e.clientY; });
for (const n of ['pointerup', 'pointercancel']) stage.addEventListener(n, e => { if (drag?.id === e.pointerId) drag = null; });
stage.addEventListener('wheel', e => { e.preventDefault(); dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.01, 4, 30); }, { passive: false });
if (matchMedia('(pointer: coarse)').matches) {
  $('joy').hidden = $('jump').hidden = false; $('hint').hidden = true;
  const J = $('joy'), knob = J.firstElementChild; let id = null;
  const move = e => { const b = J.getBoundingClientRect(), dx = e.clientX - b.left - 62, dy = e.clientY - b.top - 62, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 44); joy.x = k < 0.15 ? 0 : dx / l * k; joy.z = k < 0.15 ? 0 : dy / l * k; knob.style.transform = `translate(${dx / l * k * 44}px,${dy / l * k * 44}px)`; };
  J.addEventListener('pointerdown', e => { id = e.pointerId; J.setPointerCapture(id); move(e); });
  J.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  for (const n of ['pointerup', 'pointercancel']) J.addEventListener(n, () => { id = null; joy.x = joy.z = 0; knob.style.transform = ''; });
  $('jump').addEventListener('pointerdown', () => { jumpHeld = true; });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('jump').addEventListener(n, () => { jumpHeld = false; });
}
$('cellBtn').addEventListener('click', () => { const on = $('where').hidden; $('where').hidden = !on; $('cellBtn').setAttribute('aria-pressed', on); $('cellBtn').blur(); });

function step(dt) {
  const held = (...k) => k.some(x => keys.has(x)) ? 1 : 0;
  let ix = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + joy.x, iz = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp') + joy.z;
  const len = Math.hypot(ix, iz), p = me.position;
  if (len > 0.01) {
    if (len > 1) { ix /= len; iz /= len; }
    const v = (held('ShiftLeft', 'ShiftRight') || Math.hypot(joy.x, joy.z) > 0.95 ? 8 : 4.5) * dt, s = Math.sin(yaw), c = Math.cos(yaw);
    const dx = (ix * c + iz * s) * v, dz = (iz * c - ix * s) * v;
    if (!blocked(p.x + dx, p.z)) p.x += dx; // 축을 나눠 벽을 따라 미끄러진다
    if (!blocked(p.x, p.z + dz)) p.z += dz;
    let d = Math.atan2(dx, dz) - me.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); me.rotation.y += d * Math.min(1, dt * 14);
    walk += v * 2.6;
  }
  const swing = len > 0.01 ? Math.sin(walk) * 0.8 : 0;
  limbs.forEach((l, i) => { l.rotation.x += (swing * [1, -1, -1, 1][i] - l.rotation.x) * Math.min(1, dt * 16); });
  const g = groundY(p.x, p.z);
  if (p.y <= g + 0.01 && (keys.has('Space') || jumpHeld)) vy = 6;
  vy -= 17 * dt; p.y += vy * dt;
  if (p.y < g) { p.y = g; vy = 0; }
}
const look = new THREE.Vector3(), dir = new THREE.Vector3();
function view(dt = 0) {
  look.copy(me.position); look.y += 1.9;
  dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const d = dir.y < 0 ? Math.min(dist, (look.y - 0.6) / -dir.y) : dist; // 땅 밑으로만 안 들어가게. 건물에는 안 걸리고 가린 건물이 비친다
  camera.position.copy(look).addScaledVector(dir, d); camera.lookAt(look);
  fade(dt);
  sun.target.position.set(Math.round(me.position.x / 2) * 2, 0, Math.round(me.position.z / 2) * 2); sun.position.copy(sun.target.position).add(SUN); // 2m 단위로 옮겨 그림자 떨림을 막는다
  if (!$('where').hidden) $('where').textContent = `가로 ${(me.position.x / TS + 1).toFixed(1)}  세로 ${(me.position.z / TS + 1).toFixed(1)}`;
}
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
$('load').hidden = true;
if (town.set.인사말) { $('hello').textContent = town.set.인사말; $('hello').hidden = false; setTimeout(() => { $('hello').style.opacity = 0; setTimeout(() => { $('hello').hidden = true; }, 700); }, 4500); }
let last = performance.now();
renderer.setAnimationLoop(now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; step(dt); view(dt); renderer.render(scene, camera); });
if (location.hostname === 'localhost') window.__town = { me, step, view, blocked, keys, town, renderer, scene, camera, buildings, covers, set: o => { yaw = o.yaw ?? yaw; pitch = o.pitch ?? pitch; dist = o.dist ?? dist; } }; // 내 컴퓨터에서 시험할 때만

// ── 낮과 밤 ──
{
  const hemi = scene.children.find(o => o.isHemisphereLight);
  const night = new THREE.Group(); night.visible = false; scene.add(night);
  // 가로등 불빛과 동상 조명
  const glow = new THREE.MeshBasicMaterial({ color: '#ffe3a0', fog: false });
  const lamp = (x, z, y, power, dist) => { const l = new THREE.PointLight('#ffc978', power, dist, 1.5); l.position.set(x, y, z); night.add(l); };
  for (const t of town.things) {
    const x = (t.x - 1) * TS, z = (t.y - 1) * TS;
    if (t.name === '가로등') { lamp(x, z, 4, 30, 18); const b = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), glow); b.position.set(x, 4, z); night.add(b); }
    else if (t.name === '동상' || t.name === '비비안') lamp(x, z + 4, 3, 22, 12);
    else if (t.name === '모닥불') lamp(x, z, 1.2, 20, 12);
  }
  // 별
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, pts = [];
  for (let i = 0; i < 600; i++) { const a = rnd() * Math.PI * 2, h = 0.08 + rnd() * 0.9, r = Math.sqrt(1 - h * h); pts.push(Math.cos(a) * r * 180, h * 180, Math.sin(a) * r * 180); }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false }));
  stars.onBeforeRender = () => {}; night.add(stars);

  const btn = document.createElement('button'); btn.className = 'btn';
  document.querySelector('.top').insertBefore(btn, $('cellBtn'));
  const apply = on => {
    night.visible = on;
    const sky = on ? '#141c3a' : '#cfe6ff';
    scene.background.set(sky); scene.fog.color.set(sky); document.body.style.background = sky;
    hemi.color.set(on ? '#8fa4e0' : '#ffffff'); hemi.groundColor.set(on ? '#232838' : '#b8cfa0'); hemi.intensity = on ? 0.7 : 1.7;
    sun.color.set(on ? '#a9bfff' : '#fff1dc'); sun.intensity = on ? 0.45 : 1.9;
    btn.textContent = on ? '☀️ 낮으로' : '🌙 밤으로';
  };
  const byClock = () => { const h = new Date().getHours(); return h >= 19 || h < 6; }; // 밤: 저녁 7시 ~ 아침 6시
  let clock = byClock(), isNight = clock;
  apply(isNight);
  setInterval(() => { const now = byClock(); if (now !== clock) apply(isNight = clock = now); }, 10000); // 시각이 바뀌면 자동 전환
  btn.addEventListener('click', () => { apply(isNight = !isNight); btn.blur(); });
  renderer.domElement.addEventListener('webglcontextrestored', () => apply(isNight));
}
