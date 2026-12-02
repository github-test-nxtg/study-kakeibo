import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Electron 版を起動して、IPC → SQLite で保存できることを確かめる。
 * 1テストごとに空の userData フォルダを使う。
 */
let userData: string;

test.beforeEach(() => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'kakeibo-electron-'));
});

test.afterEach(() => {
  fs.rmSync(userData, { recursive: true, force: true });
});

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  // Docker などで root として動かすときは Chromium のサンドボックスが使えない（テスト時のみ）
  const args = process.getuid?.() === 0 ? ['.', '--no-sandbox'] : ['.'];
  const app = await electron.launch({ args, env: { ...process.env, KAKEIBO_USER_DATA: userData } });
  const page = await app.firstWindow();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return { app, page };
}

const entry = (page: Page, memo: string) => page.getByRole('button', { name: new RegExp(`${memo} を編集`) });

test('Electron 版は IPC 経由で保存し、レンダラーから Node は使えない', async () => {
  const { app, page } = await launch();
  const exposed = await page.evaluate(() => ({
    api: typeof window.kakeiboApi,
    require: typeof (window as unknown as { require?: unknown }).require,
    process: typeof (window as unknown as { process?: unknown }).process,
    csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '',
    // CSP のハッシュが合わないとスタイルが丸ごと無効になるので、CSS が効いていることも見る
    font: getComputedStyle(document.body).fontFamily,
  }));
  expect(exposed.font).toContain('BIZ UDPGothic');
  expect(exposed).toMatchObject({ api: 'object', require: 'undefined', process: 'undefined' });
  expect(exposed.csp).toMatch(/^default-src 'none'/);
  await app.close();
});

test('初回起動でサンプルデータが入り、記入した記録は再起動後も残る', async () => {
  let { app, page } = await launch();
  await expect(page.locator('.entry').first()).toBeVisible();

  await page.getByRole('button', { name: '記入する' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('金額').fill('2468');
  await dialog.getByRole('button', { name: '食費' }).click();
  await dialog.getByLabel('メモ').fill('Electron保存');
  await dialog.getByRole('button', { name: '記入する' }).click();
  await expect(entry(page, 'Electron保存')).toBeVisible();
  await app.close();

  expect(fs.existsSync(path.join(userData, 'kakeibo.db'))).toBe(true);

  ({ app, page } = await launch());
  await expect(entry(page, 'Electron保存')).toBeVisible();
  await expect(entry(page, 'Electron保存')).toHaveAccessibleName(/2,468/);
  await app.close();
});

test('メインプロセスでも検証し、不正な値は保存しない', async () => {
  const { app, page } = await launch();
  const message = await page.evaluate(async () => {
    try {
      await window.kakeiboApi!.create({ type: 'expense', date: '2026-02-30', categoryId: 'food', amount: 100, memo: '' });
      return 'saved';
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  });
  expect(message).toContain('日付を正しく入力してください');
  await app.close();
});

test('テーマを切り替えると、メインプロセスの nativeTheme も追従する', async () => {
  const { app, page } = await launch();
  const themeSource = () => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource);
  await expect.poll(themeSource).toBe('system');

  await page.getByRole('button', { name: '表示テーマ：システム' }).click();
  await expect.poll(themeSource).toBe('light');
  await page.getByRole('button', { name: '表示テーマ：ライト' }).click();
  await expect.poll(themeSource).toBe('dark');
  await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors)).toBe(true);

  // 不正な値はメインプロセスで拒否する
  const message = await page.evaluate(async () => {
    try {
      await window.kakeiboDesktop!.setTheme('purple' as never);
      return 'set';
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  });
  expect(message).toContain('テーマの指定が正しくありません');
  await expect.poll(themeSource).toBe('dark');
  await app.close();
});
