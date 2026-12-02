import type { TransactionInput } from '../types';
import { isValidISODate } from './dates';

export const MAX_AMOUNT = 999_999_999;
export const MAX_MEMO_LENGTH = 200;

export type ValidationErrors = Partial<Record<keyof TransactionInput, string>>;

/** フォーム・Repository の両方で使う入力チェック（Electron 移行後はメインプロセス側でも同じ関数を使う） */
export function validateTransaction(input: TransactionInput): ValidationErrors {
  const errors: ValidationErrors = {};
  if (input.type !== 'income' && input.type !== 'expense') errors.type = '種類を選んでください';
  if (!isValidISODate(input.date)) errors.date = '日付を正しく入力してください';
  if (!input.categoryId) errors.categoryId = 'カテゴリを選んでください';
  if (!Number.isInteger(input.amount) || input.amount <= 0) errors.amount = '1円以上の整数で入力してください';
  else if (input.amount > MAX_AMOUNT) errors.amount = '金額が大きすぎます';
  if (input.memo.length > MAX_MEMO_LENGTH) errors.memo = `メモは${MAX_MEMO_LENGTH}文字以内にしてください`;
  return errors;
}

/**
 * 型の分からない値（IPC やファイルから来たもの）が正しい入力値か調べる。
 * 問題があれば理由を1つの文にして返し、なければ null。
 */
export function checkTransactionInput(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return '記録の形式が正しくありません';
  const obj = raw as Record<string, unknown>;
  const wrongType = (['type', 'date', 'categoryId', 'memo'] as const).find((key) => typeof obj[key] !== 'string');
  if (wrongType) return `${wrongType} が文字列ではありません`;
  if (typeof obj.amount !== 'number') return 'amount が数値ではありません';
  const messages = Object.values(validateTransaction(obj as unknown as TransactionInput));
  return messages.length > 0 ? messages.join('、') : null;
}

/** 保存済みの記録（id・作成日時つき）として正しいか調べる。checkTransactionInput に加えて id などを見る */
export function checkTransaction(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return '記録の形式が正しくありません';
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id === '') return 'id がありません';
  const wrongType = (['createdAt', 'updatedAt'] as const).find((key) => typeof obj[key] !== 'string');
  if (wrongType) return `${wrongType} が文字列ではありません`;
  return checkTransactionInput(raw);
}

/** "1,200" "１２００" "¥1200" などを整数に変換する。変換できなければ NaN */
export function parseAmount(raw: string): number {
  const cleaned = raw.normalize('NFKC').replace(/[,¥円\s]/g, '');
  if (!/^\d+$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}
