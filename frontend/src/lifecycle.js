// One continuous metamorphosis. Every actor is a pure function of `phase` (0 eggs, 1 silkworm, 2 spinning,
// 3 cocoon, 4 moth, 5 = eggs again) plus a clock for breathing and other idle motion.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, DoubleSide, Group, InstancedMesh,
  LatheGeometry, Line, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from 'three';

export function random(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
export const lerp = (a, b, f) => a + (b - a) * f;
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Adds a soft glow at grazing angles and in shade, approximating light scattering inside living tissue.
function translucent(material, color, amount) {
  material.onBeforeCompile = s => {
    s.uniforms.uGlow = { value: new Color(color).multiplyScalar(amount) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uGlow * diffuseColor.rgb * (0.35 + pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5));`);
  };
  return material;
}

function eggs() {
  const rnd = random(21), spots = [];
  for (let tries = 0; spots.length < 64 && tries < 6000; tries++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.8, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r * 0.6;
    if (spots.every(s => Math.hypot(s[0] - x, s[1] - z) > 0.122)) spots.push([x, z, rnd() * 6, 0.9 + rnd() * 0.2]);
  }
  const g = new SphereGeometry(0.068, 20, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // Flattened, with the shallow dimple of a real egg.
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / 0.068;
    p.setY(i, p.getY(i) * (0.4 + 0.22 * d * d));
  }
  g.computeVertexNormals();
  const material = translucent(new MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.35 }), '#ffe2a0', 0.22);
  const mesh = new InstancedMesh(g, material, spots.length);
  const dark = new Color('#8f7c68'), light = new Color('#e9d9a8'), c = new Color();
  spots.forEach((_, i) => mesh.setColorAt(i, c.lerpColors(light, dark, rnd() ** 2.2 * 0.75)));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), v = new Vector3(), s = new Vector3();
  let drawn = -1;
  return {
    object: mesh,
    update(phase) {
      const laid = phase > 4 ? smooth(4.5, 4.97, phase) : 1, gone = phase > 4 ? 0 : smooth(0.3, 0.72, phase), key = laid * 2 - gone;
      mesh.visible = laid > 0.001 && gone < 0.999;
      if (!mesh.visible || key === drawn) return;
      drawn = key;
      spots.forEach(([x, z, a, k], i) => { // Laid one by one; they hatch outwards from the middle.
        const f = smooth(0, 0.18, laid * 1.18 - i / spots.length) * (1 - smooth(0, 0.35, gone * 1.35 - Math.hypot(x, z)));
        q.setFromAxisAngle(up, a);
        mesh.setMatrixAt(i, m.compose(v.set(x, 0.065, z), q, s.set(k * f, k * lerp(0.4, 1, f) * Math.min(1, f * 4), k * f * 1.14)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function skinTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 1024;
  const g = c.getContext('2d'), rnd = random(5);
  g.fillStyle = '#909090'; g.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 1500; i++) { // Fine wrinkles run around the body.
    const y = rnd() * 1024, x = rnd() * 256, w = 8 + rnd() * 34;
    g.strokeStyle = rnd() > 0.45 ? 'rgba(40,40,40,.13)' : 'rgba(255,255,255,.12)'; g.lineWidth = 0.8 + rnd() * 1.8;
    for (const o of [0, -256]) { g.beginPath(); g.moveTo(x + o, y); g.quadraticCurveTo(x + o + w / 2, y + rnd() * 8 - 4, x + o + w, y); g.stroke(); }
  }
  for (let i = 0; i < 5000; i++) { g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.08)'; g.fillRect(rnd() * 256, rnd() * 1024, 2, 2); }
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping; t.anisotropy = 4;
  return t;
}

const SEGMENTS = 12;
function silkworm() {
  const R = 108, S = 28, count = (R + 1) * (S + 1), group = new Group();
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2), index = [], radius = new Float32Array(R + 1), slope = new Float32Array(R + 1);
  const radiusAt = s => {
    const ends = Math.pow(Math.min(1, s / 0.07), 0.5) * Math.pow(Math.min(1, (1 - s) / 0.04), 0.5);
    const seg = (s * SEGMENTS) % 1;
    const folds = 1 - 0.1 * Math.pow(Math.abs(Math.cos(s * SEGMENTS * Math.PI)), 7) - 0.022 * Math.exp(-(((seg - 0.66) / 0.06) ** 2)) - 0.016 * Math.exp(-(((seg - 0.36) / 0.06) ** 2));
    const shape = (0.86 + 0.14 * Math.sin(s * 3.1)) * (1 + 0.16 * Math.exp(-(((s - 0.83) / 0.06) ** 2)) - 0.42 * smooth(0.88, 0.96, s));
    return 0.205 * ends * shape * (s < 0.95 ? folds : 1);
  };
  for (let i = 0; i <= R; i++) {
    const s = i / R;
    radius[i] = radiusAt(s);
    slope[i] = Math.max(-2.2, Math.min(2.2, (radiusAt(Math.min(1, s + 0.004)) - radiusAt(Math.max(0, s - 0.004))) / (0.008 * 2.35)));
  }
  const skin = new Color('#e6e0cd'), fold = new Color('#b9b196'), belly = new Color('#d6cfae'), brown = new Color('#6d5540'), dark = new Color('#2f261d'), c = new Color();
  for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
    const s = i / R, a = j / S * 6.28319, turn = a > 3.14159 ? a - 6.28319 : a, seg = (s * SEGMENTS) % 1, k = i * (S + 1) + j;
    c.copy(skin).lerp(belly, Math.max(0, -Math.cos(a)) * 0.6);
    c.lerp(fold, Math.pow(Math.abs(Math.cos(s * SEGMENTS * Math.PI)), 8) * 0.55);
    c.lerp(fold, Math.exp(-((turn / 0.07) ** 2)) * 0.3); // Dorsal vessel.
    const mark = (at, off, w, h, to, f) => { const d = Math.hypot((s - at) / w, (Math.abs(turn) - off) / h); c.lerp(to, f * (1 - smooth(0.7, 1.15, d)) * smooth(0.25, 0.6, d + 0.3)); };
    mark(0.79, 0.55, 0.018, 0.22, dark, 0.75); // Eyespots, then crescents and star spots.
    mark(0.54, 0.5, 0.014, 0.2, brown, 0.7);
    mark(0.29, 0.5, 0.009, 0.13, brown, 0.45);
    if (s > 0.08 && s < 0.9) c.lerp(dark, 0.85 * (1 - smooth(0.5, 1, Math.hypot((seg - 0.5) / 0.1, (Math.abs(turn) - 1.72) / 0.1)))); // Spiracles.
    if (s > 0.955) c.copy(brown).lerp(dark, 0.25 + 0.2 * Math.sin(turn * 6));
    c.toArray(color, k * 3); uv[k * 2] = j / S; uv[k * 2 + 1] = s;
    if (i < R && j < S) index.push(k, k + 1, k + S + 1, k + S + 1, k + 1, k + S + 2);
  }
  const g = new BufferGeometry();
  for (const [n, d, w] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['uv', uv, 2]]) g.setAttribute(n, new BufferAttribute(d, w));
  g.setIndex(index);
  const body = new Mesh(g, translucent(new MeshStandardMaterial({ vertexColors: true, roughness: 0.56, bumpMap: skinTexture(), bumpScale: 1.3 }), '#ffe9c0', 0.2));
  body.frustumCulled = false; body.castShadow = body.receiveShadow = true;
  const soft = new MeshStandardMaterial({ color: '#cfc5a4', roughness: 0.65 }), claw = new MeshStandardMaterial({ color: '#59422c', roughness: 0.4 });
  const legShape = new SphereGeometry(1, 12, 10), legs = [];
  for (const s of [0.07, 0.375, 0.458, 0.541, 0.625, 0.8, 0.85, 0.895]) for (const side of [-1, 1]) {
    const thin = s > 0.75, leg = new Mesh(legShape, thin ? claw : soft);
    leg.scale.set(thin ? 0.02 : 0.058, thin ? 0.05 : 0.07, thin ? 0.02 : 0.06);
    leg.castShadow = true; leg.rotation.x = side * 0.22;
    legs.push({ leg, s, side, r: radiusAt(s) }); group.add(leg);
  }
  const horn = new Mesh(legShape, soft);
  horn.scale.set(0.02, 0.075, 0.02); horn.rotation.z = 0.7;
  const eyes = [-1, 1].map(side => { const e = new Mesh(legShape, new MeshStandardMaterial({ color: '#120d09', roughness: 0.15 })); e.scale.setScalar(0.014); group.add(e); return { e, side }; });
  group.add(body, horn);

  let rear = 0, curl = 0;
  const center = (s, t, o) => {
    const lift = smooth(0.62, 1, s), nod = Math.sin(t * 1.3) * 0.6 + Math.sin(t * 2.9) * 0.4, x = (s - 0.5) * 2.35;
    o.set(x - 0.14 * lift, 0.235 + 0.012 * Math.sin(s * 15 - t * 2.2) + lift * (0.16 + 0.1 * rear + 0.05 * nod) - 0.2 * smooth(0.86, 1, s) * (0.75 - 0.2 * nod),
      0.12 * Math.sin(s * 4.4 + 0.4) + lift * (0.05 + 0.18 * rear) * Math.sin(t * 0.9));
    if (curl > 0) { // Bend the body into a U while it spins.
      const a = (s - 0.5) * 2.5, R0 = 0.95;
      o.x = lerp(o.x, Math.sin(a) * R0, curl); o.y = lerp(o.y, 0.1 + (1 - Math.cos(a)) * R0 * 0.75 + 0.06 * lift * nod, curl);
      o.z = lerp(o.z, lift * 0.28 * Math.sin(t * 2.1), curl);
    }
    return o;
  };
  const p = new Vector3(), a = new Vector3(), d = new Vector3(), n = new Vector3(), z = new Vector3();
  const frame = (s, t) => {
    center(s, t, p); center(Math.max(0, s - 0.01), t, a); center(Math.min(1, s + 0.01), t, d);
    d.sub(a).normalize(); z.crossVectors(d, n.set(0, 1, 0)).normalize(); n.crossVectors(z, d).normalize();
  };
  const cos = [], sin = [];
  for (let j = 0; j <= S; j++) { cos.push(Math.cos(j / S * 6.28319)); sin.push(Math.sin(j / S * 6.28319)); }
  return {
    object: group,
    update(phase, t) {
      group.visible = phase > 0.3 && phase < 2.86;
      if (!group.visible) return;
      const grow = smooth(0.3, 0.98, phase), inside = smooth(1.12, 1.75, phase);
      group.scale.setScalar(lerp(0.09, 1, grow) * lerp(1, 0.6, inside));
      group.position.set(0, inside * 0.27, 0); group.rotation.y = lerp(-0.5 * (1 - grow), 0.3, inside);
      rear = smooth(0.95, 1.4, phase); curl = inside * 0.75;
      for (let i = 0; i <= R; i++) {
        const s = i / R, r = radius[i] * (1 + 0.014 * Math.sin(s * 15 - t * 2.2));
        frame(s, t);
        for (let j = 0; j <= S; j++) {
          const k = (i * (S + 1) + j) * 3, cu = cos[j] * (cos[j] < 0 ? 0.8 : 1), up = cu * r, out = sin[j] * r * 1.03;
          position[k] = p.x + n.x * up + z.x * out; position[k + 1] = p.y + n.y * up + z.y * out; position[k + 2] = p.z + n.z * up + z.z * out;
          let x = n.x * cos[j] + z.x * sin[j] - d.x * slope[i], y = n.y * cos[j] + z.y * sin[j] - d.y * slope[i], w = n.z * cos[j] + z.z * sin[j] - d.z * slope[i];
          const l = 1 / Math.hypot(x, y, w);
          normal[k] = x * l; normal[k + 1] = y * l; normal[k + 2] = w * l;
        }
      }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
      for (const { leg, s, side, r } of legs) {
        frame(s, t);
        leg.position.copy(p).addScaledVector(n, -r * (r > 0.16 ? 0.7 : 0.8)).addScaledVector(z, side * r * 0.5);
      }
      frame(0.975, t);
      for (const { e, side } of eyes) e.position.copy(p).addScaledVector(n, 0.0).addScaledVector(z, side * 0.088);
      frame(0.07, t);
      horn.position.copy(p).addScaledVector(n, 0.19);
    },
  };
}

const cocoonRadius = th => 0.56 * Math.pow(Math.max(Math.sin(th), 0), 0.85);

function cocoonGeometry() {
  const V = 64, U = 64, points = [];
  for (let j = 0; j <= V; j++) {
    const th = Math.PI * (1 - j / V), y = Math.cos(th);
    points.push(new Vector2(cocoonRadius(th) * (1 - 0.075 * Math.exp(-((y / 0.38) ** 2))), y));
  }
  const g = new LatheGeometry(points, U), p = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.012 * Math.sin(x * 5 + 1) * Math.cos(y * 4 + 2) + 0.01 * Math.sin(z * 8 + y * 5 + 1);
    p.setXYZ(i, x * n, y * (1 + 0.012 * Math.sin(x * 4 + 1)), z * n);
  }
  g.computeVertexNormals();
  for (let j = 0; j <= V; j++) { // Weld the lathe seam.
    const b = U * (V + 1) + j, v = new Vector3().fromBufferAttribute(N, j).add(new Vector3().fromBufferAttribute(N, b)).normalize();
    N.setXYZ(j, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

function cocoon(silk) {
  const group = new Group(), rnd = random(77), N = 11000, points = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { // A single filament in looping figure-eights, outer scaffold first.
    const k = i / N, th = 0.1 + 2.94 * (0.5 - 0.5 * Math.cos(i * 0.0213 + Math.sin(i * 0.0031) * 1.5)), ph = i * 0.047 + 0.9 * Math.sin(i * 0.037);
    const l = 1.1 - 0.085 * k + 0.02 * Math.sin(i * 0.013) + rnd() * 0.002, r = cocoonRadius(th) * l;
    points[i * 3] = Math.sin(ph) * r; points[i * 3 + 1] = Math.cos(th) * l; points[i * 3 + 2] = Math.cos(ph) * r;
  }
  const tg = new BufferGeometry();
  tg.setAttribute('position', new BufferAttribute(points, 3));
  const thread = new Line(tg, new LineBasicMaterial({ color: '#fff1d2', transparent: true, depthWrite: false }));
  thread.frustumCulled = false;

  // The shell is revealed by the silk height map itself, so it closes strand by strand.
  const fill = { value: 0 };
  const material = new MeshPhysicalMaterial({
    color: '#f7e6c4', map: silk, bumpMap: silk, bumpScale: 4.2, roughness: 0.66, side: DoubleSide,
    sheen: 0.8, sheenRoughness: 0.4, sheenColor: new Color('#fff0cc').multiplyScalar(0.35),
  });
  material.onBeforeCompile = s => {
    s.uniforms.uFill = fill;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFill;')
      .replace('#include <map_fragment>', `float silkH = texture2D(map, vMapUv).r;
        if (silkH < 1.0 - uFill) discard;
        diffuseColor.rgb *= mix(vec3(0.6, 0.48, 0.31), vec3(1.0), smoothstep(0.1, 0.85, silkH));
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.55;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.12, 0.085, 0.045) * (0.4 + pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0));`);
  };
  const shell = new Mesh(cocoonGeometry(), material);
  shell.receiveShadow = true;

  const hairs = [];
  for (let k = 0; k < 90; k++) { // Loose floss, in a single draw call.
    let th = 0.15 + rnd() * 2.8, ph = rnd() * 6.28, last;
    const dt = (rnd() - 0.5) * 0.06, dp = (rnd() - 0.5) * 0.1, lift = 0.015 + rnd() * 0.05;
    for (let i = 0; i < 22; i++) {
      const l = 1.004 + lift * Math.sin(i / 21 * Math.PI), r = cocoonRadius(th) * l, v = [Math.sin(ph) * r, Math.cos(th) * l, Math.cos(ph) * r];
      if (last) hairs.push(...last, ...v);
      last = v; th = Math.min(3, Math.max(0.12, th + dt * rnd())); ph += dp;
    }
  }
  const fg = new BufferGeometry();
  fg.setAttribute('position', new BufferAttribute(new Float32Array(hairs), 3));
  const floss = new LineSegments(fg, new LineBasicMaterial({ color: '#fff3dc', transparent: true, opacity: 0.22, depthWrite: false }));
  const hole = new Mesh(new CircleGeometry(0.2, 24), new MeshBasicMaterial({ color: '#4a3620' })); // Where the moth leaves.
  hole.position.y = -0.985; hole.rotation.x = Math.PI / 2;
  group.add(thread, shell, floss, hole);
  return {
    object: group,
    update(phase, t) {
      group.visible = phase > 1.2 && phase < 4.95;
      if (!group.visible) return;
      const spun = smooth(1.2, 2.75, phase), away = smooth(3.15, 3.8, phase), gone = smooth(4.5, 4.95, phase);
      tg.setDrawRange(0, Math.floor(spun * N));
      thread.visible = phase < 3.1;
      thread.material.opacity = 0.5 * (1 - smooth(2.7, 3.1, phase));
      fill.value = lerp(0, 1.02, smooth(1.5, 2.8, phase));
      shell.visible = fill.value > 0.02; shell.castShadow = fill.value > 0.6;
      floss.visible = phase > 2.5; floss.material.opacity = 0.22 * smooth(2.5, 3, phase);
      hole.visible = phase > 3.12; hole.scale.setScalar(Math.max(0.01, smooth(3.12, 3.4, phase)));
      const scale = 0.94 * lerp(1, 0.62, away) * (1 - gone);
      const stir = smooth(2.9, 3.05, phase) * (1 - away) * 0.012 * Math.sin(t * 9) * Math.max(0, Math.sin(t * 0.8)) ** 4;
      group.scale.setScalar(Math.max(0.001, scale));
      group.position.set(lerp(0, -0.72, away), 0.0 + 0.53 * scale / 0.94, lerp(0, -0.5, away));
      group.rotation.set(0.08 * Math.sin(t * 0.5) * (phase > 2.8 ? 1 - away : 0), 0.3 - 0.5 * away, Math.PI / 2 - 0.05 + stir, 'YXZ');
    },
  };
}

function wingTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), rnd = random(9);
  const base = g.createLinearGradient(0, 0, 512, 0);
  base.addColorStop(0, '#e2d3b4'); base.addColorStop(0.5, '#ece1ca'); base.addColorStop(1, '#dccbaa');
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (const [x, a, w] of [[180, 0.2, 26], [330, 0.3, 18], [372, 0.22, 10], [440, 0.12, 30]]) {
    g.strokeStyle = `rgba(128,94,56,${a})`; g.lineWidth = w; g.filter = 'blur(5px)';
    g.beginPath(); g.moveTo(x, -10); g.bezierCurveTo(x + 46, 160, x - 26, 330, x + 24, 522); g.stroke();
  }
  g.filter = 'none';
  for (let i = 0; i < 26000; i++) { // Overlapping scales.
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,250,236,.2)' : 'rgba(120,90,55,.1)';
    g.fillRect(rnd() * 512, rnd() * 512, 5, 1.6);
  }
  for (let i = 0; i < 10; i++) {
    const y = 12 + i * 54;
    g.strokeStyle = 'rgba(120,88,52,.42)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(0, 250); g.quadraticCurveTo(150, 250 + (y - 256) * 0.55, 512, y); g.stroke();
    g.strokeStyle = 'rgba(255,248,230,.35)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 252); g.quadraticCurveTo(150, 253 + (y - 256) * 0.55, 512, y + 3); g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function wingGeometry(profile, span) {
  const g = new PlaneGeometry(1, 1, 32, 14), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const s = uv.getX(i), v = uv.getY(i), [front, back] = profile(s);
    p.setXYZ(i, lerp(back, front, v), 0.055 * Math.sin(s * 2.6) - 0.02 * s * (1 - v) + 0.008 * Math.sin(v * 30) * s, s * span);
  }
  g.computeVertexNormals();
  return g;
}

// Shell fur: instanced layers pushed outward, keeping only the strand cores. Dense and cheap.
function furMaterial(length, layers) {
  const m = new MeshStandardMaterial({ roughness: 0.95 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vLayer; varying vec3 vFur;')
      .replace('#include <begin_vertex>', `vLayer = float(gl_InstanceID) / ${(layers - 1).toFixed(1)}; vFur = position;
        vec3 transformed = position + normal * vLayer * ${length.toFixed(3)} + vec3(-0.9, -0.25, 0.0) * vLayer * vLayer * ${(length * 0.8).toFixed(3)};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying float vLayer; varying vec3 vFur;
        float furHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cell = floor(vFur * 95.0); float strand = furHash(cell);
        float core = length(fract(vFur * 95.0) - 0.5);
        if (vLayer > 0.0 && (strand < vLayer * 0.92 || core > 0.62 * (1.15 - vLayer))) discard;
        diffuseColor.rgb = mix(vec3(0.42, 0.33, 0.21), vec3(0.94, 0.87, 0.73), 0.18 + 0.82 * vLayer) * (0.86 + 0.14 * strand);`);
  };
  return m;
}

function moth() {
  const group = new Group(), m = new Group(), LAYERS = 14, body = [];
  // One lathe for head, thorax and abdomen keeps the fur continuous.
  for (let i = 0; i <= 44; i++) {
    const s = i / 44, head = 0.095 * Math.sqrt(Math.max(0, 1 - ((s - 0.92) / 0.08) ** 2)), thorax = 0.17 * Math.exp(-(((s - 0.7) / 0.15) ** 2));
    const abdomen = s < 0.66 ? 0.155 * Math.pow(Math.sin(Math.PI * Math.min(1, (s + 0.01) / 0.82)), 0.7) * (1 - 0.06 * Math.pow(Math.abs(Math.cos(s * 22)), 6)) : 0;
    body.push(new Vector2(i === 0 || i === 44 ? 0 : Math.max(head, thorax, abdomen, 0.02), lerp(-0.72, 0.56, s)));
  }
  const bg = new LatheGeometry(body, 28);
  bg.rotateZ(-Math.PI / 2);
  const fur = new InstancedMesh(bg, furMaterial(0.062, LAYERS), LAYERS), identity = new Matrix4();
  for (let i = 0; i < LAYERS; i++) fur.setMatrixAt(i, identity);
  fur.frustumCulled = false; fur.receiveShadow = true;
  const core = new Mesh(bg, new MeshStandardMaterial({ color: '#a38c66', roughness: 1 })); // Casts one clean shadow.
  core.castShadow = true; core.scale.setScalar(0.98);
  m.add(core, fur);
  const ball = new SphereGeometry(1, 20, 16), eye = new MeshPhysicalMaterial({ color: '#15100c', roughness: 0.2, clearcoat: 1 });
  for (const side of [1, -1]) { const e = new Mesh(ball, eye); e.position.set(0.5, 0.01, 0.09 * side); e.scale.set(0.044, 0.05, 0.034); m.add(e); }

  const material = translucent(new MeshStandardMaterial({ map: wingTexture(), roughness: 0.86, side: DoubleSide }), '#ffe6b8', 0.12);
  const fg = wingGeometry(s => [0.34 + 0.07 * Math.sin(s * 2.2) - 0.05 * s * s, 0.02 - 0.27 * Math.sin(Math.min(1, s / 0.75) * 1.5708) + 0.52 * Math.pow(smooth(0.6, 1.02, s), 1.7)], 1.0);
  const hg = wingGeometry(s => [lerp(0.1, -0.12, s * s), -0.1 - 0.5 * Math.pow(Math.max(0, Math.sin(Math.pow(s, 0.62) * 3.1)), 0.7) - 0.02 * s], 0.74);
  const limb = new MeshStandardMaterial({ color: '#b39a72', roughness: 0.9 }), horn = new MeshStandardMaterial({ color: '#4f3b26', roughness: 0.7 });
  const wings = [];
  for (const side of [1, -1]) {
    const hinge = new Group(), a = new Mesh(fg, material), b = new Mesh(hg, material);
    a.rotation.y = 0.3; b.rotation.y = 0.12; b.position.y = -0.03;
    a.castShadow = b.castShadow = a.receiveShadow = b.receiveShadow = true;
    hinge.add(a, b); hinge.position.set(0.02, 0.075, 0.06 * side);
    wings.push({ hinge, side }); m.add(hinge);
    const curve = new CatmullRomCurve3([new Vector3(0.52, 0.11, 0.04 * side), new Vector3(0.6, 0.27, 0.15 * side), new Vector3(0.6, 0.36, 0.31 * side), new Vector3(0.52, 0.36, 0.46 * side)]);
    m.add(new Mesh(new TubeGeometry(curve, 24, 0.008, 5), horn));
    const teeth = []; // Feathered combs.
    for (let i = 4; i < 70; i++) {
      const p = curve.getPoint(i / 70), l = 0.075 * Math.pow(Math.sin(i / 70 * 3.14), 0.7);
      teeth.push(p.x, p.y, p.z, p.x + l, p.y - l * 0.5, p.z + l * 0.35 * side, p.x, p.y, p.z, p.x - l * 0.55, p.y - l * 0.65, p.z + l * 0.5 * side);
    }
    const tg = new BufferGeometry();
    tg.setAttribute('position', new BufferAttribute(new Float32Array(teeth), 3));
    m.add(new LineSegments(tg, new LineBasicMaterial({ color: '#6b5034' })));
    for (const x of [0.1, 0.22, 0.36]) {
      const leg = new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(x, -0.08, 0.07 * side), new Vector3(x + 0.06, -0.1, 0.24 * side), new Vector3(x + 0.12, -0.25, 0.31 * side)]), 12, 0.016, 6), limb);
      leg.castShadow = true; m.add(leg);
    }
  }
  group.add(m);
  return {
    object: group,
    update(phase, t) {
      group.visible = phase > 3.28 && phase < 4.9;
      if (!group.visible) return;
      const out = smooth(3.28, 3.75, phase), open = smooth(3.55, 3.98, phase), fly = smooth(4.3, 4.9, phase);
      group.scale.setScalar(lerp(0.22, 0.98, out) * (1 - smooth(4.6, 4.9, phase)) + 0.0001);
      group.position.set(lerp(-0.2, 0.12, out) - fly * 0.5, lerp(0.34, 0.33, out) + fly * 1.5, lerp(-0.3, 0.12, out) - fly * 0.8);
      group.rotation.set(0, lerp(-0.2, -0.62, out), 0.06 + fly * 0.35, 'YXZ');
      // Wings leave the cocoon small and crumpled, then expand.
      const rest = 0.05 + 0.05 * Math.sin(t * 1.4) + 0.06 * Math.max(0, Math.sin(t * 0.6)) ** 10 * Math.sin(t * 26);
      const flap = lerp(lerp(0.95, rest, open), 0.25 + 0.6 * Math.sin(t * 30), smooth(0, 0.15, fly));
      for (const { hinge, side } of wings) {
        hinge.rotation.x = -flap * side;
        hinge.scale.set(lerp(0.5, 1, open), lerp(0.4, 1, open), side * lerp(0.22, 1, open));
      }
    },
  };
}

export const createActors = silk => [eggs(), silkworm(), cocoon(silk), moth()];
