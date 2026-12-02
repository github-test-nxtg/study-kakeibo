import { defineConfig } from '@playwright/test';

/**
 * Electron 版の画面操作テスト（tests/electron）。
 * Electron 本体が必要なので、npm run test:electron（Docker では docker compose run --rm electron）から実行する。
 * ブラウザ版のテスト（playwright.config.ts）とは分けている。
 */
export default defineConfig({
  testDir: './tests/electron',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-electron' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
