// Development tool: renders src/assets/reveal.webp, the cocoon 35%, 65% and fully spun, stacked vertically.
// Import it as /scripts/bake-reveal.js from a page on the dev server and call bakeReveal().
import {
  ACESFilmicToneMapping, DirectionalLight, HemisphereLight, PerspectiveCamera, RepeatWrapping, Scene, TextureLoader, WebGLRenderer,
} from 'three';
import silkUrl from '../src/assets/silk.webp';
import { createActors } from '../src/lifecycle';

export async function bakeReveal(W = 560, H = 340) {
  const silk = await new TextureLoader().loadAsync(silkUrl);
  silk.wrapS = RepeatWrapping; silk.anisotropy = 8;
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setPixelRatio(2); renderer.setSize(W, H, false);
  const scene = new Scene(), cocoon = createActors(silk)[2];
  const key = new DirectionalLight('#fff0d6', 3.4), rim = new DirectionalLight('#dcebff', 1.6);
  key.position.set(-3, 4, 3.5); rim.position.set(3, 2, -3);
  scene.add(cocoon.object, key, rim, new HemisphereLight('#fff4e0', '#5d5a3c', 0.9));
  const camera = new PerspectiveCamera(24, W / H, 0.1, 20);
  camera.position.set(0, 0, 4.15);
  const out = document.createElement('canvas');
  out.width = W; out.height = H * 3;
  const g = out.getContext('2d');
  [1.83, 2.1, 3.05].forEach((phase, i) => {
    cocoon.update(phase, 0);
    const [thread, shell, floss] = cocoon.object.children;
    thread.visible = false; shell.visible = true; floss.visible = i > 0;
    cocoon.object.scale.setScalar(1.25);
    cocoon.object.position.set(0, 0, 0);
    cocoon.object.rotation.set(0.5, 0, Math.PI / 2, 'YXZ');
    renderer.render(scene, camera);
    g.drawImage(renderer.domElement, 0, i * H, W, H);
  });
  return out.toDataURL('image/webp', 0.72);
}
