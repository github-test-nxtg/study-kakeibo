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

/**
 * KAKEIBO_EXECUTABLE にパッケージ版の実行ファイル（release/win-unpacked/kakeibo.exe など）を指定すると、
 * ソースではなくインストーラーに入るものと同じアプリを起動してテストする
 */
const executablePath = process.env.KAKEIBO_EXECUTABLE ? path.resolve(process.env.KAKEIBO_EXECUTABLE) : undefined;

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const args = executablePath ? [] : ['.'];
  // Docker などで root として動かすときは Chromium のサンドボックスが使えない（テスト時のみ）
  if (process.getuid?.() === 0) args.push('--no-sandbox');
  const app = await electron.launch({ executablePath, args, env: { ...process.env, KAKEIBO_USER_DATA: userData } });
  expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(executablePath !== undefined);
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

test('編集・削除・元に戻すの結果が、それぞれ再起動後も残る', async () => {
  let { app, page } = await launch();
  const restart = async () => {
    await app.close();
    ({ app, page } = await launch());
    // 一覧の読み込みが終わるのを待つ（読み込み前の空の画面を「消えている」と誤判定しないため）
    await expect(page.getByRole('button', { name: /を編集/ }).first()).toBeVisible();
  };
  const remove = async () => {
    await entry(page, 'Electron一連').click();
    await page.getByRole('dialog').getByRole('button', { name: '削除' }).click();
    await expect(entry(page, 'Electron一連')).toHaveCount(0);
  };

  // 記入 → 編集で金額を変更
  await page.getByRole('button', { name: '記入する' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('金額').fill('1111');
  await dialog.getByRole('button', { name: '食費' }).click();
  await dialog.getByLabel('メモ').fill('Electron一連');
  await dialog.getByRole('button', { name: '記入する' }).click();
  await expect(entry(page, 'Electron一連')).toHaveAccessibleName(/1,111/);

  await entry(page, 'Electron一連').click();
  await dialog.getByLabel('金額').fill('2222');
  await dialog.getByRole('button', { name: '変更を保存' }).click();
  await expect(entry(page, 'Electron一連')).toHaveAccessibleName(/2,222/);

  await restart();
  await expect(entry(page, 'Electron一連')).toHaveCount(1);
  await expect(entry(page, 'Electron一連')).toHaveAccessibleName(/2,222/);

  // 削除 → 元に戻す
  await remove();
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(entry(page, 'Electron一連')).toBeVisible();

  await restart();
  await expect(entry(page, 'Electron一連')).toHaveCount(1);
  await expect(entry(page, 'Electron一連')).toHaveAccessibleName(/2,222/);

  // もう一度削除
  await remove();

  await restart();
  await expect(entry(page, 'Electron一連')).toHaveCount(0);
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

test('ブラウザ版から移すときと同じ手順（書き出し → 読み込み）で、Electron 版にデータを取り込める', async () => {
  const { app, page } = await launch();
  const savePath = path.join(userData, 'backup.json');
  // 実際のアプリでは「名前を付けて保存」ダイアログが出る。テストでは保存先を決めておく
  const suggested = app.evaluate(({ session }, file) => new Promise<string>((resolve) => {
    session.defaultSession.once('will-download', (_e, item) => {
      item.setSavePath(file);
      item.once('done', () => resolve(item.getFilename()));
    });
  }), savePath);

  await page.getByRole('button', { name: '記入する' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('金額').fill('1357');
  await form.getByRole('button', { name: '食費' }).click();
  await form.getByLabel('メモ').fill('移行テスト');
  await form.getByRole('button', { name: '記入する' }).click();
  await expect(entry(page, '移行テスト')).toBeVisible();

  await page.getByRole('button', { name: /データ/ }).click();
  await page.getByRole('menuitem', { name: /ファイルに書き出す/ }).click();
  expect(await suggested).toMatch(/^kakeibo-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const exported = JSON.parse(fs.readFileSync(savePath, 'utf8'));
  expect(exported.items.some((t: { memo: string }) => t.memo === '移行テスト')).toBe(true);

  // 空にしてから読み込む（新しい PC の Electron 版に移すのと同じ状態）
  await page.getByRole('button', { name: /データ/ }).click();
  await page.getByRole('menuitem', { name: /すべての記録を削除/ }).click();
  await page.getByRole('menuitem', { name: /本当にすべて削除する/ }).click();
  await expect(page.locator('.entry')).toHaveCount(0);

  await page.getByRole('button', { name: /データ/ }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: /ファイルから読み込む/ }).click();
  await (await choosing).setFiles(savePath);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`${exported.items.length}件の記録があります`);
  await dialog.getByRole('button', { name: '読み込む' }).click();
  await expect(dialog).toBeHidden();
  await expect(entry(page, '移行テスト')).toBeVisible();
  await app.close();

  // SQLite に保存されているので、再起動しても残る
  const again = await launch();
  await expect(entry(again.page, '移行テスト')).toBeVisible();
  await again.app.close();
});
