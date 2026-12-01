// Opening reveal, built on the logo: a filament winds a real cocoon, which shrinks into the golden cocoon of
// the mark as the leaf grows around it; then that cocoon opens and the site appears through it.
// index.html decides whether it plays (computers only, once per session, never for reduced motion, data saver or slow
// networks) and paints the first frame. The site loads underneath throughout; nothing waits for this.
import spriteUrl from './assets/reveal.webp';
import { COCOON, LEAF, LOGO } from './logo';

const WEAVE = 560, OPEN_AT = 1100, END = 1990; // Milliseconds.
const FRAMES = 3, FW = 560, FH = 340;          // Sprite: the shell 35%, 65% and fully spun, stacked vertically.
const RX = 26, RY = 17.5, TILT = -0.698;       // The mark's cocoon, in logo units.
// The logo in the visitor's language: Kannada unless they chose English.
let lang = 'kn';
try { if (localStorage.getItem('lang') === 'en') lang = 'en'; } catch { /* Storage blocked. */ }
const STACKED = LOGO[lang].stacked, WORD = STACKED.text || LOGO[lang].text;
const EX = STACKED.symbol[0] + 202, EY = STACKED.symbol[1] + 154;
const root = document.documentElement;
const clamp = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, f) => a + (b - a) * f;
const ease = x => x * x * (3 - 2 * x);
const during = (t, a, b) => ease(clamp((t - a) / (b - a)));

// Heavy work (the 3D scene) waits for this, so that the reveal stays smooth.
let settle;
export const revealed = new Promise(r => { settle = r; });

