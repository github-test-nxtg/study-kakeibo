# 家計簿（試作品）

収入・支出の記録、月別集計、カテゴリ別グラフ、検索、ダークモードに対応した家計簿アプリの試作品です。
React + TypeScript で書かれており、ビルドすると単一の HTML ファイルになります（バックエンド不要）。

```
npm install
npm run build   # → dist/index.html をブラウザで開く
npm test             # 単体テスト
npm run test:all     # 型チェック・単体テスト・ビルド・画面操作テスト
npm run electron     # Electron 版（デスクトップアプリ、SQLite に保存）を起動
```

Docker の場合は `docker compose up app`（ビルドと単体テスト）、
`docker compose run --rm e2e`（画面操作テストまで全部）、
`docker compose run --rm electron`（Electron 版の画面操作テスト）。

Windows 用インストーラーは GitHub Actions の windows ジョブが作ります（成果物 `kakeibo-setup-windows`）。
Windows で自分で作る場合は `npm run dist:win`（release/ に出力）。

ブラウザ版のデータを Electron 版に移すには、ブラウザ版の「データ」→「ファイルに書き出す」で保存し、
Electron 版の「データ」→「ファイルから読み込む」でそのファイルを選びます。

Electron 版は、記録を「ドキュメント\家計簿バックアップ」に自動でバックアップします（最新30個）。
戻すときは「データ」→「ファイルから読み込む」で、戻したい日時のファイルを選びます。

キーボード: `N` 新規記入 / `/` 検索 / `←` `→` 月の移動 / `Ctrl+Enter` 保存 / `Esc` 閉じる

設計の詳細は CLAUDE.md、Windows アプリ化の計画は docs/electron-migration.md を参照してください。
