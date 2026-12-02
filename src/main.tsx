import { createRoot } from 'react-dom/client';
import { App } from './App';
import type { TransactionRepository } from './data/repository';
import { LocalStorageTransactionRepository } from './data/localStorageRepository';
import { IpcTransactionRepository } from './data/ipcRepository';

/**
 * エントリーポイント。保存先の実装を決めるのはここだけ。
 * Electron 版では preload が window.kakeiboApi を公開するので IPC（SQLite）を使い、
 * ブラウザ版（Artifacts・E2E テスト）では localStorage を使う。
 */
const repository: TransactionRepository = window.kakeiboApi
  ? new IpcTransactionRepository(window.kakeiboApi)
  : new LocalStorageTransactionRepository();

createRoot(document.getElementById('root')!).render(<App repository={repository} />);
