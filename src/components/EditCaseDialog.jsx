import { useEffect, useRef, useState } from 'react';
import { CASE_ORIGINS } from '../data/options';
import { resolveCaseIdentifier, validatePayload } from '../lib/payloadValidator';

export default function EditCaseDialog({ item, onClose, onSave }) {
  const dialogRef = useRef(null);
  const [privyId, setPrivyId] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [caseTitle, setCaseTitle] = useState('');
  const [caseDetails, setCaseDetails] = useState('');
  const [payloadText, setPayloadText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item) {
      const identifier = resolveCaseIdentifier(item);
      setPrivyId(identifier === '-' ? '' : identifier);
      setMerchantName(item.merchant_name || '');
      setCaseTitle(item.case_title || '');
      setCaseDetails(item.case_details || '');
      setPayloadText(JSON.stringify(item.payload, null, 2));
      setError('');
      setSaving(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [item]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!item) return;
    setError('');
    const check = validatePayload(payloadText, CASE_ORIGINS);
    if (!check.valid) {
      setError(check.error);
      return;
    }
    setSaving(true);
    try {
      await onSave(item.id, {
        privyId,
        merchantName,
        caseTitle,
        caseDetails,
        payload: check.payload,
      });
    } catch (err) {
      setError(err?.message || 'Gagal memperbarui case.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="edit-case-title-heading"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="dialog-card">
        <h2 className="dialog-title" id="edit-case-title-heading">Edit Case</h2>
        <p className="dialog-desc">
          Perbarui informasi identifikasi atau payload JSON. Status recording dan riwayat timestamp tetap dipertahankan.
        </p>
        <form className="ws-form" onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="field">
              <div className="label-row">
                <label className="field-label" htmlFor="edit-privy-id">PrivyID</label>
                <span className="optional-tag">Opsional</span>
              </div>
              <input
                className="input"
                id="edit-privy-id"
                type="text"
                value={privyId}
                onChange={(e) => setPrivyId(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="edit-merchant-name">Merchant Name</label>
              <input
                className="input"
                id="edit-merchant-name"
                type="text"
                required
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
              />
            </div>
            <div className="field field--full">
              <label className="field-label" htmlFor="edit-case-title">Case Title</label>
              <input
                className="input"
                id="edit-case-title"
                type="text"
                required
                value={caseTitle}
                onChange={(e) => setCaseTitle(e.target.value)}
              />
            </div>
            <div className="field field--full">
              <label className="field-label" htmlFor="edit-case-details">Case Details (opsional)</label>
              <textarea
                className="input ws-textarea"
                id="edit-case-details"
                rows={2}
                placeholder="Ringkasan singkat case…"
                value={caseDetails}
                onChange={(e) => setCaseDetails(e.target.value)}
              />
            </div>
            <div className="field field--full">
              <label className="field-label" htmlFor="edit-case-payload">JSON Payload</label>
              <textarea
                className="dialog-textarea"
                id="edit-case-payload"
                spellCheck={false}
                required
                value={payloadText}
                onChange={(e) => setPayloadText(e.target.value)}
              />
            </div>
          </div>
          {error && <p className="field-error">{error}</p>}
          <div className="dialog-actions">
            <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
              Batal
            </button>
            <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>
              {saving ? 'Menyimpan…' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
