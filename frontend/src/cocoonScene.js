import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, CatmullRomCurve3, DirectionalLight, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping, Scene, ShadowMaterial,
  TextureLoader, TubeGeometry, Vector3, WebGLRenderer,
} from 'three';
import leafUrl from './assets/leaf.webp';
import silkUrl from './assets/silk.webp';
import { createActors, lerp, smooth } from './lifecycle';

const HOLD = 4.2, TRAVEL = 4.2; // Seconds resting on a stage, then transforming into the next.

// Photographic softboxes instead of a generic room: one large window, a warm fill and a thin rim strip.
function studio() {
  const scene = new Scene(), box = new BoxGeometry(1, 1, 1);
  const panel = (color, power, position, scale) => {
    const m = new MeshBasicMaterial({ color });
    m.color.multiplyScalar(power);
    const mesh = new Mesh(box, m);
    mesh.position.set(...position); mesh.scale.set(...scale); mesh.lookAt(0, 0, 0); scene.add(mesh);
  };
  const room = new Mesh(box, new MeshBasicMaterial({ color: '#31483c', side: BackSide }));
  room.scale.setScalar(24); scene.add(room);
  panel('#fff4e0', 9, [-6, 6, 4], [6, 5, 0.1]);
  panel('#ffe2b0', 2.2, [7, 2, 4], [3, 5, 0.1]);
  panel('#dcecff', 7, [3, 4, -8], [7, 1.2, 0.1]);
  panel('#5f7d4c', 0.6, [0, -6, 0], [12, 12, 0.1]);
  return scene;
}

function leaf(map) {
  const width = s => 0.82 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.6)), 0.8);
  const g = new PlaneGeometry(1, 1, 36, 210), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const s = uv.getY(i), t = uv.getX(i) * 2 - 1, a = Math.abs(t), f = (s * 21) % 1;
    const w = width(s) * (1 + 0.07 * ((f < 0.78 ? f / 0.78 : (1 - f) / 0.22) - 0.5) * Math.pow(a, 8)); // Serrated margin.
    const ripple = 0.05 * Math.sin(s * 15 + 1 + t * 2) * t * t;
    p.setXYZ(i, t * w, ripple + 0.11 * a * w - 0.2 * (s - 0.45) ** 2 - 0.012 * Math.exp(-((t / 0.05) ** 2)), (0.5 - s) * 2.9);
  }
  g.computeVertexNormals();
  const material = new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 3, roughness: 0.5, side: DoubleSide });
  material.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `float h = texture2D(map, vMapUv).r;
        float edge = pow(abs(vMapUv.x * 2.0 - 1.0), 5.0);
        vec3 blade = mix(vec3(0.028, 0.1, 0.018), vec3(0.1, 0.245, 0.035), smoothstep(0.3, 0.9, h));
        blade = mix(blade, vec3(0.2, 0.3, 0.05), 0.35 * edge + 0.25 * smoothstep(0.25, 0.0, vMapUv.y));
        diffuseColor.rgb = mix(vec3(0.33, 0.43, 0.14), blade, smoothstep(0.08, 0.4, h));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + 0.22 * smoothstep(0.4, 0.1, h) + 0.1 * (1.0 - h);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.2, 0.26, 0.05) * (0.4 + edge);`); // Light through the blade.
  };
  const blade = new Mesh(g, material);
  const stem = new Mesh(new TubeGeometry(new CatmullRomCurve3(
    [new Vector3(0, -0.07, 1.42), new Vector3(0.01, -0.04, 1.54), new Vector3(0.06, 0.0, 1.68)]), 16, 0.024, 8),
  new MeshStandardMaterial({ color: '#8a9a52', roughness: 0.6 }));
  blade.castShadow = blade.receiveShadow = stem.castShadow = true;
  const group = new Group();
  group.add(blade, stem);
  group.position.set(-0.14, 0.02, 0); group.rotation.y = 1.28; group.scale.setScalar(1.08);
  return group;
}

