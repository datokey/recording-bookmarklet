import { useEffect, useRef, useState } from 'react';
import { resolveCaseIdentifier } from '../lib/payloadValidator';

export default function DeleteCaseDialog({ item, onClose, onConfirm }) {
  const dialogRef = useRef(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item) {
      setDeleting(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [item]);

  async function handleConfirm() {
    if (!item) return;
    setDeleting(true);
    try {
      await onConfirm(item.id);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="delete-case-heading"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="dialog-card">
        <h2 className="dialog-title" id="delete-case-heading">Hapus Case?</h2>
        <p className="dialog-desc">
          Case berikut akan dihapus secara <em>soft delete</em> dari daftar aktif dan tidak lagi dihitung dalam statistik harian:
        </p>
        <p className="ws-delete-target">
          {item ? `${resolveCaseIdentifier(item)} · ${item.merchant_name} — ${item.case_title}` : ''}
        </p>
        <div className="dialog-actions">
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
            Batal
          </button>
          <button
            className="btn btn-danger btn-sm"
            type="button"
            disabled={deleting}
            onClick={handleConfirm}
          >
            {deleting ? 'Menghapus…' : 'Hapus Case'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
