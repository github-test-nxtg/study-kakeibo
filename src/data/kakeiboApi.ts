import type { Transaction, TransactionInput } from '../types';

/**
 * Electron の preload（electron/preload.ts）が contextBridge で公開する API の型。
 * レンダラーとメインプロセスの約束事なので、変えるときは preload と main の両方を合わせる。
 *
 * 各メソッドは ipcRenderer.invoke('tx:…') をそのまま呼ぶ想定。
 * チャンネル名は KAKEIBO_CHANNELS を使う（文字列の打ち間違いを防ぐ）。
 */
export interface KakeiboApi {
  isInitialized(): Promise<boolean>;
  list(): Promise<Transaction[]>;
  create(input: TransactionInput): Promise<Transaction>;
  update(id: string, input: TransactionInput): Promise<Transaction>;
  remove(id: string): Promise<void>;
  restore(item: Transaction): Promise<void>;
  replaceAll(items: Transaction[]): Promise<void>;
}

export const KAKEIBO_CHANNELS = {
  isInitialized: 'tx:isInitialized',
  list: 'tx:list',
  create: 'tx:create',
  update: 'tx:update',
  remove: 'tx:remove',
  restore: 'tx:restore',
  replaceAll: 'tx:replaceAll',
} as const satisfies Record<keyof KakeiboApi, string>;

declare global {
  interface Window {
    /** Electron 版でだけ存在する。ブラウザ版では undefined */
    kakeiboApi?: KakeiboApi;
  }
}
