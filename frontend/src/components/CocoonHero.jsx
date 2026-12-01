import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import eggs from '../assets/stage-0.webp';
import worm from '../assets/stage-1.webp';
import spinning from '../assets/stage-2.webp';
import cocoon from '../assets/stage-3.webp';
import moth from '../assets/stage-4.webp';

const STILLS = [eggs, worm, spinning, cocoon, moth];
const NAMES = ['eggs', 'worm', 'spinning', 'cocoon', 'moth'];
const COCOON = 3, SECONDS = 7.5;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Skip the 3D download for people who asked for less motion or data, and for low-memory phones.
function prefersStill() {
  const c = navigator.connection;
  return reducedMotion() || c?.saveData || /2g|3g/.test(c?.effectiveType || '') || (navigator.deviceMemory || 8) <= 2;
}

export default function CocoonHero({ t }) {
  const canvas = useRef(null), scene = useRef(null);
  const [live, setLive] = useState(false), [stage, setStage] = useState(COCOON);
  const [playing, setPlaying] = useState(() => !reducedMotion() && !navigator.connection?.saveData);

  useEffect(() => {
    if (prefersStill()) return;
    let cancelled = false;
    const start = async () => {
      try {
        const { mountLifecycle } = await import('../cocoonScene');
        if (cancelled) return;
        const s = await mountLifecycle(canvas.current, { stage: COCOON, onLost: () => setLive(false), onRestored: () => setLive(true) });
        if (cancelled) s.dispose(); else { scene.current = s; setLive(true); }
      } catch { /* No WebGL or failed download: the stills stay. */ }
    };
    const timer = setTimeout(start, 300); // Let prices load first.
    return () => { cancelled = true; clearTimeout(timer); scene.current?.dispose(); scene.current = null; };
  }, []);

  useEffect(() => { scene.current?.setStage(stage); }, [stage, live]);
  useEffect(() => { scene.current?.setPlaying(playing); }, [playing, live]);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setStage(s => (s + 1) % 5), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [playing, stage]);

  return <div className="lifecycle">
    <div className={'cocoon-stage' + (live ? ' live' : '')} aria-hidden="true">
      <img key={stage} src={STILLS[stage]} alt="" />
      <canvas ref={canvas} />
    </div>
    <div className="lifecycle-bar">
      <div className="lifecycle-name" key={stage}><small>{stage + 1} / 5</small>{t['life_' + NAMES[stage]]}</div>
      <div className="lifecycle-steps" role="group" aria-label={t.lifecycle}>
        {NAMES.map((n, i) => <button key={n} aria-label={t['life_' + n]} aria-current={i === stage ? 'step' : undefined}
          onClick={() => { setStage(i); setPlaying(false); }}><i /></button>)}
        <button className="lifecycle-play" aria-label={playing ? t.pause : t.play} onClick={() => setPlaying(p => !p)}>
          {playing ? <Pause size={14} /> : <Play size={14} />}</button>
      </div>
    </div>
  </div>;
}