export function reveal() {
  if (!root.classList.contains('reveal')) { settle(); return; }
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  if (!g) { root.classList.remove('reveal'); settle(); return; }
  const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
  let W, H, big, k, ox, oy, frame = 0, start = 0, offset = 0, t = 0, background;
  const leaf = new Path2D(LEAF), dot = new Path2D(COCOON), word = new Path2D(WORD);
  const finish = () => {
    settle(); root.classList.remove('reveal'); canvas.remove(); cancelAnimationFrame(frame);
    EVENTS.forEach(e => removeEventListener(e, skip)); removeEventListener('resize', size);
  };

  canvas.className = 'reveal-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  let dpr = 1;
  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    big = Math.min(W * 0.86, H * 0.8, 620);                 // Width of the cocoon while it is being wound.
    k = Math.min(W * 0.84 / STACKED.w, H * 0.64 / STACKED.h, 1.06);     // Scale of the finished logo.
    ox = (W - STACKED.w * k) / 2; oy = H * 0.45 - STACKED.h * k / 2;
    background = g.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.7);
    background.addColorStop(0, '#2a7049'); background.addColorStop(0.55, '#1e5c3a'); background.addColorStop(1, '#143f28');
  };
  size();

  // Any touch, key or scroll means "let me in": jump straight to the opening, and play it faster.
  let rate = 1;
  function skip() { if (rate === 1) { offset = Math.max(t, OPEN_AT); start = performance.now(); rate = 3; } }
  EVENTS.forEach(e => addEventListener(e, skip, { passive: true }));
  addEventListener('resize', size);

  const sprite = new Image();
  sprite.src = spriteUrl;
  const usable = () => sprite.complete && sprite.naturalWidth > 0;

  // The filament, as one path wound in figure-eights around the cocoon, in units of its half-size.
  const N = 1200, path = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const a = i * 0.3, v = Math.sin(i * 0.0243 + 0.35 * Math.sin(a * 0.5)) * 0.98, r = Math.sqrt(1 - v * v);
    path[i * 2] = v * (1.04 - 0.05 * i / N); path[i * 2 + 1] = Math.sin(a) * r * (1.1 - 0.12 * i / N);
  }
  // Fibres along the rim of the opening.
  const fibres = Array.from({ length: 100 }, (_, i) => {
    const s = Math.sin(i * 127.1) * 43758.5453, q = s - Math.floor(s);
    return { a: (i + q) / 100 * Math.PI * 2, l: 0.05 + 0.15 * q * q, bend: (q - 0.5) * 1.4, w: 0.6 + q };
  });

  const draw = () => {
    const woven = during(t, 0, WEAVE), into = during(t, 480, 900), open = clamp((t - OPEN_AT) / (END - OPEN_AT));
    // The cocoon tears open in place, then we travel through it. A constant ratio per moment keeps the travel even.
    const tear = 1 - (1 - clamp(open / 0.4)) ** 3, push = Math.sin(clamp((open - 0.06) / 0.94) * Math.PI / 2) ** 1.3;
    const zoom = Math.pow(Math.hypot(W, H) * 0.85 / (RY * k * 0.8), push);
    // Where the mark's cocoon sits on screen; it drifts to the centre as we approach.
    const mx = lerp(ox + EX * k, W / 2, ease(push)), my = lerp(oy + EY * k, H / 2, ease(push));
    const reset = () => g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const inLogo = () => { reset(); g.translate(mx, my); g.scale(k * zoom, k * zoom); g.translate(-EX, -EY); };

    reset();
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    g.fillStyle = background; g.fillRect(0, 0, W, H);

    // Leaf: grows from its base to its tip. Its bite and midrib are part of the kit's own outline.
    const grown = during(t, 520, 980), away = 1 - clamp((push - 0.06) / 0.4);
    if (grown > 0 && away > 0) {
      g.save(); inLogo(); g.globalAlpha = away; g.translate(...STACKED.symbol);
      g.beginPath(); g.arc(40, 216, 275 * grown, 0, Math.PI * 2); g.clip();
      g.fillStyle = '#fff'; g.fill(leaf); g.restore();
    }
    const written = during(t, 700, 1080);
    if (written > 0 && away > 0) {
      g.save(); inLogo(); g.globalAlpha = away * written;
      g.beginPath(); g.rect(0, 250, STACKED.w * written, 200); g.clip();
      g.translate(...STACKED.word); g.scale(STACKED.scale, STACKED.scale); g.fillStyle = '#fff'; g.fill(word); g.restore();
    }

    // The cocoon itself: real silk while it is wound, the mark's gold at rest, silk again as it opens.
    const gold = during(t, 800, 960) * (1 - during(open, 0, 0.22));
    const hx = lerp(big * 0.43, RX * k * 1.02, into) * zoom, hy = lerp(big * 0.43 * 0.565, RY * k * 1.02, into) * zoom;
    const px = into < 1 ? lerp(W / 2, mx, into) : mx, py = into < 1 ? lerp(H * 0.45, my, into) : my, tilt = lerp(-0.06, TILT, into);
    g.save(); reset(); g.translate(px, py); g.rotate(tilt);
    if (usable()) {
      const w = hx / 0.43, h = hy / (0.43 * 0.565) * (FH / FW), p = woven * FRAMES, fade = (1 - gold) * (1 - clamp((push - 0.7) / 0.3));
      for (let i = 0; i < FRAMES; i++) {
        const alpha = ease(clamp(p - i * 0.85)) * fade;
        if (alpha > 0) { g.globalAlpha = alpha; g.drawImage(sprite, 0, i * FH, FW, FH, -w / 2, -h / 2, w, h); }
      }
      g.globalAlpha = 1;
    }
    if (into < 0.7) { // The winding filament, fed from the corner of the screen.
      const n = Math.max(2, Math.floor(woven * N)), x = path[n * 2 - 2] * hx, y = path[n * 2 - 1] * hy;
      g.beginPath(); g.lineWidth = 1; g.strokeStyle = `rgba(255,243,214,${0.5 * (1 - into / 0.7)})`;
      for (let i = Math.max(0, n - 420); i < n; i++) g.lineTo(path[i * 2] * hx, path[i * 2 + 1] * hy);
      g.stroke();
      if (woven < 1) {
        g.beginPath(); g.strokeStyle = 'rgba(255,236,190,.9)'; g.lineWidth = 1.4;
        g.moveTo(W / 2 + 20, -H * 0.42); g.quadraticCurveTo(W * 0.18, -H * 0.07, x, y); g.stroke();
        const glow = g.createRadialGradient(x, y, 0, x, y, 12);
        glow.addColorStop(0, 'rgba(255,240,200,.9)'); glow.addColorStop(1, 'rgba(255,240,200,0)');
        g.fillStyle = glow; g.fillRect(x - 12, y - 12, 24, 24);
      }
    }
    g.restore();
    const solid = usable() ? gold : during(t, 480, 900); // Without the sprite, the gold cocoon carries it alone.
    if (solid > 0) { g.save(); inLogo(); g.globalAlpha = solid * (1 - clamp((push - 0.7) / 0.3)); g.translate(...STACKED.symbol); g.fillStyle = '#D9A23A'; g.fill(dot); g.restore(); }

    if (open > 0) { // Cut a cocoon-shaped window through everything drawn so far.
      const rx = hx * lerp(0.76, 0.98, push) * Math.min(1, 0.25 + tear), ry = hy * lerp(0.7, 0.98, push) * tear;
      g.save(); reset(); g.translate(px, py); g.rotate(TILT);
      g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'source-over';
      if (push < 0.85) { // Torn silk fibres around the edge.
        g.strokeStyle = `rgba(246,222,170,${0.9 * (1 - push / 0.85)})`;
        for (const f of fibres) {
          const c = Math.cos(f.a), s = Math.sin(f.a), l = f.l * Math.min(ry * 1.5, big * 1.2), x = c * rx, y = s * ry;
          g.lineWidth = f.w; g.beginPath(); g.moveTo(x + c * 4, y + s * 4);
          g.quadraticCurveTo(x - c * l * 0.4 - s * l * f.bend, y - s * l * 0.4 + c * l * f.bend, x - c * l, y - s * l); g.stroke();
        }
      }
      g.restore();
    }
  };

  const loop = now => {
    start ||= now;
    t = offset + (now - start) * rate;
    if (t >= END) { finish(); return; }
    draw();
    root.classList.add('reveal-drawn'); // The canvas has taken over from the plain first frame.
    frame = requestAnimationFrame(loop);
  };
  document.body.append(canvas);
  // Give the sprite a moment, but never hold the visitor for it.
  let begun = false;
  const begin = () => {
    if (begun) return;
    begun = true;
    // The safety timer in index.html may already have let the visitor in.
    if (root.classList.contains('reveal')) frame = requestAnimationFrame(loop); else finish();
  };
  sprite.decode().then(begin, begin);
  setTimeout(begin, 250);
  setTimeout(finish, END + 1200); // Background tab or stalled frames.
}
