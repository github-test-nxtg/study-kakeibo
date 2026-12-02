import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction, TransactionInput } from '../src/types';
import { KakeiboDatabase } from '../electron/db';
import { createSampleTransactions } from '../src/data/sampleData';

const input: TransactionInput = { type: 'expense', date: '2026-11-03', categoryId: 'food', amount: 1200, memo: '  スーパー  ' };
const item = (p: Partial<Transaction> = {}): Transaction => ({
  id: 'x1', type: 'expense', date: '2026-11-03', categoryId: 'food', amount: 1000, memo: '',
  createdAt: '2026-11-03T00:00:00.000Z', updatedAt: '2026-11-03T00:00:00.000Z', ...p,
});

function open() {
  let tick = 0;
  return new KakeiboDatabase(':memory:', () => `2026-12-02T00:00:0${tick++}.000Z`);
}

test('KakeiboDatabase: 初期状態は未初期化で空', () => {
  const db = open();
  assert.equal(db.isInitialized(), false);
  assert.deepEqual(db.list(), []);
});

test('KakeiboDatabase: 登録・更新・削除', () => {
  const db = open();
  const created = db.create(input);
  assert.equal(created.memo, 'スーパー', 'メモの前後の空白を削る');
  assert.equal(db.isInitialized(), true);
  assert.deepEqual(db.list(), [created]);

  const updated = db.update(created.id, { ...input, amount: 3000 });
  assert.equal(updated.amount, 3000);
  assert.equal(updated.createdAt, created.createdAt);
  assert.notEqual(updated.updatedAt, created.updatedAt);
  assert.deepEqual(db.list(), [updated]);

  db.remove(created.id);
  assert.deepEqual(db.list(), []);
});

test('KakeiboDatabase: 存在しない id の更新はエラー', () => {
  const db = open();
  assert.throws(() => db.update('nothing', input), /対象のデータが見つかりません/);
});

test('KakeiboDatabase: 存在しないカテゴリはエラー', () => {
  const db = open();
  assert.throws(() => db.create({ ...input, categoryId: 'no-such' }), /カテゴリ「no-such」はありません/);
  assert.deepEqual(db.list(), []);
});

test('KakeiboDatabase: restore は id と作成日時を保つ', () => {
  const db = open();
  db.restore(item());
  db.restore(item({ amount: 2000 }));
  assert.deepEqual(db.list(), [item({ amount: 2000 })]);
});

test('KakeiboDatabase: replaceAll はサンプルデータをそのまま保存し、失敗したら何も変えない', () => {
  const db = open();
  const sample = createSampleTransactions(3, new Date(2026, 10, 16));
  db.replaceAll(sample);
  assert.deepEqual(db.list(), sample);

  assert.throws(() => db.replaceAll([item({ id: 'ok' }), item({ id: 'bad', categoryId: 'no-such' })]));
  assert.deepEqual(db.list(), sample, '途中で失敗したら元のまま');

  db.replaceAll([]);
  assert.deepEqual(db.list(), []);
  assert.equal(db.isInitialized(), true, '空にしても初期化済みのまま（サンプルデータを再投入しない）');
});
