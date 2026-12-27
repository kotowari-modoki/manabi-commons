// ABOUTME: Playwright configuration for e2e tests against the Astro dev server.
// ABOUTME: Automatically starts the dev server before running tests.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  // content-smoke.spec.ts は1ファイルに全ページ分のテストがあるため、ファイルの中でも並列に流す。
  fullyParallel: true,
  use: {
    baseURL: 'http://localhost:4321',
  },
  webServer: {
    // AIエージェントから起動すると Astro は開発サーバーを裏に回してすぐ終わるため、--ignore-lock で前面に残す。
    command: 'pnpm dev --ignore-lock',
    url: 'http://localhost:4321/',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
});
