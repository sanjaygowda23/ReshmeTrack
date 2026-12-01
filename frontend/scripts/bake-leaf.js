// Development tool: bakes a mulberry leaf height map (grayscale WebP data URL). Veins are dark grooves.
// Run in a browser page; the result is src/assets/leaf.webp.
function bakeLeaf(S = 768) {
  const hash = (x, y, k) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const cells = (x, y, k) => { // Distance to the nearest cell border: the fine net of veins.
    let a = 9, b = 9; const ix = Math.floor(x), iy = Math.floor(y);
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const cx = ix + i + 0.15 + 0.7 * hash(ix + i, iy + j, k), cy = iy + j + 0.15 + 0.7 * hash(ix + i, iy + j, k + 9);
      const d = Math.hypot(cx - x, cy - y);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return b - a;
  };
  const noise = (x, y, k) => {
    const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy, s = t => t * t * (3 - 2 * t), m = (p, q, f) => p + (q - p) * f;
    return m(m(hash(ix, iy, k), hash(ix + 1, iy, k), s(u)), m(hash(ix, iy + 1, k), hash(ix + 1, iy + 1, k), s(u)), s(v));
  };
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const t = x / S * 2 - 1, s = 1 - y / S, a = Math.abs(t), w = 0.012 * (noise(x / 30, y / 30, 3) - 0.5);
    let vein = 1 - Math.min(1, Math.abs(t + w) / (0.016 + 0.02 * (1 - s)));
    const offset = t > 0 ? 0.03 : 0;
    for (let i = 0; i < 9; i++) { // Secondary veins curve towards the tip.
      const at = 0.02 + offset + i * 0.104 + a * 0.13 + a * a * 0.07;
      vein = Math.max(vein, 1 - Math.min(1, Math.abs(s - at + w) / (0.007 * (1.15 - a * 0.75))));
      const third = Math.abs(((a * 9 + (s - at) * 6 + 0.7 * noise(x / 40, y / 40, 8)) % 1) - 0.5); // Rungs between secondaries.
      if (s > at && s < at + 0.104) vein = Math.max(vein, 0.42 * (1 - Math.min(1, third / 0.035)));
    }
    const px = x / S, py = y / S, net = cells(px * 46, py * 64, 1), fine = cells(px * 120, py * 160, 2);
    let h = 0.5 + 0.24 * Math.min(1, net * 1.9) + 0.1 * Math.min(1, fine * 2) + 0.16 * noise(px * 9, py * 12, 5) - 0.06;
    h = h * (1 - vein) + 0.06 * vein;
    const k = (y * S + x) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.max(0, Math.min(255, h * 255)); img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/webp', 0.7);
}
