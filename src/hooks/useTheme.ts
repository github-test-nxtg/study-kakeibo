import { useEffect, useState } from 'react';
import { isThemeMode, nextThemeMode } from '../domain/theme';
import '../platform/desktopApi';
import type { ThemeMode } from '../types';

const KEY = 'kakeibo:theme';

function readMode(): ThemeMode {
  try {
    const v = window.localStorage.getItem(KEY);
    if (isThemeMode(v)) return v;
  } catch {
    /* 保存領域が使えない場合はシステム設定に従う */
  }
  return 'system';
}

/**
 * テーマ切り替え。CSS 側は :root[data-theme] と prefers-color-scheme で色を切り替える。
 * Electron 版ではメインプロセスの nativeTheme.themeSource も合わせ、タイトルバーの色を追従させる。
 */
export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(readMode);

  useEffect(() => {
    const root = document.documentElement;
    if (mode === 'system') delete root.dataset.theme;
    else root.dataset.theme = mode;
    try {
      window.localStorage.setItem(KEY, mode);
    } catch {
      /* noop */
    }
    // 失敗しても画面の色は切り替わっているので、タイトルバーが追従しないだけで済ませる
    window.kakeiboDesktop?.setTheme(mode).catch(() => {});
  }, [mode]);

  const cycle = () => setMode(nextThemeMode);
  return { mode, setMode, cycle };
}
