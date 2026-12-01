// Development tool: winds overlapping silk threads around the cocoon profile and returns a grayscale
// height map (WebP data URL). Run in a browser page; the result is src/assets/silk.webp.
// Threads are drawn with the surface's own metric, so they do not pinch at the poles.
function bakeSilk(W = 1024, H = 1024, threads = 6500) {
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const height = new Float32Array(W * H).fill(0.25);
  const radius = th => 0.56 * Math.pow(Math.max(Math.sin(th), 0), 0.85);
  const perV = 2.6; // Approximate pole-to-pole surface length.
  for (let k = 0; k < threads; k++) {
    // A silkworm lays silk in looping figure-eights: wander with slowly oscillating heading.
    let th = Math.acos(1 - 2 * rnd()), ph = rnd() * Math.PI * 2;
    let heading = rnd() * Math.PI * 2, t = rnd() * 6;
    const level = 0.25 + 0.75 * (k / threads) * (0.55 + 0.45 * rnd());
    const w = 0.0035 + rnd() * 0.003, steps = 130 + rnd() * 160, ds = 0.0045;
    const swing = (rnd() - 0.5) * 0.04, bend = (rnd() - 0.5) * 0.012;
    for (let i = 0; i < steps; i++) {
      t += 0.03; heading += bend + swing * Math.sin(t);
      th += Math.cos(heading) * ds / perV * Math.PI;
      if (th < 0.02) { th = 0.02; heading = Math.PI - heading; }
      if (th > Math.PI - 0.02) { th = Math.PI - 0.02; heading = Math.PI - heading; }
      const R = Math.max(radius(th), 0.02);
      ph += Math.sin(heading) * ds / R;
      const rx = w / (R * 2 * Math.PI) * W, ry = w / perV * H;
      const cx = ((ph / (2 * Math.PI)) % 1 + 1) % 1 * W, cy = th / Math.PI * H;
      for (let y = Math.max(0, Math.ceil(cy - ry)); y <= Math.min(H - 1, cy + ry); y++) {
        for (let x = Math.ceil(cx - rx); x <= cx + rx; x++) {
          const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
          if (d >= 1) continue;
          const at = y * W + ((x % W) + W) % W, h = level * (0.6 + 0.4 * Math.sqrt(1 - d));
          height[at] = Math.max(height[at] * 0.985, h);
        }
      }
    }
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.min(255, height[i] * 255);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/webp', 0.72);
}
