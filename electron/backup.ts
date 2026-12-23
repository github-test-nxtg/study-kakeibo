import fs from 'node:fs';
import path from 'node:path';
import type { Transaction } from '../src/types';
import {
  autoBackupFileName,
  expiredAutoBackups,
  hasDailyBackup,
  listAutoBackups,
  type AutoBackupKind,
} from '../src/domain/autoBackup';
import { parseBackup, serializeBackup } from '../src/domain/backup';
import { todayISO } from '../src/domain/dates';

/**
 * 記録を JSON ファイルに自動で保存する。メインプロセスだけで使う。
 * 保存に失敗したら例外を投げる（続けるかどうかは呼び出し側が決める）。
 */
export class AutoBackup {
  constructor(
    readonly dir: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** その日の最初の1回だけ保存する。保存したらファイル名、不要なら null */
  daily(items: Transaction[]): string | null {
    if (items.length === 0 || hasDailyBackup(this.names(), todayISO(this.now()))) return null;
    return this.save('daily', items);
  }

  /** 全件を置き換える操作の直前に保存する */
  beforeReplace(items: Transaction[]): string | null {
    return this.save('before-replace', items);
  }

  ensureDir(): string {
    fs.mkdirSync(this.dir, { recursive: true });
    return this.dir;
  }

  private save(kind: AutoBackupKind, items: Transaction[]): string | null {
    // 空の状態や、直前のバックアップと同じ内容は保存しない（意味のある世代を押し出さないため）
    if (items.length === 0 || this.sameAsLatest(items)) return null;

    this.ensureDir();
    const now = this.now();
    const name = autoBackupFileName(kind, now);
    const file = path.join(this.dir, name);
    const temp = `${file}.tmp`;
    // 途中で落ちても壊れたバックアップが残らないよう、書き終えてから名前を変える
    try {
      fs.writeFileSync(temp, serializeBackup(items, now.toISOString()), { flush: true });
      fs.renameSync(temp, file);
    } catch (e) {
      fs.rmSync(temp, { force: true });
      throw e;
    }
    this.removeExpired();
    return name;
  }

  private names(): string[] {
    try {
      return fs.readdirSync(this.dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; // まだ1つも作っていない
      throw e;
    }
  }

  private sameAsLatest(items: Transaction[]): boolean {
    const latest = listAutoBackups(this.names()).at(-1);
    if (!latest) return false;
    try {
      const parsed = parseBackup(fs.readFileSync(path.join(this.dir, latest), 'utf8'));
      return parsed.ok && serializeBackup(parsed.items, '') === serializeBackup(items, '');
    } catch {
      return false; // 読めないものは当てにせず、新しく保存する
    }
  }

  /** 古い世代を消す。消せなくても、新しいバックアップはできているので失敗にしない */
  private removeExpired() {
    for (const name of expiredAutoBackups(this.names())) {
      try {
        fs.rmSync(path.join(this.dir, name));
      } catch {
        /* 次の保存のときにもう一度試す */
      }
    }
  }
}
