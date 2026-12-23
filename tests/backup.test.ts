import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Transaction } from '../src/types';
import { AutoBackup } from '../electron/backup';
import { AUTO_BACKUP_KEEP, autoBackupFileName, expiredAutoBackups, hasDailyBackup, listAutoBackups } from '../src/domain/autoBackup';
import { parseBackup } from '../src/domain/backup';

const item = (p: Partial<Transaction> = {}): Transaction => ({
  id: 'x1', type: 'expense', date: '2026-12-03', categoryId: 'food', amount: 1000, memo: '',
  createdAt: '2026-12-03T00:00:00.000Z', updatedAt: '2026-12-03T00:00:00.000Z', ...p,
});
const at = (day: number, hour = 9, ms = 0) => new Date(2026, 11, day, hour, 0, 0, ms);

/** 一時フォルダーに保存する AutoBackup。clock.now を書き換えて時刻を進める */
function setup(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kakeibo-backup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'backups');
  const clock = { now: at(1) };
  const read = (name: string) => {
    const r = parseBackup(fs.readFileSync(path.join(dir, name), 'utf8'));
    assert.ok(r.ok);
    return r.items;
  };
  return { dir, clock, backup: new AutoBackup(dir, () => clock.now), files: () => fs.readdirSync(dir).sort(), read };
}

test('autoBackupFileName: 手元の時刻で名前を作り、名前順が古い順になる', () => {
  assert.equal(autoBackupFileName('daily', at(3, 9, 7)), 'kakeibo-auto-2026-12-03_09-00-00-007_daily.json');
  const names = [autoBackupFileName('daily', at(4)), autoBackupFileName('before-replace', at(3, 23)), autoBackupFileName('daily', at(3))];
  assert.deepEqual(listAutoBackups(names), [names[2], names[1], names[0]]);
});

test('hasDailyBackup: 今日の daily だけを見る', () => {
  assert.equal(hasDailyBackup([autoBackupFileName('daily', at(3))], '2026-12-03'), true);
  assert.equal(hasDailyBackup([autoBackupFileName('daily', at(2))], '2026-12-03'), false);
  assert.equal(hasDailyBackup([autoBackupFileName('before-replace', at(3))], '2026-12-03'), false);
});

test('expiredAutoBackups: 古い自動バックアップだけを選び、ほかのファイルは選ばない', () => {
  const names = [1, 2, 3, 4].map((d) => autoBackupFileName('daily', at(d)));
  const others = ['kakeibo-backup-2026-01-01.json', 'メモ.txt', `${names[0]}.tmp`, `コピー ${names[0]}`];
  assert.deepEqual(expiredAutoBackups([...others, ...names], 2), [names[0], names[1]]);
  assert.deepEqual(expiredAutoBackups([...others, ...names], 4), []);
});

test('AutoBackup: daily は1日1回だけ保存し、書き出しと同じ形式で読める', (t) => {
  const { backup, clock, files, read } = setup(t);
  const name = backup.daily([item()]);
  assert.ok(name);
  assert.deepEqual(read(name), [item()]);

  clock.now = at(1, 20);
  assert.equal(backup.daily([item({ amount: 2 })]), null, '同じ日の2回目');
  clock.now = at(2);
  assert.ok(backup.daily([item({ amount: 2 })]), '次の日');
  assert.equal(files().length, 2, '.tmp が残っていないことも確かめる');
});

test('AutoBackup: 空の状態と、直前と同じ内容は保存しない', (t) => {
  const { dir, backup, clock, files } = setup(t);
  assert.equal(backup.daily([]), null);
  assert.equal(backup.beforeReplace([]), null);
  assert.equal(fs.existsSync(dir), false);

  backup.daily([item()]);
  clock.now = at(1, 10);
  assert.equal(backup.beforeReplace([item()]), null);
  assert.ok(backup.beforeReplace([item({ memo: '変更' })]));
  assert.equal(files().length, 2);
});

test('AutoBackup: 直前のファイルが壊れていたら、新しく保存する', (t) => {
  const { dir, backup, clock } = setup(t);
  fs.writeFileSync(path.join(dir, backup.daily([item()])!), '{ 壊れている');
  clock.now = at(1, 10);
  assert.ok(backup.beforeReplace([item()]));
});

test('AutoBackup: 決めた個数だけ残し、手動で置いたファイルは消さない', (t) => {
  const { dir, backup, clock, files } = setup(t);
  backup.ensureDir();
  fs.writeFileSync(path.join(dir, 'kakeibo-backup-2020-01-01.json'), '手動');
  for (let i = 0; i < AUTO_BACKUP_KEEP + 3; i++) {
    clock.now = new Date(2026, 0, 1 + i, 9);
    backup.daily([item({ amount: i + 1 })]);
  }
  const auto = listAutoBackups(files());
  assert.equal(auto.length, AUTO_BACKUP_KEEP);
  assert.match(auto[0], /2026-01-04/);
  assert.ok(files().includes('kakeibo-backup-2020-01-01.json'));
});

test('AutoBackup: 保存できなければ例外を投げる', (t) => {
  const { dir, backup } = setup(t);
  fs.writeFileSync(dir, 'フォルダーではなくファイル');
  assert.throws(() => backup.daily([item()]));
  assert.throws(() => backup.beforeReplace([item()]));
});
