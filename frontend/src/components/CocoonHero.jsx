import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import eggs from '../assets/stage-0.webp';
import worm from '../assets/stage-1.webp';
import spinning from '../assets/stage-2.webp';
import cocoon from '../assets/stage-3.webp';
import moth from '../assets/stage-4.webp';
import { revealed } from '../reveal';

const STILLS = [eggs, worm, spinning, cocoon, moth];
const NAMES = ['eggs', 'worm', 'spinning', 'cocoon', 'moth'];
const COCOON = 3, SECONDS = 7.5;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Skip the 3D download for people who asked for less motion or data, and for low-memory phones.
function prefersStill() {
  const c = navigator.connection;
  return reducedMotion() || c?.saveData || /2g|3g/.test(c?.effectiveType || '') || (navigator.deviceMemory || 8) <= 2;
}

export default function CocoonHero({ t, ready }) {
  const root = useRef(null), canvas = useRef(null), scene = useRef(null);
  const [live, setLive] = useState(false), [stage, setStage] = useState(COCOON);
  const [playing, setPlaying] = useState(() => !reducedMotion() && !navigator.connection?.saveData);

  useEffect(() => {
    if (!ready || prefersStill()) return; // Prices first.
    let cancelled = false, started = false;
    const start = async () => {
      try {
        const { mountLifecycle } = await import('../cocoonScene');
        if (cancelled) return;
        const s = await mountLifecycle(canvas.current, { stage: COCOON, onStage: setStage, onLost: () => setLive(false), onRestored: () => setLive(true) });
        if (cancelled) s.dispose(); else { scene.current = s; setStage(COCOON); setLive(true); }
      } catch { /* No WebGL or failed download: the stills stay. */ }
    };
    // Download only when it is about to be seen, and only once the prices are up and the browser is idle.
    const observer = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || started) return;
      started = true; observer.disconnect();
      const idle = window.requestIdleCallback || (f => setTimeout(f, 400));
      revealed.then(() => idle(() => { if (!cancelled) start(); }, { timeout: 2500 }));
    }, { rootMargin: '120px' });
    observer.observe(root.current);
    return () => { cancelled = true; observer.disconnect(); scene.current?.dispose(); scene.current = null; };
  }, [ready]);

  useEffect(() => { scene.current?.setPlaying(playing); }, [playing, live]);
  useEffect(() => { // Without 3D, step through the stills.
    if (!playing || live) return;
    const timer = setTimeout(() => setStage(s => (s + 1) % 5), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [playing, stage, live]);

  const pick = i => { setPlaying(false); if (live) scene.current.goTo(i); else setStage(i); };
  return <section className="journey" ref={root} aria-label={t.journey}>
    <div className="journey-title"><h2>{t.journey}</h2><p>{t.journeySub}</p></div>
    <div className={'cocoon-stage' + (live ? ' live' : '')} aria-hidden="true">
      <img key={stage} src={STILLS[stage]} width="960" height="640" alt="" />
      <canvas ref={canvas} />
    </div>
    <div className="steps">
      {NAMES.map((n, i) => <button key={n} aria-current={i === stage ? 'step' : undefined} onClick={() => pick(i)}>{t['life_' + n]}</button>)}
      <button className="play" aria-label={playing ? t.pause : t.play} onClick={() => setPlaying(p => !p)}>
        {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}</button>
    </div>
  </section>;
}
