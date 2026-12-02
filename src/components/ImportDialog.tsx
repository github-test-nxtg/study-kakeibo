import { useEffect, useRef, useState } from 'react';
import { describeIssue, type ImportMode, type ParseBackupResult } from '../domain/backup';

interface Props {
  fileName: string;
  result: ParseBackupResult;
  /** 今保存されている記録の件数（置き換え時の確認に使う） */
  currentCount: number;
  onImport: (mode: ImportMode) => Promise<void>;
  onClose: () => void;
}

const MAX_ISSUES_SHOWN = 10;

export function ImportDialog({ fileName, result, currentCount, onImport, onClose }: Props) {
  const [mode, setMode] = useState<ImportMode>('append');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>('input:checked, .dialog__actions button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  const chooseMode = (m: ImportMode) => {
    setMode(m);
    setConfirming(false);
  };

  const submit = async () => {
    if (mode === 'replace' && !confirming) {
      setConfirming(true);
      return;
    }
    setSaving(true);
    try {
      await onImport(mode);
    } catch {
      setSaving(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog dialog--neutral" role="dialog" aria-modal="true" aria-labelledby="import-title" ref={dialogRef}>
        <div className="dialog__head">
          <h2 id="import-title">{result.ok ? 'ファイルから読み込む' : '読み込めませんでした'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="閉じる">×</button>
        </div>

        {result.ok ? (
          <div className="import">
            <p className="import__file">
              <strong>{fileName}</strong> に {result.items.length}件の記録があります。
            </p>
            <fieldset className="field">
              <legend>読み込み方法</legend>
              <label className="import__option">
                <input type="radio" name="import-mode" checked={mode === 'append'} onChange={() => chooseMode('append')} />
                <span>
                  追加する
                  <small>今の記録はそのままで、ファイルの記録を加えます。同じ記録は重複しません</small>
                </span>
              </label>
              <label className="import__option">
                <input type="radio" name="import-mode" checked={mode === 'replace'} onChange={() => chooseMode('replace')} />
                <span>
                  置き換える
                  <small>今の記録をすべて削除して、ファイルの内容にします</small>
                </span>
              </label>
            </fieldset>
            {confirming && (
              <p className="import__warning" role="alert">
                今の記録 {currentCount}件はすべて削除され、元に戻せません。置き換えてよろしいですか？
              </p>
            )}
            <div className="dialog__actions">
              <button type="button" className="ghost-btn" onClick={onClose}>キャンセル</button>
              <button
                type="button"
                className={confirming ? 'primary-btn primary-btn--danger' : 'primary-btn'}
                onClick={() => void submit()}
                disabled={saving}
              >
                {confirming ? '置き換えて読み込む' : '読み込む'}
              </button>
            </div>
          </div>
        ) : (
          <div className="import">
            <IssueSummary result={result} />
            <div className="dialog__actions">
              <button type="button" className="ghost-btn" onClick={onClose}>閉じる</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function IssueSummary({ result }: { result: Extract<ParseBackupResult, { ok: false }> }) {
  const fileLevel = result.issues.find((i) => i.index === null);
  if (fileLevel) {
    return <p className="import__warning" role="alert">{fileLevel.reason}。データは読み込んでいません。</p>;
  }
  const shown = result.issues.slice(0, MAX_ISSUES_SHOWN);
  const rest = result.issues.length - shown.length;
  return (
    <>
      <p className="import__warning" role="alert">
        不正なデータが {result.issues.length}件あるため、読み込みませんでした。今の記録は変わっていません。
      </p>
      <ul className="import__issues" aria-label="不正なデータ">
        {shown.map((issue) => (
          <li key={issue.index}>{describeIssue(issue)}</li>
        ))}
        {rest > 0 && <li>ほか {rest}件</li>}
      </ul>
    </>
  );
}
