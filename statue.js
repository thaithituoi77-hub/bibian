// 비비빅 청동 동상. 앞 = +z, 바닥 = y0, 받침대 포함 높이 약 7.5m
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function speckle(base, spots, n, r0, r1) { // 얼룩 무늬 텍스처 (늘 같은 무늬)
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  let s = 5; const f = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const x = f() * 256, y = f() * 256, r = r0 + f() * (r1 - r0), col = spots[f() * spots.length | 0];
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { // 이어 붙여도 경계가 안 보이게
      const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); q.addColorStop(0, col); q.addColorStop(1, col.slice(0, 7) + '00');
      g.fillStyle = q; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function statue(plaque) {
  const g = new THREE.Group(), parts = { bronze: [], dark: [], stone: [] }, S = Math.sign;
  const add = (kind, geo, x, y, z, o = {}) => {
    if (o.s) geo.scale(...o.s);
    if (o.rx) geo.rotateX(o.rx); if (o.ry) geo.rotateY(o.ry); if (o.rz) geo.rotateZ(o.rz);
    geo.translate(x, y, z);
    if (kind === 'stone') { const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i) * 0.6) * 0.3, (p.getY(i) + p.getZ(i) * 0.8) * 0.3); } // 돌무늬가 면마다 늘어나지 않게
    parts[kind].push(geo.index ? geo.toNonIndexed() : geo);
  };
  const ball = r => new THREE.SphereGeometry(r, 24, 16), slab = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // 화강암 받침대 + 청동 판
  add('stone', slab(5.2, 0.6, 5.2), 0, 0.3, 0);
  add('stone', new THREE.CylinderGeometry(4.5 / Math.SQRT2, 5 / Math.SQRT2, 0.35, 4, 1).rotateY(Math.PI / 4), 0, 0.77, 0);
  add('stone', slab(4.4, 1.3, 4.4), 0, 1.55, 0);
  add('stone', slab(4, 0.25, 4), 0, 2.32, 0);
  add('bronze', slab(3.5, 0.28, 3.2), 0, 2.58, 0);

  // 몸통: 모서리가 둥근 아이스바
  const w = 1.15, h = 2.35, r = 0.75, sh = new THREE.Shape();
  [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(([a, b, q]) => sh.absarc(a * (w - r), b * (h - r), r, q * Math.PI / 2, (q + 1) * Math.PI / 2));
  const body = new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelSize: 0.38, bevelThickness: 0.38, bevelSegments: 8, curveSegments: 12 }).translate(0, 0, -0.45);
  const uv = body.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.22, uv.getY(i) * 0.22);
  const Y = 6.6, Z = 0.83; // 몸통 가운데 높이, 앞면
  add('bronze', body, 0, Y, 0);
  add('bronze', slab(0.52, 1.5, 0.26), 0, 3.4, 0.1); // 막대
  // 팥 알갱이 (얼굴·손 자리는 비움)
  for (const [x, y, rr, a] of [[0.72, 8.35, 0.17, 0.6], [-0.5, 8.55, 0.08, 0], [0.05, 8.75, 0.07, 0], [0.5, 8.75, 0.09, 1], [-0.95, 8.2, 0.08, 0], [0.95, 7.95, 0.08, 0], [0.85, 5.95, 0.16, 0.7], [0.75, 6.2, 0.07, 0], [-1.0, 4.85, 0.16, -0.6], [-0.75, 5.55, 0.13, -0.7], [0.55, 5.5, 0.15, 0.5], [0.9, 4.75, 0.13, 0.4], [-0.1, 5.75, 0.07, 0], [0.15, 5.95, 0.06, 0]])
    add('bronze', ball(rr), x, y, Z, { s: [0.72, 1, 0.55], rz: -a });
  for (const [x, y] of [[-0.8, 8.0], [0.6, 7.2], [-0.4, 6.2], [0.3, 5.2], [0.9, 8.6], [-0.9, 5.3], [0, 7.9]]) add('bronze', ball(0.15), x, y, -Z, { s: [0.75, 1, 0.5] }); // 등
  for (const s of [-1, 1]) for (const [y, z] of [[7.8, 0.2], [6.9, -0.3], [5.2, 0.1]]) add('bronze', ball(0.14), s * 1.52, y, z, { s: [0.5, 1, 0.75] }); // 옆

  // 얼굴
  for (const s of [-1, 1]) {
    add('bronze', ball(0.36), s * 0.62, 7.12, Z, { s: [0.92, 1.08, 0.4] });
    add('dark', new THREE.TorusGeometry(0.35, 0.035, 8, 32), s * 0.62, 7.12, Z + 0.05, { s: [0.95, 1.1, 1] });
    add('dark', ball(0.25), s * 0.62, 7.08, Z + 0.07, { s: [0.92, 1.1, 0.35] });
    add('bronze', ball(0.1), s * 0.62 + 0.09, 7.2, Z + 0.14, { s: [1, 1, 0.4] });
    add('bronze', ball(0.05), s * 0.62 - 0.09, 6.95, Z + 0.14, { s: [1, 1, 0.4] });
    for (const a of [0.15, 0.5]) add('dark', new THREE.CapsuleGeometry(0.025, 0.12, 4, 8), s * (0.62 + Math.cos(a) * 0.42), 7.15 + Math.sin(a) * 0.42, Z + 0.04, { rz: s * (a - Math.PI / 2) }); // 속눈썹
    add('dark', new THREE.TorusGeometry(0.24, 0.035, 8, 20, 1.5).rotateZ(Math.PI / 2 - 0.75), s * 0.62, 7.47, Z + 0.01, { s: [1, 0.8, 1] }); // 눈썹
    add('bronze', ball(0.36), s * 0.95, 6.6, Z - 0.06, { s: [1, 0.72, 0.62] }); // 볼
    for (const d of [-0.13, 0, 0.13]) add('dark', new THREE.CapsuleGeometry(0.018, 0.13, 4, 6), s * 0.95 + d, 6.64, Z + 0.17, { rz: -0.5 });
  }
  add('dark', new THREE.TorusGeometry(0.34, 0.04, 8, 28, 2.1).rotateZ(-Math.PI / 2 - 1.05), 0, 6.92, Z + 0.02); // 미소

  // 앞으로 모은 두 팔과 손
  for (const s of [-1, 1]) {
    const v = (x, y, z) => new THREE.Vector3(s * x, y, z);
    add('bronze', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(1.4, 6.3, 0), v(1.72, 5.85, 0.25), v(1.5, 5.3, 0.8), v(0.95, 5.0, 1.12), v(0.5, 4.9, 1.2)]), 28, 0.19, 12), 0, 0, 0);
    add('bronze', ball(0.22), s * 1.42, 6.3, 0.02);
    add('bronze', new THREE.TorusGeometry(0.21, 0.08, 10, 20), s * 0.66, 4.93, 1.17, { ry: s * 1.25 }); // 소맷부리
    const z = s > 0 ? 1.36 : 1.2; // 한 손이 다른 손 위로
    add('bronze', ball(0.3), s * 0.32, 4.82, z, { s: [1.15, 0.95, 0.65], rz: s * 0.3 });
    for (let i = 0; i < 4; i++) add('bronze', new THREE.CapsuleGeometry(0.075, 0.26, 6, 10), s * (0.1 - i * 0.015), 4.9 - i * 0.12, z + 0.06, { rz: Math.PI / 2 + s * 0.45 });
    // 다리와 신발
    add('bronze', new THREE.CylinderGeometry(0.24, 0.21, 1.3, 20), s * 0.72, 3.5, 0);
    add('bronze', new THREE.TorusGeometry(0.24, 0.09, 10, 20), s * 0.74, 3.18, 0.02, { rx: Math.PI / 2 });
    add('bronze', new THREE.SphereGeometry(0.46, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), s * 0.8, 2.74, 0.24, { s: [0.92, 1, 1.35], ry: s * 0.25 });
  }

  const mats = {
    bronze: new THREE.MeshStandardMaterial({ map: speckle('#a8825c', ['#c99c69aa', '#7a5a40aa', '#6f9c86aa', '#bd8f5faa', '#87664aaa'], 46, 14, 52), roughness: 0.48, metalness: 0.25 }),
    dark: new THREE.MeshStandardMaterial({ color: '#3a281c', roughness: 0.6 }),
    stone: new THREE.MeshStandardMaterial({ map: speckle('#c9c6c0', ['#8f8c88ff', '#f0eee9ff', '#77736fff'], 900, 1.5, 4), roughness: 0.9 }),
  };
  for (const [k, geos] of Object.entries(parts)) { const m = new THREE.Mesh(mergeGeometries(geos), mats[k]); m.castShadow = m.receiveShadow = true; g.add(m); }
  const frame = new THREE.Mesh(slab(2.2, 0.95, 0.1), mats.bronze); frame.position.set(0, 1.55, 2.24); g.add(frame);
  plaque.position.set(0, 1.55, 2.3); g.add(plaque);
  g.scale.setScalar(0.8);
  return new THREE.Group().add(g);
}
