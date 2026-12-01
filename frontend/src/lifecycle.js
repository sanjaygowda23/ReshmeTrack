import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, Group, InstancedMesh, Line,
  LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshPhysicalMaterial, PlaneGeometry, Quaternion, SphereGeometry,
  SRGBColorSpace, TubeGeometry, Vector3,
} from 'three';
import { cocoonGeometry, floss, random } from './cocoonParts';

const physical = options => new MeshPhysicalMaterial({ roughness: 0.6, ...options });
const lerp = (a, b, f) => a + (b - a) * f;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 1. Eggs: flattened, slightly dimpled discs laid in a loose cluster.
function eggs() {
  const rnd = random(21), spots = [];
  for (let tries = 0; spots.length < 74 && tries < 6000; tries++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.86, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r * 0.62;
    if (spots.every(s => Math.hypot(s[0] - x, s[1] - z) > 0.125)) spots.push([x, z]);
  }
  const g = new SphereGeometry(0.068, 32, 20), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / 0.068;
    p.setY(i, p.getY(i) * (0.52 + 0.14 * d * d));
  }
  g.computeVertexNormals();
  const mesh = new InstancedMesh(g, physical({ color: '#ffffff', roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.3 }), spots.length);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  spots.forEach(([x, z], i) => {
    const s = 0.88 + rnd() * 0.22;
    q.setFromAxisAngle(up, rnd() * 6);
    mesh.setMatrixAt(i, m.compose(new Vector3(x, 0.075, z), q, new Vector3(s, s, s * 1.12)));
    mesh.setColorAt(i, new Color().lerpColors(new Color('#f7e7b8'), new Color('#b99b6a'), rnd() ** 2 * 0.8));
  });
  const group = new Group();
  group.add(mesh);
  group.position.y = -0.005;
  return { group };
}

