// End-to-end tests: a real browser drives the real app (frontend + backend + database).
// `npm test` starts its own backend (port 8180) and frontend (port 5180) with a fresh in-memory
// database, so it never touches the servers you use for development.
const { defineConfig, devices } = require('@playwright/test');

const API_PORT = 8180;
const WEB_PORT = 5180;

module.exports = defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1, // the tests share one database, so they run one after another
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm start',
      cwd: '../backend',
      port: API_PORT,
      env: { PORT: String(API_PORT), SEED_DATA: 'true' },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npm run dev',
      cwd: '../frontend',
      port: WEB_PORT,
      env: { PORT: String(WEB_PORT), API_URL: `http://localhost:${API_PORT}` },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
