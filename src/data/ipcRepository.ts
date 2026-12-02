import type { Transaction, TransactionInput } from '../types';
import type { KakeiboApi } from './kakeiboApi';
import { RepositoryError, type TransactionRepository } from './repository';

/**
 * Electron 版の Repository。保存はメインプロセス（SQLite）が行い、ここは IPC を呼ぶだけ。
 * バリデーションはメインプロセス側でも必ず行う（レンダラーは信用しない）。
 */
export class IpcTransactionRepository implements TransactionRepository {
  constructor(private readonly api: KakeiboApi) {}

  isInitialized() {
    return call(() => this.api.isInitialized());
  }

  list() {
    return call(() => this.api.list());
  }

  create(input: TransactionInput) {
    return call(() => this.api.create(input));
  }

  update(id: string, input: TransactionInput) {
    return call(() => this.api.update(id, input));
  }

  remove(id: string) {
    return call(() => this.api.remove(id));
  }

  restore(item: Transaction) {
    return call(() => this.api.restore(item));
  }

  replaceAll(items: Transaction[]) {
    return call(() => this.api.replaceAll(items));
  }
}

async function call<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (e) {
    throw new RepositoryError(ipcErrorMessage(e), e);
  }
}

/**
 * ipcRenderer.invoke が投げるエラーは
 * "Error invoking remote method 'tx:create': Error: 金額が大きすぎます" のような形になるので、
 * 画面に出せるよう、メインプロセスで投げたメッセージだけを取り出す。
 */
export function ipcErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  const message = raw.replace(/^Error invoking remote method '[^']*': /, '').replace(/^(?:[A-Za-z]*Error): /, '').trim();
  return message || '保存先との通信に失敗しました';
}
