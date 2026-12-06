import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Google Chrome when it is installed, else Playwright's own Chromium (`npx playwright install chromium`)
const chrome = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].some(existsSync);
const PORT = 5181; // its own port: the tests never touch the data saved at localhost:5173

export default defineConfig({
  testDir: 'e2e',
  testIgnore: ['**/backup/**', '**/legacy/**'],
  fullyParallel: true,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    ...(chrome ? { channel: 'chrome' } : {}),
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
