import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 20_000,
  expect: { timeout: 3000 },
  forbidOnly: true,
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    // Most tests need every module, so they start in the test lab. Those about gear start afresh.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'gun-builder.mode', value: '"lab"' }] }] },
  },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173' },
  projects: [
    { name: 'mouse', testIgnore: /touch/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'touch',
      testMatch: /touch/,
      // Chromium at a phone's size: only Chromium can send real multi-touch input in tests.
      use: { ...devices['Pixel 7 landscape'] },
    },
  ],
});