// 2. Silkworm: segmented body that breathes, ripples and lifts its head to feed.
function silkworm() {
  const R = 132, S = 36, group = new Group();
  const position = new Float32Array((R + 1) * (S + 1) * 3), color = new Float32Array(position.length), index = [];
  const radiusAt = s => {
    const body = 0.2 * Math.pow(Math.min(1, s / 0.07), 0.5) * Math.pow(Math.min(1, (1 - s) / 0.05), 0.5) * lerp(0.9, 1, Math.sin(s * 3));
    const thorax = 1 + 0.13 * Math.exp(-(((s - 0.8) / 0.07) ** 2)) - 0.24 * smooth(0.87, 1, s);
    return body * thorax * (1 - 0.085 * Math.pow(Math.abs(Math.cos(s * 12 * Math.PI)), 5));
  };
  const cream = new Color('#fff0cf'), shade = new Color('#d0b98a'), tan = new Color('#8a6a45'), dark = new Color('#4b3826'), c = new Color();
  for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
    const s = i / R, a = j / S * 6.2832, side = Math.abs(Math.sin(a)), up = Math.cos(a);
    const crease = Math.pow(Math.abs(Math.cos(s * 12 * Math.PI)), 8);
    c.copy(cream).lerp(shade, crease * 0.45);
    if (s > 0.955) c.copy(tan).lerp(dark, 0.25 + 0.3 * Math.max(0, up));
    const seg = ((s * 12) % 1) - 0.5;
    // Spiracles along the flank, eyespots on the thorax and crescents on the back.
    if (s > 0.1 && s < 0.86 && side > 0.9 && Math.hypot(seg * 0.2, up + 0.12) < 0.06) c.copy(dark);
    if (Math.hypot((s - 0.8) * 2.6, (Math.abs(a > 3.1416 ? a - 6.2832 : a) - 0.62) * 0.22) < 0.05) c.lerp(dark, 0.75);
    if (Math.hypot((s - 0.54) * 2.6, (Math.abs(a > 3.1416 ? a - 6.2832 : a) - 0.6) * 0.22) < 0.038) c.lerp(tan, 0.7);
    c.toArray(color, (i * (S + 1) + j) * 3);
    if (i < R && j < S) {
      const k = i * (S + 1) + j, n = k + S + 1;
      index.push(k, k + 1, n, n, k + 1, n + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('color', new BufferAttribute(color, 3));
  g.setIndex(index);
  const body = new Mesh(g, physical({
    vertexColors: true, roughness: 0.5, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new Color('#fff1d6').multiplyScalar(0.5),
  }));
  body.frustumCulled = false;
  const legMaterial = physical({ color: '#d9cfb4' }), clawMaterial = physical({ color: '#7d5b38', roughness: 0.4 });
  const legs = [];
  for (const s of [0.1, 0.36, 0.44, 0.53, 0.61, 0.8, 0.85, 0.9]) for (const side of [-1, 1]) {
    const thin = s > 0.75, leg = new Mesh(new SphereGeometry(1, 14, 12), thin ? clawMaterial : legMaterial);
    leg.scale.set(thin ? 0.022 : 0.05, thin ? 0.062 : 0.085, thin ? 0.022 : 0.05);
    legs.push({ leg, s, side }); group.add(leg);
  }
  const horn = new Mesh(new SphereGeometry(1, 12, 10), legMaterial);
  horn.scale.set(0.02, 0.07, 0.02);
  group.add(body, horn);

  const center = (s, t, out) => {
    const lift = smooth(0.66, 1, s), feed = Math.sin(t * 1.5);
    return out.set((s - 0.5) * 2.35 - 0.16 * lift, 0.25 + 0.016 * Math.sin(s * 15 - t * 2.4) + lift * (0.36 + 0.07 * feed) - 0.32 * smooth(0.9, 1, s) * lift * (0.7 - 0.25 * feed),
      0.13 * Math.sin(s * 4.6 + 0.4) + 0.06 * lift * Math.sin(t * 0.8));
  };
  const p = new Vector3(), a = new Vector3(), b = new Vector3(), n = new Vector3(), z = new Vector3();
  const frame = (s, t) => {
    center(s, t, p); center(Math.max(0, s - 0.01), t, a); center(Math.min(1, s + 0.01), t, b);
    b.sub(a).normalize(); z.crossVectors(b, n.set(0, 1, 0)).normalize(); n.crossVectors(z, b).normalize();
  };
  const update = t => {
    for (let i = 0; i <= R; i++) {
      const s = i / R, r = radiusAt(s) * (1 + 0.018 * Math.sin(s * 15 - t * 2.4));
      frame(s, t);
      for (let j = 0; j <= S; j++) {
        const w = j / S * 6.2832, up = Math.cos(w) * r * (Math.cos(w) < 0 ? 0.82 : 1), out = Math.sin(w) * r, k = (i * (S + 1) + j) * 3;
        position[k] = p.x + n.x * up + z.x * out; position[k + 1] = p.y + n.y * up + z.y * out; position[k + 2] = p.z + n.z * up + z.z * out;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    const N = g.attributes.normal; // Weld the seam under the belly and along the back.
    for (let i = 0; i <= R; i++) {
      const j0 = i * (S + 1), j1 = j0 + S;
      a.fromBufferAttribute(N, j0).add(b.fromBufferAttribute(N, j1)).normalize();
      N.setXYZ(j0, a.x, a.y, a.z); N.setXYZ(j1, a.x, a.y, a.z);
    }
    for (const { leg, s, side } of legs) {
      frame(s, t);
      leg.position.copy(p).addScaledVector(n, -radiusAt(s) * 0.86).addScaledVector(z, side * radiusAt(s) * 0.45);
      leg.rotation.x = side * 0.25;
    }
    frame(0.075, t);
    horn.position.copy(p).addScaledVector(n, 0.2); horn.rotation.z = 0.6;
  };
  update(0);
  return { group, update };
}

function silkMaterial(silk, color) {
  const m = physical({
    color, map: silk, bumpMap: silk, bumpScale: 3.8, roughness: 0.62,
    sheen: 1, sheenRoughness: 0.35, sheenColor: new Color('#fff2d2').multiplyScalar(0.4),
  });
  // Crevices in the height map become warm cream rather than gray.
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>',
      'float silkH = texture2D(map, vMapUv).r; diffuseColor.rgb *= mix(vec3(0.66,0.55,0.38), vec3(1.0), smoothstep(0.1, 0.85, silkH));');
  };
  return m;
}

// 3. Spinning: one continuous filament winds around the worm while the shell gathers.
function spinning(silk) {
  const group = new Group(), tilt = new Group(), points = [], rnd = random(77);
  for (let i = 0; i < 15000; i++) {
    const k = i / 15000, th = 0.1 + 2.94 * (0.5 - 0.5 * Math.cos(i * 0.0213 + Math.sin(i * 0.0031) * 1.5)), ph = i * 0.047 + 0.9 * Math.sin(i * 0.037);
    const l = 1.1 - 0.085 * k + 0.02 * Math.sin(i * 0.013) + rnd() * 0.002, r = 0.56 * Math.pow(Math.sin(th), 0.85) * l;
    points.push(Math.sin(ph) * r, Math.cos(th) * l, Math.cos(ph) * r);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  const thread = new Line(g, new LineBasicMaterial({ color: '#fff0cc', transparent: true, opacity: 0.5, depthWrite: false }));
  thread.frustumCulled = false;
  const shell = new Mesh(cocoonGeometry(3, 0.06), silkMaterial(silk, '#ffe9bd'));
  shell.scale.setScalar(0.98);
  shell.userData.fade = 0;
  shell.userData.blend = true;
  const worm = silkworm();
  worm.group.scale.setScalar(0.62);
  worm.group.rotation.z = -Math.PI / 2;
  worm.group.position.x = -0.15;
  tilt.add(thread, shell, worm.group);
  tilt.rotation.set(0, 0.3, Math.PI / 2 - 0.05, 'YXZ');
  tilt.position.y = 0.55; tilt.scale.setScalar(0.92);
  group.add(tilt);
  return {
    group,
    update(t, age) {
      const f = Math.min(1, age / 6.5);
      g.setDrawRange(0, Math.floor(lerp(1200, 15000, f)));
      shell.userData.fade = smooth(0.3, 1, f) * 0.95;
      worm.group.userData.fade = 1 - smooth(0.65, 0.95, f);
      worm.update(t * 1.7);
    },
  };
}

function cocoonMesh(silk, scale, color) {
  const group = new Group(), body = new Mesh(cocoonGeometry(1, 0.07), silkMaterial(silk, color));
  group.add(body, floss(5, '#fff3dc', 70));
  group.rotation.set(0, 0.3, Math.PI / 2 - 0.05, 'YXZ');
  group.scale.setScalar(scale);
  return group;
}

// 4. Cocoon: finished, still.
function cocoon(silk) {
  const group = new Group(), c = cocoonMesh(silk, 0.94, '#ffe9bd');
  c.position.y = 0.55;
  group.add(c);
  return { group, update(t) { c.children.forEach(x => { x.rotation.y = 0.12 * Math.sin(t * 0.5); }); } };
}

function wingTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), rnd = random(9);
  g.fillStyle = '#efe5d0'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    g.strokeStyle = rnd() > 0.5 ? 'rgba(255,252,240,.35)' : 'rgba(150,120,80,.13)';
    const x = rnd() * 512, y = rnd() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 7, y + rnd() * 5 - 2); g.stroke();
  }
  g.lineWidth = 12; // Faint transverse bands.
  for (const [x, a] of [[190, 0.3], [330, 0.45], [400, 0.2]]) {
    g.strokeStyle = `rgba(140,104,62,${a})`; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 50, 160, x - 20, 330, x + 24, 512); g.stroke();
  }
  g.strokeStyle = 'rgba(128,92,50,.8)';
  for (let i = 0; i < 9; i++) {
    g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, 240); g.quadraticCurveTo(180, 235 + (i - 4) * 28, 512, 20 + i * 60); g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function wing(profile, span, material) {
  const g = new PlaneGeometry(1, 1, 48, 24), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const s = uv.getX(i), v = uv.getY(i), [front, back] = profile(s);
    const x = lerp(back, front, v);
    p.setXYZ(i, x, 0.1 * Math.sin(s * 2.4) + 0.014 * Math.sin(v * 26) * s, s * span);
  }
  g.computeVertexNormals();
  return new Mesh(g, material);
}

