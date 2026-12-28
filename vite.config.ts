import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths, so a build works from any folder.
  base: './',
  build: { target: 'es2022', rolldownOptions: { input: ['index.html', 'stress.html'] } },
  test: { include: ['tests/**/*.test.ts'] },
});
