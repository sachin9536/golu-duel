import { useEffect } from 'react';
import type { Notice } from '../../state/reducer';

export function NoticeToast({ notice, onClear }: { notice: Notice | null; onClear: () => void }) {
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(onClear, 6000);
    return () => {
      clearTimeout(t);
    };
  }, [notice, onClear]);
  if (!notice) return null;
  return (
    <div
      className={`toast toast--${notice.kind}`}
      role={notice.kind === 'error' ? 'alert' : 'status'}
      data-testid="notice-toast"
    >
      <span>{notice.text}</span>
      <button
        type="button"
        className="btn btn--ghost"
        onClick={onClear}
        aria-label="Dismiss message"
      >
        ✕
      </button>
    </div>
  );
}
