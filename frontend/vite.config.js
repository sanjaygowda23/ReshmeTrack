import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = process.env.RESHME_BACKEND || 'http://127.0.0.1:8000';
// Phone preview shares the site on the local Wi-Fi without encryption, so staff actions are refused there:
// passwords must never cross the network in the clear. Anything not listed here gets a 404.
const shared = /^\/api\/v1\/(rates\/(latest|history)|status|alerts(\/\d+)?)(\?.*)?$/;
const restricted = { '/api': { target: backend, bypass: req => (shared.test(req.url) ? undefined : false) } };

// Writes sw.js with the files the app needs to open offline, and a version that changes whenever any of them does.
function serviceWorker() {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const entry = Object.values(bundle).find(f => f.type === 'chunk' && f.isEntry);
        const css = Object.keys(bundle).filter(f => f.endsWith('.css'));
        const still = Object.keys(bundle).filter(f => /stage-3-.*\.webp$/.test(f));
        const icons = ['favicon.svg', 'icon-192.png', 'icon-512.png', 'site.webmanifest'];
        const files = ['/', ...[entry.fileName, ...css, ...still, ...icons].map(f => '/' + f)];
        const hash = createHash('sha256');
        for (const name of Object.keys(bundle).sort()) hash.update(name).update(bundle[name].code ?? bundle[name].source);
        for (const name of icons) hash.update(fs.readFileSync('public/' + name));
        const source = fs.readFileSync('src/sw.js', 'utf8');
        hash.update(source);
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: source
          .replace('__VERSION__', () => hash.digest('hex').slice(0, 12)).replace('__FILES__', () => JSON.stringify(files)) });
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  // Full access, including staff sign-in, only when asked for and only when nothing is shared on the network.
  const local = mode === 'thiscomputer' && !process.argv.some(a => a.startsWith('--host'));
  return {
    plugins: [react(), serviceWorker()],
    server: { port: 4731, strictPort: true, proxy: { '/api': backend } },
    preview: local
      ? { port: 4731, strictPort: true, host: 'localhost', proxy: { '/api': backend } }
      : { port: 4732, strictPort: true, proxy: restricted },
  };
});
