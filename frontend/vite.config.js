import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backend = 'http://127.0.0.1:8000';
// Phone preview shares the site on the local Wi-Fi without encryption, so staff actions are refused there:
// the admin key must never cross the network in the clear. Anything not listed here gets a 404.
const shared = /^\/api\/v1\/(rates\/(latest|history)|status|alerts(\/\d+)?)(\?.*)?$/;

export default defineConfig({
  plugins: [react()],
  server: { port: 4731, strictPort: true, proxy: { '/api': backend } },
  preview: {
    port: 4732, strictPort: true,
    proxy: { '/api': { target: backend, bypass: req => (shared.test(req.url) ? undefined : false) } },
  },
});
