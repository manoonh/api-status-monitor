import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  timeout: 45000,
  use: { baseURL: 'http://127.0.0.1:4180', browserName: 'chromium', channel: 'chromium' },
  webServer: {
    command: 'node dist/server/server.js',
    url: 'http://127.0.0.1:4180/api/health',
    reuseExistingServer: false,
    stdout: 'pipe',
    env: { HOST: '127.0.0.1', PORT: '4180', DATABASE_PATH: ':memory:', ENABLE_DEMO: 'true' },
  },
  reporter: 'list',
});
