import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction } from '../src/types';
import { createCategoryLookup } from '../src/domain/categories';
import { shiftMonth, isValidISODate } from '../src/domain/dates';
import { categoryBreakdown, monthlyTrend, searchTransactions, summarize } from '../src/domain/summary';
import { checkTransaction, checkTransactionInput, parseAmount, validateTransaction } from '../src/domain/validation';
import { createSampleTransactions } from '../src/data/sampleData';
import { backupFileName, describeIssue, mergeTransactions, parseBackup, serializeBackup } from '../src/domain/backup';
import { isThemeMode, nextThemeMode } from '../src/domain/theme';

const lookup = createCategoryLookup();
const t = (p: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36), type: 'expense', date: '2026-11-03', categoryId: 'food', amount: 1000, memo: '',
  createdAt: '2026-11-03T00:00:00Z', updatedAt: '2026-11-03T00:00:00Z', ...p,
});

test('summarize: 月ごとの収入・支出・収支', () => {
  const items = [t({ type: 'income', categoryId: 'salary', amount: 300000 }), t({ amount: 1200 }), t({ amount: 800, date: '2026-10-31' })];
  assert.deepEqual(summarize(items, '2026-11'), { month: '2026-11', income: 300000, expense: 1200, balance: 298800, count: 2 });
});

test('shiftMonth: 年をまたぐ', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
});

