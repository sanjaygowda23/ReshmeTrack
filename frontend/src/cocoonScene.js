import {
  ACESFilmicToneMapping, CanvasTexture, CatmullRomCurve3, DirectionalLight, DoubleSide, Group, Mesh,
  MeshPhysicalMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene,
  ShadowMaterial, SRGBColorSpace, TextureLoader, TubeGeometry, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import silkUrl from './assets/silk.webp';
import { random } from './cocoonParts';
import { createStages } from './lifecycle';

const leafWidth = s => 0.78 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.62)), 0.8);

function leafTexture(bump) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), rnd = random(11);
  g.fillStyle = bump ? '#777' : '#4d7a35'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const light = rnd() > 0.5, a = 0.03 + rnd() * 0.06;
    g.fillStyle = light ? `rgba(165,200,95,${a})` : `rgba(15,45,20,${a})`;
    g.beginPath(); g.ellipse(rnd() * 512, rnd() * 512, 2 + rnd() * 14, 2 + rnd() * 8, rnd() * 3, 0, 7); g.fill();
  }
  g.lineCap = 'round';
  const vein = (x1, y1, x2, y2, bow, w) => {
    g.strokeStyle = bump ? '#e8e8e8' : 'rgba(176,199,116,.75)'; g.lineWidth = w;
    g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + bow, x2, y2); g.stroke();
  };
  vein(256, 512, 256, 6, 0, 8);
  for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
    const y = 490 - i * 50 - (side > 0 ? 12 : 0), ex = 256 + side * 250, ey = y - 80;
    vein(256, y, ex, ey, 16, 3.5 - i * 0.2);
    for (let j = 1; j < 6; j++) {
      const f = j / 6;
      vein(256 + side * 250 * f, y - 80 * f, 256 + side * (250 * f + 24), y - 80 * f - 42, 5, 1);
    }
  }
  const t = new CanvasTexture(c);
  if (!bump) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function leaf(seed) {
  const g = new PlaneGeometry(1, 1, 48, 160), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const s = uv.getY(i), t = uv.getX(i) * 2 - 1;
    const tooth = 1 + 0.07 * (((s * 22) % 1) - 0.5) * Math.pow(Math.abs(t), 6); // Serrated margin.
    const w = leafWidth(s) * tooth;
    const ripple = 0.035 * Math.sin(s * 17 + seed + t * 2) * t * t;
    p.setXYZ(i, t * w, ripple + 0.1 * Math.abs(t) * w - 0.14 * (s - 0.5) ** 2, (0.5 - s) * 2.9);
  }
  g.computeVertexNormals();
  return g;
}

