import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Transaction, TransactionInput } from '../src/types';
import { IpcTransactionRepository, ipcErrorMessage } from '../src/data/ipcRepository';
import { KAKEIBO_CHANNELS, type KakeiboApi } from '../src/data/kakeiboApi';
import { DESKTOP_CHANNELS } from '../src/platform/desktopApi';
import { RepositoryError } from '../src/data/repository';

const item: Transaction = {
  id: 'a', type: 'expense', date: '2026-11-03', categoryId: 'food', amount: 1000, memo: '',
  createdAt: '2026-11-03T00:00:00Z', updatedAt: '2026-11-03T00:00:00Z',
};
const input: TransactionInput = { type: 'expense', date: '2026-11-03', categoryId: 'food', amount: 1000, memo: '' };

/** 呼ばれたメソッドと引数を記録する偽の API */
function fakeApi(fail?: unknown) {
  const calls: [string, unknown[]][] = [];
  const handler = (name: keyof KakeiboApi, result: unknown) => async (...args: unknown[]) => {
    calls.push([name, args]);
    if (fail !== undefined) throw fail;
    return result;
  };
  const api: KakeiboApi = {
    isInitialized: handler('isInitialized', true) as KakeiboApi['isInitialized'],
    list: handler('list', [item]) as KakeiboApi['list'],
    create: handler('create', item) as KakeiboApi['create'],
    update: handler('update', item) as KakeiboApi['update'],
    remove: handler('remove', undefined) as KakeiboApi['remove'],
    restore: handler('restore', undefined) as KakeiboApi['restore'],
    replaceAll: handler('replaceAll', undefined) as KakeiboApi['replaceAll'],
  };
  return { api, calls };
}

test('IpcTransactionRepository: 各メソッドが API にそのまま渡される', async () => {
  const { api, calls } = fakeApi();
  const repo = new IpcTransactionRepository(api);
  assert.equal(await repo.isInitialized(), true);
  assert.deepEqual(await repo.list(), [item]);
  assert.deepEqual(await repo.create(input), item);
  assert.deepEqual(await repo.update('a', input), item);
  await repo.remove('a');
  await repo.restore(item);
  await repo.replaceAll([item]);
  assert.deepEqual(calls, [
    ['isInitialized', []],
    ['list', []],
    ['create', [input]],
    ['update', ['a', input]],
    ['remove', ['a']],
    ['restore', [item]],
    ['replaceAll', [[item]]],
  ]);
});

test('IpcTransactionRepository: メインプロセスのエラーは RepositoryError として本文だけ返す', async () => {
  const { api } = fakeApi(new Error("Error invoking remote method 'tx:create': Error: 金額が大きすぎます"));
  const repo = new IpcTransactionRepository(api);
  await assert.rejects(repo.create(input), (e: unknown) => {
    assert.ok(e instanceof RepositoryError);
    assert.equal(e.message, '金額が大きすぎます');
    return true;
  });
});

test('ipcErrorMessage: いろいろな形のエラー', () => {
  assert.equal(ipcErrorMessage(new Error("Error invoking remote method 'tx:list': RepositoryError: 対象のデータが見つかりません")), '対象のデータが見つかりません');
  assert.equal(ipcErrorMessage(new Error('そのままのメッセージ')), 'そのままのメッセージ');
  assert.equal(ipcErrorMessage('文字列'), '文字列');
  assert.equal(ipcErrorMessage(undefined), '保存先との通信に失敗しました');
  assert.equal(ipcErrorMessage(new Error("Error invoking remote method 'tx:list': Error: ")), '保存先との通信に失敗しました');
});

test('KAKEIBO_CHANNELS: チャンネル名が重複しない', () => {
  const names = Object.values(KAKEIBO_CHANNELS);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.every((n) => n.startsWith('tx:')));
});

test('DESKTOP_CHANNELS: 記録用のチャンネルと名前が重ならない', () => {
  const desktop = Object.values(DESKTOP_CHANNELS);
  assert.ok(desktop.every((n) => n.startsWith('app:')));
  const all = [...Object.values(KAKEIBO_CHANNELS), ...desktop];
  assert.equal(new Set(all).size, all.length);
});
