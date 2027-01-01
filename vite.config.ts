import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare()],
  build: {
    // Three.js is most of the bundle; the budget is 300 kB gzipped (architecture §4.4), not 500 kB raw.
    chunkSizeWarningLimit: 900,
  },
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
});
