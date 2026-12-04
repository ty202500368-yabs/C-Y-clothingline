import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function ConfirmModal({ state, onClose }) {
  const confirmBtnRef = useRef(null);

  useEffect(() => {
    if (!state) return undefined;

    confirmBtnRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state, onClose]);

  if (!state) {
    return null;
  }

  const {
    eyebrow = 'Confirm Action',
    title,
    message,
    details = [],
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    tone = 'default',
  } = state;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => onClose(false)}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="eyebrow">{eyebrow}</div>
            <h2 id="confirm-modal-title" className="modal-title">
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: 4 }}
            aria-label="Close confirmation dialog"
            onClick={() => onClose(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {message && <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: 14 }}>{message}</p>}

          {details.length > 0 && (
            <div className="modal-details">
              {details.map((row) => (
                <div key={row.label} className="modal-detail-row">
                  <span className="eyebrow">{row.label}</span>
                  <strong className={row.mono ? 'mono' : ''} style={{ fontSize: 13 }}>
                    {row.value}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onClose(false)}>
            {cancelLabel}
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            className={`btn btn-sm ${tone === 'danger' ? 'btn-danger' : ''}`}
            onClick={() => onClose(true)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
