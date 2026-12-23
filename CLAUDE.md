# CLAUDE.md — 家計簿アプリ

## 概要
React 18 + TypeScript の家計簿アプリ試作品。同じ画面のコードから次の2つを作る。
- **ブラウザ版** … dist/index.html の単一ファイル。データは localStorage に保存する
- **Electron 版** … Windows デスクトップアプリ。データは SQLite（better-sqlite3）に保存する

保存先は src/main.tsx が起動時に選ぶ（`window.kakeiboApi` があれば Electron 版）。

## コマンド
- `npm install`（初回のみ E2E 用ブラウザも `npx playwright install chromium`）
- `npm run build` … dist/index.html（CSS/JS インラインの単一ファイル）と dist-electron/（Electron のメイン・preload）を生成
- `npm run dev` … 変更を監視して dist/index.html と dist-electron/ を再生成
- `npm run typecheck` … tsc --noEmit（src と electron の両方）
- `npm test` … src/domain・sampleData・IPC Repository・SQLite（electron/db.ts）・自動バックアップ（electron/backup.ts）の単体テスト（node:test、tests/*.test.ts）
- `npm run check` … 型チェック＋単体テスト＋ビルド（数秒）
- `npm run test:e2e` … 画面操作テスト（Playwright、tests/e2e）
- `npm run electron` … Electron 版を起動（データは `%APPDATA%\kakeibo-prototype\kakeibo.db`）
- `npm run test:electron` … Electron 版の画面操作テスト（tests/electron。Linux では `xvfb-run -a` を付ける）。
  `KAKEIBO_EXECUTABLE` にパッケージ版の実行ファイルを指定すると、そちらを起動してテストする
- `npm run dist:win` … Windows 用インストーラー（release/kakeibo-setup-<版>.exe、electron-builder）を作る。Windows 上で実行する。
  GitHub Actions の windows ジョブが作り、成果物 kakeibo-setup-windows としてダウンロードできる
- `npm run dist:dir` … インストーラーを作らず、実行できるフォルダーだけ作る（release/*-unpacked。Docker の Linux でも動く）
- `docker compose run --rm e2e npm run icons` … assets の SVG からアイコンを作り直す（図柄を変えたときだけ）
- `docker compose run --rm e2e` … 型チェック〜ブラウザ版 E2E まですべて。作業の最後に必ず実行する
- `docker compose run --rm electron` … Electron 版の画面操作テスト。electron/ や src/data を変えたら実行する

## 自動チェック
- `.claude/settings.json` の Stop フックが、応答の終わりに `npm run check` を自動実行する。
  失敗するとエラー内容が返ってくるので、テストを書き換えて通すのではなく、原因のコードを直す。
- 画面の挙動を変えたら tests/e2e/kakeibo.spec.ts も更新し、`npm run test:all` を通す。
- E2E テストの要素指定は、ラベル・ロール・アクセシブルネームを使う（CSS クラスに頼らない）。

## 設計ルール（必ず守る）
1. **UI は保存先を知らない。** データの読み書きは `TransactionRepository`（src/data/repository.ts）経由のみ。localStorage や IPC を直接呼ばない。
2. **集計・検索・バリデーションは src/domain の純粋関数。** React の hooks を import しない。新しい集計を追加したらテストも追加する。
3. **Repository のメソッドはすべて async。** 同期実装でも Promise を返す（Electron 版は IPC 経由のため）。
4. **金額は円単位の整数、日付は 'YYYY-MM-DD' 文字列。** Date オブジェクトや小数を保存しない。
5. **状態の更新順序:** Repository への保存が成功してから React state を更新する（hooks/useTransactions.ts）。
6. 外部 UI ライブラリ・グラフライブラリは入れない（グラフは SVG 手書き）。追加する場合は相談する。
7. 色はすべて src/styles.css の CSS 変数を使う。ライト/ダーク両方の値を定義する。

## ディレクトリ
- src/types … ドメイン型
- src/domain … 純粋関数（集計・日付・検索・バリデーション・カテゴリ定義・バックアップの変換・自動バックアップの世代管理・テーマ）
- src/data … Repository インターフェースと実装（localStorage 版・IPC 版）、IPC の型とチャンネル名、サンプルデータ
- src/platform … データ以外のデスクトップ機能の型（Electron の preload が公開する `kakeiboDesktop`）
- src/hooks … useTransactions（データ）、useTheme（テーマ）、useAutoBackup（Electron 版の自動バックアップの通知とメニュー）
- src/components … 表示コンポーネント
- src/utils … 表示の整形・ID 生成・ファイルのダウンロード
- assets … アプリのアイコン（SVG が元の図柄。icon.ico と icon.png は `npm run icons` で作る）
- scripts … 手で実行する道具（icons.mjs）
- electron … メインプロセス（main.ts）、preload（preload.ts）、SQLite の読み書き（db.ts）、自動バックアップ（backup.ts）
- tests … 単体テスト（*.test.ts）、画面操作テスト（e2e はブラウザ版、electron は Electron 版）
- .github/workflows/test.yml … GitHub Actions（test・electron・windows の3ジョブ）
- docs/schema.sql … SQLite のスキーマ。electron/db.ts が起動時に実行する。
  `CREATE TABLE IF NOT EXISTS` なので、列を変えても既存の DB には反映されない（移行処理が別に必要）
- docs/electron-migration.md … Electron 版への移行の記録（完了）、インストーラーの設定、注意点

## 次のタスク候補
Electron 版への移行は完了した。残りの候補（上ほど優先。着手前にユーザーに確認する）:
1. 自動更新（更新ファイルの置き場所を決める必要がある）
2. コード署名（証明書の費用がかかる）
