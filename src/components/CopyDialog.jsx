import { useEffect, useRef } from 'react';

export default function CopyDialog({ open, text, description, onClose }) {
  const dialogRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      setTimeout(() => {
        textareaRef.current?.focus();
        textareaRef.current?.select();
      }, 0);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="copy-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="dialog-card">
        <h2 className="dialog-title" id="copy-dialog-title">Salin manual</h2>
        <p className="dialog-desc">
          {description || 'Clipboard tidak dapat diakses otomatis. Pilih semua teks di bawah, lalu salin dengan Ctrl+C.'}
        </p>
        <textarea
          ref={textareaRef}
          className="dialog-textarea"
          readOnly
          spellCheck={false}
          aria-label="Teks untuk disalin"
          value={text || ''}
        />
        <div className="dialog-actions">
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
            Tutup
          </button>
          <button
            className="btn btn-primary btn-sm"
            type="button"
            onClick={() => {
              textareaRef.current?.focus();
              textareaRef.current?.select();
            }}
          >
            Pilih semua
          </button>
        </div>
      </div>
    </dialog>
  );
}
