/**
 * ブラウザでのファイル保存。
 * Electron 版では保存ダイアログ（IPC 経由）に差し替える想定。
 */
export function downloadTextFile(fileName: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // クリック直後に revoke すると保存に失敗するブラウザがあるので少し待つ
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
