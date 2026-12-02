import type { ThemeMode } from '../types';

/**
 * Electron の preload が公開する、データ以外のデスクトップ機能。
 * 記録の読み書き（src/data/kakeiboApi.ts）とは分けておく。
 */
export interface DesktopApi {
  /** ウィンドウのタイトルバーなど、OS 側の表示テーマを合わせる */
  setTheme(mode: ThemeMode): Promise<void>;
}

export const DESKTOP_CHANNELS = {
  setTheme: 'app:setTheme',
} as const satisfies Record<keyof DesktopApi, string>;

declare global {
  interface Window {
    /** Electron 版でだけ存在する。ブラウザ版では undefined */
    kakeiboDesktop?: DesktopApi;
  }
}
