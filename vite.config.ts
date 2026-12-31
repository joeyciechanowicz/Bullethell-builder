import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so a build works from any folder.
  base: './',
  build: { target: 'es2022', rolldownOptions: { input: ['index.html', 'stress.html'] } },
  // Some tests play out whole expeditions, which takes a slow or busy machine more than the usual 5 seconds.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
