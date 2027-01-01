import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    // Many hooks load the whole archive, which grows, and CI and desks run several jobs at once.
    hookTimeout: 60_000,
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Several tests load and cross-check the whole archive (thousands of YAML files), which takes 3 to 5 s alone
    // and longer when every test file runs in parallel; the 5 s default made them fail at random.
    testTimeout: 30_000,
  },
});