/** Mounts the lifecycle on a canvas. `still` renders single frames, for baking the fallback images. */
export async function mountLifecycle(canvas, { still = false, stage = 0, onLost, onRestored } = {}) {
  const host = canvas.parentElement;
  const silk = await new TextureLoader().loadAsync(silkUrl);
  silk.wrapS = RepeatWrapping; silk.anisotropy = 8;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: still });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene(), pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.27;
  const key = new DirectionalLight('#ffe9c4', 3.1);
  key.position.set(-3.2, 5, 3); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 12 });
  const rim = new DirectionalLight('#cfe6ff', 1.3);
  rim.position.set(3, 2.5, -4);
  scene.add(key, rim);

  const pile = new Group();
  scene.add(pile);
  const ground = new Mesh(new PlaneGeometry(14, 14), new ShadowMaterial({ opacity: 0.34 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.1; ground.receiveShadow = true;
  scene.add(ground);

  const leafMaterial = new MeshPhysicalMaterial({
    map: leafTexture(false), bumpMap: leafTexture(true), bumpScale: 1.6, roughness: 0.52, side: DoubleSide,
    clearcoat: 0.18, clearcoatRoughness: 0.5,
  });
  const stemMaterial = new MeshPhysicalMaterial({ color: '#7c9150', roughness: 0.6 });
  for (const [x, z, yaw, scale, seed] of [[-0.14, 0, 1.28, 1.16, 1]]) {
    const group = new Group(), blade = new Mesh(leaf(seed), leafMaterial);
    blade.castShadow = blade.receiveShadow = true;
    const stem = new Mesh(new TubeGeometry(new CatmullRomCurve3(
      [new Vector3(0, -0.035, 1.43), new Vector3(0.03, 0.02, 1.7), new Vector3(0.12, 0.03, 2)]), 20, 0.022, 8), stemMaterial);
    stem.castShadow = true;
    group.add(blade, stem);
    group.position.set(x, 0, z); group.rotation.y = yaw; group.scale.setScalar(scale);
    pile.add(group);
  }

  const stages = createStages(silk);
  stages.forEach(x => pile.add(x.group));
  let current = stage, playing = true, clock = 0, last = 0;
  const step = dt => {
    clock += dt;
    stages.forEach((x, i) => {
      const on = i === current;
      if (!on && !x.group.visible) { x.age = 0; return; }
      x.age += dt;
      x.update?.(clock, x.age);
      x.show(still ? +on : Math.min(1, Math.max(0, x.level + (on ? 1 : -1) * dt / 1.3)));
    });
  };
  stages[current].show(1);

  const camera = new PerspectiveCamera(28, 1, 0.1, 40);
  let yaw = 0, targetYaw = 0, pitch = 0, targetPitch = 0, frame = 0, visible = true, lost = false;
  const render = () => {
    yaw += (targetYaw - yaw) * 0.05; pitch += (targetPitch - pitch) * 0.05;
    pile.rotation.y = -0.1 + yaw + (still ? 0 : Math.sin(clock * 0.25) * 0.2);
    camera.position.set(0, 2.75 + pitch, 5.3).multiplyScalar(camera.userData.distance || 1);
    camera.lookAt(0, 0.2, 0);
    renderer.render(scene, camera);
  };
  const settled = () => stages.every((x, i) => i === current ? x.level === 1 : !x.group.visible);
  const loop = time => {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.5, Math.max(0, (time - last) / 1000));
    last = time;
    // Paused: finish any dissolve in progress, then hold still.
    if (playing || !settled()) { step(dt); render(); }
  };
  const sync = () => {
    cancelAnimationFrame(frame); frame = 0;
    if (!still && visible && !document.hidden && !lost) { last = performance.now(); frame = requestAnimationFrame(loop); }
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(still ? 2 : Math.min(devicePixelRatio, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.userData.distance = Math.max(1, 1.36 / camera.aspect); // Keep the pile in frame on narrow screens.
    camera.updateProjectionMatrix();
    render();
  };
  const move = e => {
    if (e.pointerType === 'touch') return;
    targetYaw = (e.clientX / innerWidth - 0.5) * 0.5; targetPitch = (e.clientY / innerHeight - 0.5) * 0.7;
  };
  const lose = e => { e.preventDefault(); lost = true; onLost?.(); sync(); };
  const restore = () => { lost = false; onRestored?.(); sync(); };
  const observer = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); });
  const sizes = new ResizeObserver(resize);
  observer.observe(host); sizes.observe(host);
  addEventListener('pointermove', move, { passive: true });
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  step(0); resize(); sync();

  return {
    setStage(i) {
      current = i;
      if (still) { step(0); stages[i].group.visible = true; stages[i].age = 4.4; step(0.6); render(); }
    },
    setPlaying(on) { playing = on; },
    dispose() {
      cancelAnimationFrame(frame); observer.disconnect(); sizes.disconnect();
      removeEventListener('pointermove', move);
      document.removeEventListener('visibilitychange', sync);
      canvas.removeEventListener('webglcontextlost', lose);
      canvas.removeEventListener('webglcontextrestored', restore);
      scene.traverse(o => {
        o.geometry?.dispose();
        if (o.material) { o.material.map?.dispose(); o.material.bumpMap?.dispose(); o.material.dispose(); }
      });
      key.shadow.map?.dispose(); env.dispose(); pmrem.dispose(); renderer.dispose();
    },
  };
}
