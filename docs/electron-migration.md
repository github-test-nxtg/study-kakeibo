# Electron + SQLite への移行メモ

> 「スケッチ」の節は当初の設計案。実際のコードは electron/ と src/data/ を参照（Electron 版は tests/electron で動作確認済み）。

## 方針

レンダラー（React）は今のコードをほぼそのまま使い、保存先だけを差し替える。

```
React (renderer)
  └─ TransactionRepository インターフェース
       ├─ LocalStorageTransactionRepository  ← 今（Artifacts / ブラウザ）
       └─ IpcTransactionRepository           ← 移行後
              │ window.kakeiboApi（preload で contextBridge 公開）
              ▼
          main process ── better-sqlite3 ── kakeibo.db（%APPDATA%\kakeibo\）
```

## 変更が必要なファイル

| ファイル | 変更内容 | 状況 |
|---|---|---|
| `src/main.tsx` | `window.kakeiboApi` があれば `new IpcTransactionRepository(window.kakeiboApi)`、なければ localStorage | 済 |
| `src/data/ipcRepository.ts` | 新規。`TransactionRepository` を IPC 呼び出しで実装。IPC のエラーは本文だけ取り出して `RepositoryError` にする | 済 |
| `src/data/kakeiboApi.ts` | 新規。preload が公開する API の型（`KakeiboApi`）とチャンネル名（`KAKEIBO_CHANNELS`） | 済 |
| `electron/main.ts` | 新規。BrowserWindow 作成、`ipcMain.handle` 登録（受け取った値を検証してから DB へ）、DB 初期化 | 済 |
| `electron/preload.ts` | 新規。`contextBridge.exposeInMainWorld('kakeiboApi', …)` | 済 |
| `electron/db.ts` | 新規。better-sqlite3 で `docs/schema.sql` を実行し CRUD を提供。カテゴリは初回に `DEFAULT_CATEGORIES` を投入 | 済 |
| `src/hooks/useTheme.ts` | `nativeTheme.themeSource` と同期。preload が `window.kakeiboDesktop.setTheme`（型は `src/platform/desktopApi.ts`）を公開し、main は `isThemeMode` で検証してから設定する | 済 |
| `build.mjs` | electron-vite は使わず、同じ esbuild で `dist-electron/main.js`・`preload.js` も出力するようにした | 済 |
| `index.template.html` | Google Fonts の読み込みをやめ、OS のフォント（Windows 10 以降は標準の BIZ UDPゴシック）を使う。CSP は build.mjs がインラインの CSS・JS のハッシュから作って埋め込む（外部への読み込みは一切許可しない） | 済 |

## Windows 用インストーラー

- electron-builder（開発用依存）で NSIS のインストーラーを作る。設定は package.json の `build`。
  - ユーザー単位のインストール（管理者権限不要）。インストール先は変更できる。スタートメニューとデスクトップにショートカット「家計簿」を作る。
  - アンインストールしてもデータ（`%APPDATA%\kakeibo-prototype\kakeibo.db`）は消さない。
  - 保存先は electron/main.ts で固定している（Electron の既定は productName から決まり、「家計簿」になってしまうため）。
- インストーラーに入る実行時の依存は better-sqlite3 だけ。React などは dist/index.html に同梱済みなので devDependencies にした。
- better-sqlite3 は Node-API のビルド済みバイナリがそのまま使えるので、`npmRebuild: false`（Electron 用のビルドし直しをしない）。
- 作成は GitHub Actions の windows ジョブ（windows-latest）。インストーラーに入るものと同じ `release/win-unpacked/kakeibo.exe` で tests/electron を実行してから、インストーラーを成果物として保存する。
- アイコンは `assets/icon.ico`（アプリ本体・インストーラー・ショートカットに使う）。元の図柄は `assets/icon.svg`（40px 以上）と `assets/icon-small.svg`（32px 以下の簡略版）。
  図柄を変えたら `docker compose run --rm e2e npm run icons` で作り直し、できた icon.ico と icon.png もコミットする。
- 未対応:
  - コード署名をしていないので、初回は SmartScreen の警告が出る（「詳細情報」→「実行」で起動できる）。
  - 自動更新はない。新しい版のインストーラーを実行すると上書きされる。
