import { defineConfig } from 'vitest/config';

/** Kept apart from vite.config.ts so tests never start the Cloudflare dev runtime. */
export default defineConfig({
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
});