// Fur: fine segments combed backward from an ellipsoid.
function fur(count, scale, length, seed, color) {
  const rnd = random(seed), points = [];
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - u * u);
    const n = [u * scale[0], r * Math.cos(a) * scale[1], r * Math.sin(a) * scale[2]], l = length * (0.5 + rnd());
    points.push(...n, n[0] - l * 0.8, n[1] * (1 + l * 2.3) + (rnd() - 0.5) * 0.02, n[2] * (1 + l * 2.3));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  return new LineSegments(g, new LineBasicMaterial({ color, transparent: true, opacity: 0.5 }));
}

// 5. Moth: cream wings, furry body, feathered antennae.
function moth(silk) {
  const group = new Group(), m = new Group();
  const bodyMaterial = physical({ color: '#e9dcc0', roughness: 0.9, sheen: 1, sheenColor: new Color('#fff2d8'), sheenRoughness: 0.6 });
  const eyeMaterial = physical({ color: '#16110d', roughness: 0.15, clearcoat: 1 });
  const blob = (x, y, z, sx, sy, sz, material = bodyMaterial) => {
    const b = new Mesh(new SphereGeometry(1, 32, 24), material);
    b.position.set(x, y, z); b.scale.set(sx, sy, sz); m.add(b);
  };
  blob(0.2, 0, 0, 0.26, 0.17, 0.18); blob(0.48, 0.0, 0, 0.11, 0.11, 0.12);
  for (let i = 0; i < 7; i++) blob(-0.06 - i * 0.1, -0.015 - i * 0.008, 0, 0.1, 0.165 - i * 0.011, 0.175 - i * 0.011);
  blob(0.53, 0.025, 0.085, 0.042, 0.048, 0.04, eyeMaterial); blob(0.53, 0.025, -0.085, 0.042, 0.048, 0.04, eyeMaterial);
  const f1 = fur(2600, [0.26, 0.17, 0.18], 0.1, 3, '#fff6e2'), f2 = fur(1800, [0.42, 0.14, 0.15], 0.06, 4, '#f4e7cb'), f3 = fur(700, [0.11, 0.11, 0.12], 0.06, 6, '#fff6e2');
  f1.position.x = 0.2; f2.position.set(-0.36, -0.03, 0); f3.position.x = 0.48;
  m.add(f1, f2, f3);

  const wingMaterial = physical({ map: wingTexture(), roughness: 0.8, side: DoubleSide, sheen: 0.25, sheenColor: new Color('#fff3da'), sheenRoughness: 0.5 });
  const fore = s => [0.36 + 0.2 * smooth(0, 0.8, s) - 0.2 * Math.pow(s, 9),
    0.02 - 0.36 * Math.sin(Math.min(1, s * 1.15) * 1.5708) + 0.5 * Math.pow(s, 10)];
  const hind = s => [lerp(0.08, -0.2, s) - 0.1 * Math.pow(s, 6), -0.2 - 0.66 * Math.sin(Math.pow(s, 0.7) * 2.7) - 0.12 * s];
  const wings = [];
  for (const side of [1, -1]) {
    const hinge = new Group();
    const a = wing(fore, 1.2, wingMaterial), b = wing(hind, 0.84, wingMaterial);
    a.rotation.y = 0.16; b.position.y = -0.035; b.rotation.y = -0.1;
    hinge.add(a, b);
    hinge.scale.z = side; hinge.position.set(0, 0.07, 0.07 * side);
    wings.push({ hinge, side }); m.add(hinge);
    // Antenna: a curved spine with comb teeth.
    const curve = new CatmullRomCurve3([new Vector3(0.55, 0.08, 0.05 * side), new Vector3(0.68, 0.22, 0.16 * side), new Vector3(0.76, 0.27, 0.34 * side), new Vector3(0.75, 0.22, 0.5 * side)]);
    const antenna = new Mesh(new TubeGeometry(curve, 30, 0.009, 6), physical({ color: '#6b5336' })), teeth = [];
    for (let i = 4; i < 46; i++) {
      const p = curve.getPoint(i / 46), l = 0.085 * Math.sin(i / 46 * 3.14);
      teeth.push(p.x, p.y, p.z, p.x + l, p.y - l * 0.4, p.z + l * 0.3 * side, p.x, p.y, p.z, p.x - l * 0.7, p.y - l * 0.5, p.z + l * 0.5 * side);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(teeth), 3));
    m.add(antenna, new LineSegments(g, new LineBasicMaterial({ color: '#8a6c48', transparent: true, opacity: 0.9 })));
    for (const x of [0.1, 0.24, 0.38]) {
      m.add(new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(x, -0.1, 0.08 * side), new Vector3(x + 0.05, -0.1, 0.26 * side), new Vector3(x + 0.1, -0.27, 0.34 * side)]), 14, 0.018, 8), bodyMaterial));
    }
  }
  m.position.set(0.02, 0.36, 0.05); m.rotation.set(0, -1.0, 0.1, 'YXZ');
  group.add(m);
  return {
    group,
    update(t) {
      const flap = 0.04 + 0.09 * Math.sin(t * 1.6) + 0.05 * Math.max(0, Math.sin(t * 0.7)) ** 8 * Math.sin(t * 24);
      for (const { hinge, side } of wings) hinge.rotation.x = -flap * side;
    },
  };
}

/** Builds the five stages. Each has a group and an optional update(time, age) in seconds. */
export function createStages(silk) {
  const stages = [eggs(), silkworm(), spinning(silk), cocoon(silk), moth(silk)];
  for (const stage of stages) {
    stage.parts = [];
    stage.group.traverse(o => {
      if (!o.material) return;
      // A material of its own, so each part can dissolve independently.
      const compile = o.material.onBeforeCompile;
      o.material = o.material.clone();
      o.material.onBeforeCompile = compile;
      if (o.isMesh) { o.receiveShadow = true; if (o.userData.blend) o.material.transparent = true; else o.material.alphaHash = true; }
      stage.parts.push({ o, opacity: o.material.opacity });
    });
    stage.level = 0; stage.age = 0;
    stage.show = level => {
      stage.level = level;
      stage.group.visible = level > 0.005;
      for (const { o, opacity } of stage.parts) {
        const fade = (o.userData.fade ?? 1) * (o.parent?.userData.fade ?? 1), a = opacity * level * fade;
        o.material.opacity = a; o.visible = a > 0.005;
        o.castShadow = !!o.isMesh && a > 0.5;
      }
    };
    stage.show(0);
  }
  return stages;
}
