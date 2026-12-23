import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron';
import path from 'node:path';
import { KAKEIBO_CHANNELS as CH } from '../src/data/kakeiboApi';
import { isThemeMode } from '../src/domain/theme';
import { checkTransaction, checkTransactionInput } from '../src/domain/validation';
import { DESKTOP_CHANNELS } from '../src/platform/desktopApi';
import type { Transaction, TransactionInput } from '../src/types';
import { AutoBackup } from './backup';
import { KakeiboDatabase } from './db';

/**
 * メインプロセス。ウィンドウを作り、IPC で受けた操作を SQLite に保存する。
 * レンダラーから来た値は信用せず、ここで必ず検証してから DB に渡す。
 */

// データの保存先（%APPDATA%\kakeibo-prototype）。Electron の既定は productName（家計簿）から決まり、
// インストーラー版と `npm run electron` で変わってしまうので、ここで固定する。E2E テストでは一時フォルダを使う
app.setPath('userData', process.env.KAKEIBO_USER_DATA || path.join(app.getPath('appData'), 'kakeibo-prototype'));

let db: KakeiboDatabase | null = null;

function database(): KakeiboDatabase {
  db ??= new KakeiboDatabase(path.join(app.getPath('userData'), 'kakeibo.db'));
  return db;
}

/** 自動バックアップの保存先は「ドキュメント」の中。E2E テストでは一時フォルダに入れる */
function autoBackup(): AutoBackup {
  const dir = process.env.KAKEIBO_USER_DATA
    ? path.join(process.env.KAKEIBO_USER_DATA, 'backups')
    : path.join(app.getPath('documents'), '家計簿バックアップ');
  return new AutoBackup(dir);
}

let startupBackupError: string | null = null;

/** その日の最初の起動時に保存する。失敗してもアプリは使えるようにし、理由は画面で知らせる */
function backupOnStartup() {
  try {
    autoBackup().daily(database().list());
  } catch (e) {
    startupBackupError = `自動バックアップを保存できませんでした（${reasonOf(e)}）`;
  }
}

/** 全件を置き換える前に保存する。保存できなければ、元に戻せなくなるので置き換えも中止する */
function backupBeforeReplace() {
  const items = database().list();
  try {
    autoBackup().beforeReplace(items);
  } catch (e) {
    throw new Error(`自動バックアップを保存できないため、中止しました（${reasonOf(e)}）`);
  }
}

function reasonOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function assertInput(value: unknown): TransactionInput {
  const issue = checkTransactionInput(value);
  if (issue) throw new Error(issue);
  return value as TransactionInput;
}

function assertTransaction(value: unknown): Transaction {
  const issue = checkTransaction(value);
  if (issue) throw new Error(issue);
  return value as Transaction;
}

function assertId(value: unknown): string {
  if (typeof value !== 'string' || value === '') throw new Error('id が正しくありません');
  return value;
}

function registerHandlers() {
  ipcMain.handle(CH.isInitialized, () => database().isInitialized());
  ipcMain.handle(CH.list, () => database().list());
  ipcMain.handle(CH.create, (_e, input: unknown) => database().create(assertInput(input)));
  ipcMain.handle(CH.update, (_e, id: unknown, input: unknown) => database().update(assertId(id), assertInput(input)));
  ipcMain.handle(CH.remove, (_e, id: unknown) => database().remove(assertId(id)));
  ipcMain.handle(CH.restore, (_e, item: unknown) => database().restore(assertTransaction(item)));
  ipcMain.handle(CH.replaceAll, (_e, items: unknown) => {
    if (!Array.isArray(items)) throw new Error('記録の一覧が正しくありません');
    const checked = items.map((item, i) => {
      const issue = checkTransaction(item);
      if (issue) throw new Error(`${i + 1}件目: ${issue}`);
      return item as Transaction;
    });
    if (new Set(checked.map((t) => t.id)).size !== checked.length) throw new Error('同じ id の記録が含まれています');
    backupBeforeReplace();
    database().replaceAll(checked);
  });

  // 画面のテーマに合わせてタイトルバーなど OS 側の表示も切り替える
  ipcMain.handle(DESKTOP_CHANNELS.setTheme, (_e, mode: unknown) => {
    if (!isThemeMode(mode)) throw new Error('テーマの指定が正しくありません');
    nativeTheme.themeSource = mode;
  });

  ipcMain.handle(DESKTOP_CHANNELS.startupBackupError, () => startupBackupError);
  ipcMain.handle(DESKTOP_CHANNELS.openBackupFolder, async () => {
    const message = await shell.openPath(autoBackup().ensureDir());
    if (message) throw new Error(`フォルダーを開けませんでした（${message}）`);
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 480,
    title: '家計簿',
    // パッケージ版は実行ファイルに組み込んだアイコンが使われる。`npm run electron` のときだけファイルから読む
    icon: app.isPackaged ? undefined : path.join(__dirname, '../assets/icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // アプリの外へは移動させない。外部リンクは既定のブラウザで開く
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.once('ready-to-show', () => win.show());
  void win.loadFile(path.join(__dirname, '../dist/index.html'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    registerHandlers();
    backupOnStartup();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    db?.close();
    db = null;
    if (process.platform !== 'darwin') app.quit();
  });
}
