// Development tool: draws the app icons from the kit's vector paths, with the gold cocoon the kit's PNGs lost.
// Import from a page on the dev server; bakeIcons() returns { file name: PNG data URL } for public/.
import { COCOON, LEAF } from '../src/logo';

export function bakeIcons() {
  const draw = (size, scale, radius) => {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = size;
    g.fillStyle = '#1E5C3A'; g.beginPath(); g.roundRect(0, 0, size, size, size * radius); g.fill();
    // The mark spans 40-225 by 32-216 in the kit's units: centre it exactly.
    g.translate(size / 2, size / 2); g.scale(size * scale / 185, size * scale / 185); g.translate(-132.5, -124);
    g.fillStyle = '#fff'; g.fill(new Path2D(LEAF));
    g.fillStyle = '#D9A23A'; g.fill(new Path2D(COCOON));
    return c.toDataURL('image/png');
  };
  return { 'apple-touch-icon.png': draw(180, 0.64, 0), 'icon-192.png': draw(192, 0.66, 0.22), 'icon-512.png': draw(512, 0.66, 0.22), 'maskable-512.png': draw(512, 0.52, 0) };
}
