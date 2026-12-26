import { defineConfig } from '@playwright/test'

const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:15173'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  outputDir: './test-results',
  timeout: 60_000,
  expect: {
    timeout: 7_000,
  },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Drawing 3D without a graphics chip is slow, so only one file does it.
    // The others show that everything works without it.
    {
      name: 'app',
      testIgnore: 'dive.spec.ts',
      use: { launchOptions: { args: ['--disable-3d-apis'] } },
    },
    {
      name: 'dive',
      testMatch: 'dive.spec.ts',
      // It takes about 100 seconds on GitHub.
      timeout: 200_000,
      use: { viewport: { width: 360, height: 640 } },
    },
  ],
})