test('monthlyTrend: 指定月を末尾に6か月', () => {
  const r = monthlyTrend([], '2026-03', 6);
  assert.deepEqual(r.map((m) => m.month), ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
});

test('categoryBreakdown: 金額の大きい順・比率合計1', () => {
  const items = [t({ amount: 3000 }), t({ categoryId: 'transport', amount: 1000 }), t({ amount: 1000 })];
  const r = categoryBreakdown(items, '2026-11', 'expense', lookup);
  assert.equal(r[0].category.id, 'food');
  assert.equal(r[0].amount, 4000);
  assert.equal(r.reduce((s, x) => s + x.ratio, 0), 1);
});

test('searchTransactions: メモ・カテゴリ名・金額・全角・AND検索', () => {
  const items = [t({ memo: 'スーパー', amount: 1200 }), t({ categoryId: 'transport', memo: 'バス', amount: 230 })];
  assert.equal(searchTransactions(items, 'ｽｰﾊﾟｰ', lookup).length, 1);
  assert.equal(searchTransactions(items, '交通', lookup).length, 1);
  assert.equal(searchTransactions(items, '1,200', lookup).length, 1);
  assert.equal(searchTransactions(items, '食費 スーパー', lookup).length, 1);
  assert.equal(searchTransactions(items, '食費 バス', lookup).length, 0);
});

test('validation と parseAmount', () => {
  assert.equal(parseAmount('１，２００'), 1200);
  assert.equal(parseAmount('¥3,000円'), 3000);
  assert.ok(Number.isNaN(parseAmount('12.5')));
  assert.ok(!isValidISODate('2026-02-30'));
  const errs = validateTransaction({ type: 'expense', date: '2026-02-30', categoryId: '', amount: 0, memo: '' });
  assert.deepEqual(Object.keys(errs).sort(), ['amount', 'categoryId', 'date']);
});

test('サンプルデータ: 未来日付なし・すべて妥当', () => {
  const now = new Date(2026, 10, 16);
  const items = createSampleTransactions(4, now);
  assert.ok(items.length > 50);
  assert.ok(items.every((x) => x.date <= '2026-11-16'));
  assert.ok(items.every((x) => Object.keys(validateTransaction(x)).length === 0));
  assert.deepEqual(createSampleTransactions(4, now), items, '同じ日付なら同じデータになる');
});

test('backupFileName: kakeibo-backup-YYYY-MM-DD.json', () => {
  assert.equal(backupFileName('2026-12-02'), 'kakeibo-backup-2026-12-02.json');
});

test('serializeBackup → parseBackup で元のデータに戻る', () => {
  const items = createSampleTransactions(2, new Date(2026, 10, 16));
  const r = parseBackup(serializeBackup(items, '2026-12-02T00:00:00.000Z'));
  assert.ok(r.ok);
  assert.deepEqual(r.items, items);
});

test('serializeBackup: 保存項目以外は書き出さない', () => {
  const extra = { ...t({ id: 'a' }), secret: 'x' } as Transaction;
  const json = JSON.parse(serializeBackup([extra], '2026-12-02T00:00:00.000Z'));
  assert.equal(json.format, 'kakeibo-backup');
  assert.equal(json.version, 1);
  assert.ok(!('secret' in json.items[0]));
});

test('parseBackup: ファイル全体が不正', () => {
  const reasons = (text: string) => {
    const r = parseBackup(text);
    assert.ok(!r.ok);
    return r.issues.map((i) => i.index);
  };
  assert.deepEqual(reasons('{not json'), [null]);
  assert.deepEqual(reasons('[]'), [null]);
  assert.deepEqual(reasons(JSON.stringify({ format: 'kakeibo-backup', version: 99, items: [] })), [null]);
  assert.deepEqual(reasons(JSON.stringify({ format: 'kakeibo-backup', version: 1 })), [null]);
});

test('parseBackup: 不正な記録の件数と理由をすべて返す', () => {
  const items = [
    t({ id: 'ok' }),
    t({ id: 'bad-amount', amount: 12.5 }),
    t({ id: 'bad-date', date: '2026-02-30' }),
    { ...t({ id: 'no-memo' }), memo: undefined },
    t({ id: 'ok' }),
    'text',
  ];
  const r = parseBackup(JSON.stringify({ format: 'kakeibo-backup', version: 1, exportedAt: '', items }));
  assert.ok(!r.ok);
  assert.deepEqual(r.issues.map((i) => i.index), [1, 2, 3, 4, 5]);
  assert.match(describeIssue(r.issues[0]), /^2件目: 1円以上の整数/);
  assert.match(r.issues[1].reason, /日付/);
  assert.match(r.issues[2].reason, /memo/);
  assert.match(r.issues[3].reason, /重複/);
});

test('mergeTransactions: 同じ id は重複させず既存を残す', () => {
  const existing = [t({ id: 'a', amount: 100 }), t({ id: 'b' })];
  const incoming = [t({ id: 'a', amount: 999 }), t({ id: 'c' })];
  const r = mergeTransactions(existing, incoming);
  assert.deepEqual(r.items.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(r.items[0].amount, 100);
  assert.equal(r.added, 1);
  assert.equal(r.skipped, 1);
});

test('checkTransactionInput / checkTransaction: 型の分からない値を検証する', () => {
  const input = { type: 'expense', date: '2026-11-03', categoryId: 'food', amount: 100, memo: '' };
  assert.equal(checkTransactionInput(input), null);
  assert.equal(checkTransactionInput(null), '記録の形式が正しくありません');
  assert.equal(checkTransactionInput([input]), '記録の形式が正しくありません');
  assert.equal(checkTransactionInput({ ...input, memo: 1 }), 'memo が文字列ではありません');
  assert.equal(checkTransactionInput({ ...input, amount: '100' }), 'amount が数値ではありません');
  assert.equal(checkTransactionInput({ ...input, amount: 0, date: 'x' }), '日付を正しく入力してください、1円以上の整数で入力してください');

  assert.equal(checkTransaction(t({})), null);
  assert.equal(checkTransaction(input), 'id がありません');
  assert.equal(checkTransaction({ ...t({}), createdAt: undefined }), 'createdAt が文字列ではありません');
});

test('isThemeMode / nextThemeMode: テーマの判定と切り替え順', () => {
  for (const v of ['system', 'light', 'dark']) assert.equal(isThemeMode(v), true);
  for (const v of ['Dark', '', null, undefined, 1, {}]) assert.equal(isThemeMode(v), false);
  assert.equal(nextThemeMode('system'), 'light');
  assert.equal(nextThemeMode('light'), 'dark');
  assert.equal(nextThemeMode('dark'), 'system');
});
