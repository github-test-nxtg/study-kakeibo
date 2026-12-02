import type { ISODate, Transaction } from '../types';
import { checkTransaction } from './validation';

/**
 * バックアップファイル（JSON）の変換と検証。
 * ファイルの読み書き自体（ダウンロード・ファイル選択・Electron のダイアログ）はここでは扱わない。
 */
export const BACKUP_FORMAT = 'kakeibo-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  items: Transaction[];
}

/** 不正なデータ1件分。index はファイル内の items の位置（0始まり）。ファイル全体の問題なら null */
export interface BackupIssue {
  index: number | null;
  reason: string;
}

export type ParseBackupResult =
  | { ok: true; items: Transaction[] }
  | { ok: false; issues: BackupIssue[] };

export type ImportMode = 'replace' | 'append';

export function backupFileName(today: ISODate): string {
  return `kakeibo-backup-${today}.json`;
}

export function serializeBackup(items: Transaction[], exportedAt: string): string {
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    items: items.map(pickTransaction),
  };
  return JSON.stringify(file, null, 2);
}

/** ファイルの中身を検証する。1件でも不正なら ok: false で、すべての問題を返す */
export function parseBackup(text: string): ParseBackupResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail(null, 'JSON として読み取れません');
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) return fail(null, '家計簿のバックアップファイルではありません');
  if (data.version !== BACKUP_VERSION) return fail(null, `対応していない形式のバージョンです（${String(data.version)}）`);
  if (!Array.isArray(data.items)) return fail(null, '記録の一覧（items）がありません');

  const issues: BackupIssue[] = [];
  const items: Transaction[] = [];
  const seen = new Set<string>();
  data.items.forEach((raw: unknown, index: number) => {
    const reason = checkItem(raw, seen);
    if (reason) issues.push({ index, reason });
    else {
      const item = pickTransaction(raw as Transaction);
      seen.add(item.id);
      items.push(item);
    }
  });
  return issues.length > 0 ? { ok: false, issues } : { ok: true, items };
}

/**
 * 既存の記録に読み込んだ記録を追加する。
 * 同じ id の記録がすでにあれば、既存のほうを残して読み込んだほうは追加しない。
 */
export function mergeTransactions(
  existing: Transaction[],
  incoming: Transaction[],
): { items: Transaction[]; added: number; skipped: number } {
  const ids = new Set(existing.map((t) => t.id));
  const added: Transaction[] = [];
  for (const item of incoming) {
    if (ids.has(item.id)) continue;
    ids.add(item.id);
    added.push(item);
  }
  return { items: [...existing, ...added], added: added.length, skipped: incoming.length - added.length };
}

/** 画面表示用: 「3件目: 金額…」の形にする */
export function describeIssue(issue: BackupIssue): string {
  return issue.index === null ? issue.reason : `${issue.index + 1}件目: ${issue.reason}`;
}

function checkItem(raw: unknown, seen: Set<string>): string | null {
  const issue = checkTransaction(raw);
  if (issue) return issue;
  const id = (raw as Transaction).id;
  return seen.has(id) ? `id「${id}」が重複しています` : null;
}

/** 余計なプロパティを落として、保存する項目だけにする */
function pickTransaction(t: Transaction): Transaction {
  return {
    id: t.id,
    type: t.type,
    date: t.date,
    categoryId: t.categoryId,
    amount: t.amount,
    memo: t.memo,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function fail(index: number | null, reason: string): ParseBackupResult {
  return { ok: false, issues: [{ index, reason }] };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
