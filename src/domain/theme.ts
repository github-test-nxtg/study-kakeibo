import type { ThemeMode } from '../types';

const ORDER: readonly ThemeMode[] = ['system', 'light', 'dark'];

/** 保存値や IPC で受け取った値がテーマとして正しいか */
export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && (ORDER as readonly string[]).includes(value);
}

/** テーマボタンを押したときの次のテーマ（システム → ライト → ダーク → システム） */
export function nextThemeMode(mode: ThemeMode): ThemeMode {
  return ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
}
