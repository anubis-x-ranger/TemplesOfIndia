// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://temples.satyajitsahu.in',
  output: 'static',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  vite: {
    build: {
      // three.js is one large chunk by design; it loads only when a viewer starts.
      chunkSizeWarningLimit: 2000,
    },
  },
});
