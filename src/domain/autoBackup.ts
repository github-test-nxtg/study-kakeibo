import type { ISODate } from '../types';
import { todayISO } from './dates';

/**
 * 自動バックアップのファイル名と世代の管理。
 * 中身は「ファイルに書き出す」と同じ形式（backup.ts）なので、「ファイルから読み込む」で戻せる。
 * ファイルの読み書きは electron/backup.ts で行う。
 */

/** daily: その日の最初の起動時 / before-replace: 全件を置き換える操作の直前 */
export type AutoBackupKind = 'daily' | 'before-replace';

/** 残しておく個数。超えたら古いものから消す */
export const AUTO_BACKUP_KEEP = 30;

const NAME = /^kakeibo-auto-(\d{4}-\d{2}-\d{2})_\d{2}-\d{2}-\d{2}-\d{3}_(daily|before-replace)\.json$/;

/** 名前の順に並べると古い順になる。時刻は手元の時刻 */
export function autoBackupFileName(kind: AutoBackupKind, now: Date): string {
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  const time = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}-${pad(now.getMilliseconds(), 3)}`;
  return `kakeibo-auto-${todayISO(now)}_${time}_${kind}.json`;
}

/** 自動バックアップだけを古い順に取り出す。手動で書き出したファイルなど、ほかのファイルは含めない */
export function listAutoBackups(names: string[]): string[] {
  return names.filter((name) => NAME.test(name)).sort();
}

export function hasDailyBackup(names: string[], today: ISODate): boolean {
  return names.some((name) => {
    const m = NAME.exec(name);
    return m !== null && m[1] === today && m[2] === 'daily';
  });
}

/** 消してよい古い自動バックアップ */
export function expiredAutoBackups(names: string[], keep: number = AUTO_BACKUP_KEEP): string[] {
  const backups = listAutoBackups(names);
  return backups.slice(0, Math.max(0, backups.length - keep));
}
