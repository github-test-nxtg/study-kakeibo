import { useEffect } from 'react';
import { ipcErrorMessage } from '../data/ipcRepository';
import '../platform/desktopApi';

/**
 * Electron 版の自動バックアップ。保存そのものはメインプロセスが行い、ここでは画面との橋渡しだけをする。
 * openFolder はブラウザ版では undefined（自動バックアップがないので、メニューも出さない）。
 */
export function useAutoBackup(ready: boolean, onError: (message: string) => void) {
  // 起動時のバックアップに失敗していたら知らせる（気付かないまま使い続けないように）
  useEffect(() => {
    if (!ready) return;
    window.kakeiboDesktop
      ?.startupBackupError()
      .then((message) => {
        if (message) onError(message);
      })
      .catch((e: unknown) => onError(ipcErrorMessage(e)));
  }, [ready, onError]);

  const desktop = window.kakeiboDesktop;
  const openFolder = desktop && (() => void desktop.openBackupFolder().catch((e: unknown) => onError(ipcErrorMessage(e))));
  return { openFolder };
}