/** Mounts the life cycle on a canvas. `still` draws single frames, for baking the fallback images. */
export async function mountLifecycle(canvas, { still = false, stage = 0, onStage, onLost, onRestored } = {}) {
  const host = canvas.parentElement, loader = new TextureLoader();
  const [silk, leafMap] = await Promise.all([loader.loadAsync(silkUrl), loader.loadAsync(leafUrl)]);
  silk.wrapS = RepeatWrapping; silk.anisotropy = leafMap.anisotropy = 4;
  const phone = !still && matchMedia('(pointer: coarse)').matches;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: still, powerPreference: 'low-power' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene(), pmrem = new PMREMGenerator(renderer), set = studio(), env = pmrem.fromScene(set, 0.03);
  set.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.environment = env.texture;
  scene.environmentIntensity = 0.5;
  const key = new DirectionalLight('#fff0d6', 2.3), rim = new DirectionalLight('#dcebff', 0.9);
  key.position.set(-3.2, 5, 2.6); rim.position.set(3, 2.5, -4);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(phone ? 512 : 1024); key.shadow.radius = 4; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 12 });
  scene.add(key, rim);

  const world = new Group(), actors = createActors(silk);
  world.add(leaf(leafMap), ...actors.map(a => a.object));
  const ground = new Mesh(new PlaneGeometry(14, 14), new ShadowMaterial({ opacity: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.14; ground.receiveShadow = true;
  scene.add(world, ground);

  const camera = new PerspectiveCamera(27, 1, 0.1, 40);
  let phase = stage, from = stage, to = null, held = 0, travel = 0, duration = 1;
  let playing = true, clock = 2, last = 0, frame = 0, visible = true, lost = false, shown = stage;
  let yaw = 0, targetYaw = 0, pitch = 0, targetPitch = 0, dpr = 1, slow = 0, frames = 0, distance = 1, dirty = true;

  const advance = dt => {
    if (to !== null) { // Transforming.
      travel = Math.min(1, travel + dt / duration);
      phase = lerp(from, to, travel < 0.5 ? 2 * travel * travel : 1 - 2 * (1 - travel) ** 2);
      if (travel === 1) { phase = to % 5; to = null; held = 0; }
    } else if (playing && (held += dt) > HOLD) { from = phase; to = Math.floor(phase) + 1; travel = 0; duration = TRAVEL; }
    const now = Math.round(phase) % 5;
    if (now !== shown) { shown = now; onStage?.(now); }
  };
  const render = () => {
    for (const a of actors) a.update(phase, clock);
    yaw += (targetYaw - yaw) * 0.06; pitch += (targetPitch - pitch) * 0.06;
    world.rotation.y = -0.1 + yaw + (still ? 0 : Math.sin(clock * 0.22) * 0.16);
    const close = smooth(0.1, 0.45, phase) * (1 - smooth(0.6, 1, phase)); // Lean in for the hatching.
    camera.position.set(0, 2.5 + pitch, 5.3).multiplyScalar(distance * lerp(1, 0.9, close));
    camera.lookAt(0, 0.24, 0);
    renderer.render(scene, camera);
    dirty = false;
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    distance = Math.max(0.94, 1.42 / camera.aspect);
    camera.updateProjectionMatrix();
    render();
  };
  const loop = time => {
    frame = requestAnimationFrame(loop);
    if (phone && time - last < 30) return; // 30 fps on phones: cooler, and kinder to the battery.
    const ms = time - last, dt = Math.min(0.1, Math.max(0, ms / 1000));
    last = time;
    if (playing || to !== null) {
      clock += dt; advance(dt); render();
      // If frames run late, lower the resolution rather than stutter.
      if (ms > (phone ? 45 : 24)) slow++;
      if (++frames === 45) { if (slow > 22 && dpr > 0.8) { dpr = Math.max(0.8, dpr * 0.8); resize(); } frames = slow = 0; }
    } else if (dirty || Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch) > 0.004) render();
  };
  const sync = () => {
    cancelAnimationFrame(frame); frame = 0;
    if (!still && visible && !document.hidden && !lost) { last = performance.now(); frames = slow = 0; frame = requestAnimationFrame(loop); }
  };
  const move = e => {
    if (e.pointerType === 'touch' || !playing) return;
    targetYaw = (e.clientX / innerWidth - 0.5) * 0.5; targetPitch = (e.clientY / innerHeight - 0.5) * 0.5;
  };
  const lose = e => { e.preventDefault(); lost = true; onLost?.(); sync(); };
  const restore = () => { lost = false; dirty = true; onRestored?.(); sync(); };
  const observer = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); });
  const sizes = new ResizeObserver(resize);
  observer.observe(host); sizes.observe(host);
  addEventListener('pointermove', move, { passive: true });
  document.addEventListener('visibilitychange', sync);
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  dpr = still ? 2 : Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
  // Compile every material up front, so no transformation stutters on first view.
  for (const p of [0.2, 1, 2, 3, 4]) { for (const a of actors) a.update(p, clock); renderer.compile(scene, camera); }
  resize(); sync();

  return {
    stats: () => ({ ...renderer.info.render, dpr, phase, textures: renderer.info.memory.textures, programs: renderer.info.programs.length }),
    goTo(i) {
      from = phase; to = i; travel = 0;
      if (i === 0 && phase > 4) to = 5;
      if (from === to) { to = null; held = 0; return; }
      duration = Math.min(4, 1.4 + Math.abs(to - from) * 0.9);
    },
    setPhase(p) { phase = p; render(); },
    setPlaying(on) { playing = on; held = 0; },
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
