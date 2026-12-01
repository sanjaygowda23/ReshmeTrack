import {
  BufferGeometry, CatmullRomCurve3, Group, LatheGeometry, Line, LineBasicMaterial, Vector2, Vector3,
} from 'three';

export function random(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

// Slight waist and organic lumps, so no two sides match.
export function cocoonGeometry(seed, waist) {
  const points = [];
  for (let j = 0; j <= 96; j++) {
    const th = Math.PI * (1 - j / 96), y = Math.cos(th);
    points.push(new Vector2(0.56 * Math.pow(Math.max(Math.sin(th), 0), 0.85) * (1 - waist * Math.exp(-((y / 0.38) ** 2))), y));
  }
  const g = new LatheGeometry(points, 96), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.009 * Math.sin(x * 5 + seed) * Math.cos(y * 4 + seed * 2) + 0.009 * Math.sin(z * 9 + y * 6 + seed);
    p.setXYZ(i, x * n, y * (1 + 0.012 * Math.sin(x * 4 + seed)), z * n);
  }
  g.computeVertexNormals();
  // Weld normals across the lathe seam.
  const N = g.attributes.normal;
  for (let j = 0; j <= 96; j++) {
    const b = 96 * 97 + j;
    const v = new Vector3().fromBufferAttribute(N, j).add(new Vector3().fromBufferAttribute(N, b)).normalize();
    N.setXYZ(j, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

// Loose floss: the fuzzy outer filaments of a real cocoon.
export function floss(seed, color, count) {
  const rnd = random(seed), group = new Group();
  const material = new LineBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false });
  for (let k = 0; k < count; k++) {
    let th = 0.15 + rnd() * 2.8, ph = rnd() * 6.28;
    const points = [], dt = (rnd() - 0.5) * 0.3, dp = (rnd() - 0.5) * 0.4, lift = 1.015 + rnd() * 0.05;
    for (let i = 0; i < 6; i++) {
      const r = 0.56 * Math.pow(Math.max(Math.sin(th), 0), 0.85), l = 1 + (lift - 1) * Math.sin(i / 5 * Math.PI) + 0.002;
      points.push(new Vector3(Math.sin(ph) * r * l, Math.cos(th) * l, Math.cos(ph) * r * l));
      th = Math.min(3, Math.max(0.12, th + dt * rnd())); ph += dp;
    }
    group.add(new Line(new BufferGeometry().setFromPoints(new CatmullRomCurve3(points).getPoints(24)), material));
  }
  return group;
}