- `npm audit` の警告（2026-12-23 に確認）: インストーラーに入る依存（`npm audit --omit=dev`）は0件。開発用の道具に9件残っている。
  - もとは electron-builder が使う tar・plist・minimatch の3つで、残りはそれに依存するパッケージ。どれもビルド時にだけ使い、インストーラーには入らない。
  - tar は electron-builder がダウンロードしたビルド用の道具の展開、plist は macOS 用の処理、minimatch は package.json の `files` の照合に使う。家計簿のデータや外部からの入力は渡らない。
  - 直すには electron-builder 26 が対応していないメジャー版に差し替える必要があるため、見送っている。electron-builder の新しい版が出たら `npm audit` を見直す。`npm audit fix --force` は electron-builder を 24 に下げるので使わない。
  - semver は `overrides` で修正版（7.8.6）にしている。electron-builder を更新したら、不要になっていないか確認する。
  - Electron 本体（Chromium）の脆弱性は `npm audit` にはほとんど出ない。Electron の更新は別に確認する。

## 自動バックアップ

- 保存先は「ドキュメント\家計簿バックアップ」。「データ」→「自動バックアップのフォルダーを開く」で開ける。E2E テスト（`KAKEIBO_USER_DATA` を指定したとき）は一時フォルダの `backups`。
- 作るのは、その日の最初の起動時（`daily`）と、全件を置き換える操作（全削除・サンプルに戻す・読み込み）の直前（`before-replace`）。
  - 起動したまま日付が変わっても `daily` は作らない。次に起動したときに作る。
- 形式は「ファイルに書き出す」と同じ JSON。「ファイルから読み込む」で戻す。
- 両方合わせて新しい30個を残す（`AUTO_BACKUP_KEEP`）。消すのは自動バックアップの名前のファイルだけ。空の状態と、直前と同じ内容は保存しない。
- 保存できないとき:
  - 起動時 … アプリは使えるようにし、画面で知らせる。
  - 置き換えの直前 … 元に戻せなくなるので、置き換えを中止する。
- Windows の「コントロールされたフォルダー アクセス」が有効だと、ドキュメントへの保存が拒否されることがある。その場合はアプリを許可する。

## スケッチ

```ts
// electron/preload.ts
contextBridge.exposeInMainWorld('kakeiboApi', {
  list: () => ipcRenderer.invoke('tx:list'),
  create: (input) => ipcRenderer.invoke('tx:create', input),
  update: (id, input) => ipcRenderer.invoke('tx:update', id, input),
  remove: (id) => ipcRenderer.invoke('tx:remove', id),
  restore: (item) => ipcRenderer.invoke('tx:restore', item),
  replaceAll: (items) => ipcRenderer.invoke('tx:replaceAll', items),
  isInitialized: () => ipcRenderer.invoke('tx:isInitialized'),
});

// src/data/ipcRepository.ts
export class IpcTransactionRepository implements TransactionRepository {
  constructor(private api: KakeiboApi) {}
  isInitialized() { return this.api.isInitialized(); }
  list() { return this.api.list(); }
  create(input) { return this.api.create(input); }
  // …残りも同様
}

// electron/main.ts（抜粋）
ipcMain.handle('tx:create', (_e, input) => {
  const errors = validateTransaction(input);   // src/domain/validation.ts を共有
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  return db.createTransaction(input);
});
```

## 注意点

- `better-sqlite3` はネイティブモジュールだが、v13 は Node-API 版のビルド済みバイナリ（Windows/macOS/Linux）を同梱しているので、`electron-rebuild` は不要。Node（単体テスト）と Electron で同じものが使える。
  - ただし npm 11（Node 24 付属）は、ビルド済みがあっても `npm install` 時に node-gyp でのコンパイルを試み、C++ コンパイラがないと失敗する。npm 10（Node 22 付属）では起きない。Docker の Playwright イメージ（Node 24）では `npm install --ignore-scripts` を使っている。Windows で Node 24 を使う場合は同じ対処か、Node 22 を使う。
- メインプロセスでも検証を必ず実行する（レンダラーは信用しない）。`checkTransactionInput` / `checkTransaction`（src/domain/validation.ts）は型の分からない値も受け取れる。
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` を維持する。
- 既存ユーザーのデータ移行: ブラウザ版で「データ」→「ファイルに書き出す」で保存し、Electron 版で「ファイルから読み込む」を使う（tests/electron で確認済み）。
  - 当初は「初回起動時に localStorage の `kakeibo:transactions` を読んで SQLite に流し込む」予定だったが、やめた。localStorage はブラウザ（と開いた場所）ごとに別々で、Electron 版からブラウザ版の localStorage は読めない。Electron 版は最初から SQLite に保存しているので、Electron 版の localStorage に記録が残っていることもない。
  - Electron 版で書き出すと「名前を付けて保存」ダイアログが出る（Electron の標準の動き）。
- 月数が増えて件数が多くなったら、`summarize` などを SQL の `GROUP BY` に置き換え、Repository に `summaryByMonth()` を追加する。純粋関数版はテストの正解データとして残す。
