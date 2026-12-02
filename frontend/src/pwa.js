// Installing, updating and offline state of the app.
const listeners = new Set();
let state = { install: null, update: null, installed: false };
const set = change => { state = { ...state, ...change }; listeners.forEach(f => f()); };

export const subscribe = f => { listeners.add(f); return () => listeners.delete(f); };
export const getState = () => state;
export const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

addEventListener('beforeinstallprompt', e => { e.preventDefault(); set({ install: e }); });
addEventListener('appinstalled', () => set({ install: null, installed: true }));

export async function install() {
  const prompt = state.install;
  if (!prompt) return;
  set({ install: null }); // The browser allows each prompt only once.
  await prompt.prompt();
}

export function update() {
  const waiting = state.update;
  if (!waiting) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  waiting.postMessage('update');
}

export async function startApp() {
  if (!('serviceWorker' in navigator) || import.meta.env.VITE_DEMO === '1') return; // The demo is a page, not the app.
  if (!import.meta.env.PROD) { // Development: a worker left by the built app would serve old files.
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    return;
  }
  try {
    const r = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
    const watch = w => w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) set({ update: w });
    });
    if (r.waiting && navigator.serviceWorker.controller) set({ update: r.waiting });
    watch(r.installing);
    r.addEventListener('updatefound', () => watch(r.installing));
    // An installed app may stay open for days.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  } catch { /* Private mode or blocked: the site works without it. */ }
}
