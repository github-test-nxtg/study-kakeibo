import { contextBridge, ipcRenderer } from 'electron';
import { KAKEIBO_CHANNELS as CH, type KakeiboApi } from '../src/data/kakeiboApi';
import { DESKTOP_CHANNELS as DESKTOP, type DesktopApi } from '../src/platform/desktopApi';

/**
 * レンダラーに公開する API。ipcRenderer そのものは渡さず、決めたチャンネルだけを呼べるようにする。
 * sandbox: true の preload は require できるモジュールが限られるので、build.mjs で1ファイルにまとめる。
 */
const api: KakeiboApi = {
  isInitialized: () => ipcRenderer.invoke(CH.isInitialized),
  list: () => ipcRenderer.invoke(CH.list),
  create: (input) => ipcRenderer.invoke(CH.create, input),
  update: (id, input) => ipcRenderer.invoke(CH.update, id, input),
  remove: (id) => ipcRenderer.invoke(CH.remove, id),
  restore: (item) => ipcRenderer.invoke(CH.restore, item),
  replaceAll: (items) => ipcRenderer.invoke(CH.replaceAll, items),
};

const desktop: DesktopApi = {
  setTheme: (mode) => ipcRenderer.invoke(DESKTOP.setTheme, mode),
  startupBackupError: () => ipcRenderer.invoke(DESKTOP.startupBackupError),
  openBackupFolder: () => ipcRenderer.invoke(DESKTOP.openBackupFolder),
};

contextBridge.exposeInMainWorld('kakeiboApi', api);
contextBridge.exposeInMainWorld('kakeiboDesktop', desktop);
