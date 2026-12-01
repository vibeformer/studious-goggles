import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [preact()],
  test: {
    include: [
      'src/**/*.test.{ts,tsx}',
      'scripts/**/*.test.ts',
      'worker/test/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
    environment: 'node',
    // The jsdom + IndexedDB screen tests can pass 5 s when every file runs in parallel.
    testTimeout: 15_000,
  },
});
