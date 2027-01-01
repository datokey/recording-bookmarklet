import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Eraser,
  ExternalLink,
  GripVertical,
  Lock,
  RotateCcw,
  Save,
} from 'lucide-react';
import { CASE_ORIGINS } from '../data/options';
import { ticketPrepBookmarklet } from '../data/bookmarklet';
import { SCHEMA_VERSION, buildRequesterName, cleanText } from '../lib/payloadValidator';
import { MERCHANT_COUNT } from '../lib/merchantSearch';
import DetailCombobox, { canonicalDetailFor } from './DetailCombobox';
import MerchantCombobox from './MerchantCombobox';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELD_ORDER = ['privyId', 'nik', 'phone', 'email', 'detailCases', 'caseOrigin', 'merchant'];
const FIELD_LABELS = {
  nik: 'NIK/Passport/Ref',
  privyId: 'PrivyID',
  phone: 'Nomor HP',
  email: 'Email',
  merchant: 'Nama Merchant',
  caseOrigin: 'Case Origin',
  detailCases: 'Detail Cases',
};

const INITIAL_VALUES = {
  nik: '',
  privyId: '',
  phone: '',
  email: '',
  merchant: '',
  caseOrigin: '',
  detailCases: '',
};

function validateValues(values) {
  const errs = {};
  const trimmed = {
    nik: values.nik.trim(),
    privyId: values.privyId.trim(),
    phone: values.phone.trim(),
    email: values.email.trim(),
    merchant: cleanText(values.merchant),
    caseOrigin: values.caseOrigin,
    detailCases: canonicalDetailFor(values.detailCases),
  };

  if (trimmed.email && !EMAIL_RE.test(trimmed.email)) {
    errs.email = 'Format email belum valid. Contoh: nama@domain.com.';
  }
  if (!trimmed.merchant) errs.merchant = 'Nama Merchant wajib diisi.';
  else if (trimmed.merchant === '-') errs.merchant = 'Nama Merchant tidak boleh hanya berisi "-".';
  if (!trimmed.caseOrigin) errs.caseOrigin = 'Pilih Case Origin.';
  else if (!CASE_ORIGINS.includes(trimmed.caseOrigin)) errs.caseOrigin = 'Pilih Case Origin dari daftar.';
  if (!trimmed.detailCases) {
    errs.detailCases = values.detailCases.trim()
      ? 'Pilih salah satu opsi Detail Cases dari daftar.'
      : 'Detail Cases wajib dipilih.';
  }

  const list = FIELD_ORDER.filter((k) => errs[k]).map((k) => ({
    name: k,
    label: FIELD_LABELS[k],
    message: errs[k],
  }));

  const payload = list.length
    ? null
    : {
        app: 'ticket-prep',
        schemaVersion: SCHEMA_VERSION,
        fields: {
          ...(trimmed.privyId ? { privyId: trimmed.privyId } : {}),
          ...(trimmed.nik ? { nik: trimmed.nik } : {}),
          ...(trimmed.phone ? { phone: trimmed.phone } : {}),
          ...(trimmed.email ? { email: trimmed.email } : {}),
          merchant: trimmed.merchant,
          requester: buildRequesterName(trimmed.merchant),
          caseOrigin: trimmed.caseOrigin,
          outboundTicket: '-',
          detailCases: trimmed.detailCases,
        },
      };

  return { errors: errs, errorList: list, payload, trimmed };
}

export default function RecorderView({
  authenticated,
  onCopyText,
  onToast,
  onSaveCase,
  savingCase,
}) {
  const [values, setValues] = useState(INITIAL_VALUES);
  const [touched, setTouched] = useState(() => new Set());
  const [submitted, setSubmitted] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(null);
  const [recordedPayload, setRecordedPayload] = useState(null);
  const [copyBusy, setCopyBusy] = useState(false);

  const refs = {
    nik: useRef(null),
    privyId: useRef(null),
    phone: useRef(null),
    email: useRef(null),
    merchant: useRef(null),
    caseOrigin: useRef(null),
    detailCases: useRef(null),
  };
  const primaryActionRef = useRef(null);

  const bookmarkletHref = useMemo(() => {
    const source = `void (${ticketPrepBookmarklet.toString()})();`;
    return `javascript:${encodeURIComponent(source)}`;
  }, []);

  const bookmarkletLinkRef = useRef(null);
  // React 19 blocks javascript: URLs passed through the href prop. Set the
  // attribute imperatively so the bookmarklet can still be dragged to Chrome.
  useEffect(() => {
    const node = bookmarkletLinkRef.current;
    if (node && bookmarkletHref) node.setAttribute('href', bookmarkletHref);
  }, [bookmarkletHref]);

  const { errors, errorList, payload, trimmed } = useMemo(() => validateValues(values), [values]);
  const payloadText = payload ? JSON.stringify(payload, null, 2) : '';

  function markTouched(name) {
    setTouched((prev) => {
      if (prev.has(name)) return prev;
      const next = new Set(prev);
      next.add(name);
      return next;
    });
  }

  function showError(name) {
    return errors[name] && (touched.has(name) || submitted) ? errors[name] : '';
  }

  function focusField(name) {
    refs[name]?.current?.focus();
  }

  function handleIdentityPaste(event) {
    const pasted = event.clipboardData?.getData('text') ?? '';
    if (!pasted.trim()) return;
    // Tunggu paste diterapkan ke input sebelum memindahkan fokus, supaya
    // perpindahan fokus tidak membatalkan proses paste.
    window.requestAnimationFrame(() => focusField('detailCases'));
  }

  function focusFirstInvalid() {
    setSubmitted(true);
    setTouched(new Set(FIELD_ORDER));
    if (errorList.length) {
      refs[errorList[0].name]?.current?.focus();
    }
  }

  function statusInfo() {
    if (errorList.length) {
      const names = errorList.slice(0, 3).map((i) => i.label).join(', ') + (errorList.length > 3 ? ', dll.' : '');
      return {
        tone: 'incomplete',
        icon: '•',
        title: authenticated ? 'Belum siap disalin & disimpan' : 'Belum siap disalin',
        desc: `Lengkapi ${errorList.length} field: ${names}`,
      };
    }
    if (copyBusy) {
      return {
        tone: 'ready',
        icon: <ArrowRight size={14} strokeWidth={2.2} />,
        title: 'Menyalin & menyimpan…',
        desc: 'Case akan disimpan dengan status RECORDED.',
      };
    }
    if (authenticated && recordedPayload && recordedPayload === payloadText) {
      const copyOk = copiedPayload === payloadText;
      return {
        tone: 'copied',
        icon: <Check size={14} strokeWidth={2.5} />,
        title: copyOk ? 'Payload tersalin & case RECORDED' : 'Case tersimpan sebagai RECORDED',
        desc: copyOk
          ? `Case ${trimmed.merchant} tersimpan. Buka tab New Ticket, lalu klik bookmarklet Isi Tiket Zendesk.`
          : 'Payload tidak ada di clipboard. Gunakan dialog salin manual bila perlu.',
      };
    }
    if (copiedPayload && copiedPayload === payloadText) {
      return {
        tone: 'copied',
        icon: <Check size={14} strokeWidth={2.5} />,
        title: 'Payload sudah tersalin',
        desc: authenticated
          ? `Termasuk Nama Merchant: ${trimmed.merchant}. Klik ulang untuk menyalin ulang sekaligus menyimpan status RECORDED.`
          : `Termasuk Nama Merchant: ${trimmed.merchant}. Buka tab New Ticket, lalu klik bookmarklet Isi Tiket Zendesk.`,
      };
    }
    if (copiedPayload) {
      return {
        tone: 'ready',
        icon: <ArrowRight size={14} strokeWidth={2.2} />,
        title: authenticated ? 'Siap disalin ulang & disimpan' : 'Siap disalin ulang',
        desc: authenticated
          ? 'Ada perubahan yang belum disalin atau disimpan sebagai RECORDED.'
          : 'Ada perubahan yang belum disalin ke clipboard.',
      };
    }
    return {
      tone: 'ready',
      icon: <ArrowRight size={14} strokeWidth={2.2} />,
      title: authenticated ? 'Siap disalin & disimpan' : 'Siap disalin',
      desc: authenticated
        ? 'Semua field wajib lengkap. Case akan tersimpan dengan status RECORDED.'
        : 'Semua field wajib sudah lengkap.',
    };
  }

  async function handleCopyPayload() {
    if (!payload) {
      focusFirstInvalid();
      onToast('Lengkapi field yang ditandai sebelum menyalin payload.', 'error');
      return;
    }
    if (copyBusy || savingCase) return;

    if (!authenticated) {
      const ok = await onCopyText(
        payloadText,
        'Pilih semua teks payload, salin dengan Ctrl+C, lalu tempel secara manual saat bookmarklet memintanya.'
      );
      setSubmitted(false);
      if (!ok) {
        onToast('Clipboard tidak dapat diakses. Gunakan dialog salin manual.', 'error');
        return;
      }
      setCopiedPayload(payloadText);
      onToast(
        `Payload tersalin untuk Nama Merchant "${payload.fields.merchant}". Buka New Ticket, lalu klik bookmarklet di tab Zendesk.`,
        'success'
      );
      return;
    }

    setCopyBusy(true);
    try {
      const ok = await onCopyText(
        payloadText,
        'Pilih semua teks payload, salin dengan Ctrl+C, lalu tempel secara manual saat bookmarklet memintanya.'
      );
      setSubmitted(false);
      setCopiedPayload(ok ? payloadText : null);
      setRecordedPayload(null);
      const saved = await onSaveCase(payload, 'recorded', ok);
      if (saved) setRecordedPayload(payloadText);
    } finally {
      setCopyBusy(false);
    }
  }

  async function handleSaveClick() {
    if (!payload) {
      focusFirstInvalid();
      onToast('Lengkapi semua field wajib sebelum menyimpan case.', 'error');
      return;
    }
    if (copyBusy || savingCase) return;
    await onSaveCase(payload);
  }

  async function handleClearClipboard() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API tidak tersedia');
      await navigator.clipboard.writeText('');
    } catch {
      onToast('Clipboard tidak dapat dikosongkan otomatis. Kosongkan manual dari browser bila perlu.', 'error');
      return;
    }
    setCopiedPayload(null);
    onToast('Clipboard dikosongkan.', 'success');
  }

  function handleReset() {
    if (!window.confirm('Bersihkan semua data di formulir? Data yang belum disalin akan hilang.')) return;
    setValues(INITIAL_VALUES);
    setTouched(new Set());
    setSubmitted(false);
    setCopiedPayload(null);
    setRecordedPayload(null);
    onToast('Formulir dibersihkan. Clipboard tidak diubah.', 'info');
    refs.privyId.current?.focus();
  }

  async function handleCopyBookmarklet() {
    const ok = await onCopyText(
      bookmarkletHref,
      'Pilih semua kode bookmarklet, salin dengan Ctrl+C, lalu tempel sebagai URL bookmark di Chrome.'
    );
    if (ok) {
      setCopiedPayload(null);
      onToast('Kode bookmarklet tersalin. Tempel sebagai URL bookmark di Chrome.', 'success');
    } else {
      onToast('Clipboard tidak dapat diakses. Gunakan dialog salin manual.', 'error');
    }
  }

  const status = statusInfo();
  const actionsBusy = savingCase || copyBusy;
  const copyButtonLabel = authenticated
    ? (copyBusy ? 'Menyalin & menyimpan…' : 'Salin payload & simpan')
    : 'Salin payload';
  const saveButtonLabel = savingCase && !copyBusy ? 'Menyimpan…' : 'Simpan ke Case Management';

  return (
    <main id="main" className="shell layout">
      <div className="main-column">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">Recording</h1>
          {/* <p className="intro-text">
            {authenticated
              ? 'Isi field rutin, salin payload JSON sekaligus simpan case sebagai RECORDED, lalu jalankan bookmarklet di tab New Ticket.'
              : 'Isi field rutin, salin payload JSON, lalu jalankan bookmarklet di tab New Ticket.'}
          </p> */}
        </section>

        <form id="ticket-form" noValidate autoComplete="off" onSubmit={(e) => e.preventDefault()}>
          <div className="form-stack">
            <section className="card form-card" aria-labelledby="customer-heading">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="customer-heading">Data User</h2>
                  <p className="card-desc">Data User dan kategori tiket untuk form Zendesk.</p>
                </div>
              </div>

              <div className="form-grid">
                <div className="field">
                  <div className="label-row">
                    <label className="field-label" htmlFor="privyId">PrivyID</label>
                    <span className="optional-tag">Opsional</span>
                  </div>
                  <input
                    ref={refs.privyId}
                    className="input"
                    id="privyId"
                    type="text"
                    placeholder="Masukkan PrivyID"
                    autoComplete="off"
                    spellCheck={false}
                    value={values.privyId}
                    onChange={(e) => setValues((v) => ({ ...v, privyId: e.target.value }))}
                    onPaste={handleIdentityPaste}
                    onBlur={() => {
                      setValues((v) => ({ ...v, privyId: v.privyId.trim() }));
                      markTouched('privyId');
                    }}
                  />
                </div>

                <div className="field">
                  <div className="label-row">
                    <label className="field-label" htmlFor="nik">NIK/Passport/Ref</label>
                    <span className="optional-tag">Opsional</span>
                  </div>
                  <input
                    ref={refs.nik}
                    className="input"
                    id="nik"
                    type="text"
                    placeholder="16 digit NIK, nomor paspor atau Ref"
                    autoComplete="off"
                    spellCheck={false}
                    value={values.nik}
                    onChange={(e) => setValues((v) => ({ ...v, nik: e.target.value }))}
                    onPaste={handleIdentityPaste}
                    onBlur={() => {
                      setValues((v) => ({ ...v, nik: v.nik.trim() }));
                      markTouched('nik');
                    }}
                  />
                </div>

                <div className="field">
                  <div className="label-row">
                    <label className="field-label" htmlFor="phone">Nomor HP</label>
                    <span className="optional-tag">Opsional</span>
                  </div>
                  <input
                    ref={refs.phone}
                    className="input"
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="Contoh: 081234567890"
                    autoComplete="off"
                    value={values.phone}
                    onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
                    onPaste={handleIdentityPaste}
                    onBlur={() => {
                      setValues((v) => ({ ...v, phone: v.phone.trim() }));
                      markTouched('phone');
                    }}
                  />
                </div>

                <div className="field">
                  <div className="label-row">
                    <label className="field-label" htmlFor="email">Email</label>
                    <span className="optional-tag">Opsional</span>
                  </div>
                  <input
                    ref={refs.email}
                    className={`input${showError('email') ? ' is-invalid' : ''}`}
                    id="email"
                    type="email"
                    inputMode="email"
                    placeholder="nama@domain.com"
                    aria-describedby="email-hint"
                    aria-invalid={!!showError('email')}
                    autoComplete="off"
                    spellCheck={false}
                    value={values.email}
                    onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
                    onPaste={handleIdentityPaste}
                    onBlur={() => {
                      setValues((v) => ({ ...v, email: v.email.trim() }));
                      markTouched('email');
                    }}
                  />
                   
                  {showError('email') && <p className="field-error" id="email-error">{showError('email')}</p>}
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="detailCases">
                    Detail Cases <span className="required" aria-hidden="true">*</span>
                  </label>
                  <DetailCombobox
                    inputRef={refs.detailCases}
                    value={values.detailCases}
                    onChange={(next) => setValues((v) => ({ ...v, detailCases: next }))}
                    onBlurCommit={() => markTouched('detailCases')}
                    onSelect={() => focusField('caseOrigin')}
                    error={showError('detailCases')}
                    invalid={!!showError('detailCases')}
                  />
                 
                  {showError('detailCases') && (
                    <p className="field-error" id="detailCases-error">{showError('detailCases')}</p>
                  )}
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="caseOrigin">
                    Case Origin <span className="required" aria-hidden="true">*</span>
                  </label>
                  <div className="select-shell">
                    <select
                      ref={refs.caseOrigin}
                      className={`input select${!values.caseOrigin ? ' is-placeholder' : ''}${showError('caseOrigin') ? ' is-invalid' : ''}`}
                      id="caseOrigin"
                      aria-required="true"
                      aria-invalid={!!showError('caseOrigin')}
                      value={values.caseOrigin}
                      onChange={(e) => {
                        const next = e.target.value;
                        setValues((v) => ({ ...v, caseOrigin: next }));
                        markTouched('caseOrigin');
                        if (next) focusField('merchant');
                      }}
                    >
                      <option value="">Pilih Case Origin</option>
                      {CASE_ORIGINS.map((origin) => (
                        <option key={origin} value={origin}>{origin}</option>
                      ))}
                    </select>
                    <span className="select-chevron" aria-hidden="true">
                      <ChevronDown size={15} strokeWidth={2} />
                    </span>
                  </div>
                  {showError('caseOrigin') && <p className="field-error" id="caseOrigin-error">{showError('caseOrigin')}</p>}
                </div>

                <div className="field field--full">
                  <div className="label-row">
                    <label className="field-label" htmlFor="merchant">
                      Nama Merchant <span className="required" aria-hidden="true">*</span>
                    </label>
                   
                  </div>
                  <MerchantCombobox
                    inputRef={refs.merchant}
                    value={values.merchant}
                    onChange={(next) => setValues((v) => ({ ...v, merchant: next }))}
                    onBlurCommit={() => markTouched('merchant')}
                    onSelect={() => primaryActionRef.current?.focus()}
                    error={showError('merchant')}
                    invalid={!!showError('merchant')}
                  />
                  <p className="field-hint" id="merchant-hint">
                     
                    {trimmed.merchant && trimmed.merchant !== '-' ? ` Requester otomatis: ${buildRequesterName(trimmed.merchant)}.` : ''}
                  </p>
                  {showError('merchant') && <p className="field-error" id="merchant-error">{showError('merchant')}</p>}
                </div>
              </div>
            </section>

            <div className="form-footer">
              <button className="btn btn-ghost btn-sm" type="button" onClick={handleReset}>
                <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
                Bersihkan form
              </button>
              <span className="form-footer-note">* Data form tidak disimpan otomatis setelah halaman ditutup.</span>
            </div>
          </div>
        </form>
      </div>

      <aside className="side-column" aria-label="Aksi payload dan bookmarklet">
        <section className="card side-card action-card" aria-labelledby="send-heading">
          <div className="side-head">
            <h2 className="side-title" id="send-heading">Kirim ke Zendesk</h2>
            <span className="small-pill">4 langkah</span>
          </div>

          <ol className="flow-list">
            <li className="flow-step">
              <span className="flow-num" aria-hidden="true">1</span>
              {authenticated ? (
                <span>Isi formulir, lalu klik <strong>Salin payload &amp; simpan</strong>. Case otomatis tersimpan sebagai <strong>RECORDED</strong>.</span>
              ) : (
                <span>Isi formulir, lalu klik <strong>Salin payload</strong>.</span>
              )}
            </li>
            <li className="flow-step"><span className="flow-num" aria-hidden="true">2</span><span>Buka <strong>New Ticket</strong> dengan form <strong>General Ticket Form</strong>.</span></li>
            <li className="flow-step"><span className="flow-num" aria-hidden="true">3</span><span>Klik bookmarklet <strong>Isi Tiket Zendesk</strong> di tab bookmark.</span></li>
            <li className="flow-step"><span className="flow-num" aria-hidden="true">4</span><span>Periksa hasilnya, lengkapi field manual, lalu <strong>Submit manual</strong>.</span></li>
          </ol>

          <div className="status-box" data-tone={status.tone} aria-live="polite">
            <span className="status-icon" aria-hidden="true">{status.icon}</span>
            <div className="status-copy">
              <p className="status-title">{status.title}</p>
              <p className="status-desc">{status.desc}</p>
            </div>
          </div>

          <button
            ref={primaryActionRef}
            className="btn btn-primary btn-block"
            type="button"
            disabled={actionsBusy}
            onClick={handleCopyPayload}
          >
            <Copy size={16} strokeWidth={2} aria-hidden="true" />
            {copyButtonLabel}
          </button>

          <button
            className="btn btn-secondary btn-block"
            type="button"
            disabled={actionsBusy}
            onClick={handleSaveClick}
          >
            <Save size={16} strokeWidth={2} aria-hidden="true" />
            {saveButtonLabel}
          </button>

          <a
            className="btn btn-secondary btn-block"
            href="https://privy9414.zendesk.com/agent/tickets/new/1"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />
            Buka di Zendesk
          </a>

          <button className="text-btn action-clear" type="button" onClick={handleClearClipboard}>
            <Eraser size={15} strokeWidth={2} aria-hidden="true" />
            Kosongkan clipboard
          </button>

          {/* <p className="side-note">Bookmarklet tidak pernah menekan <strong>Submit</strong> atau menyimpan tiket.</p> */}
        </section>

        <section className="card side-card bookmarklet-card" aria-labelledby="bm-heading">
          <div className="side-head">
            <h2 className="side-title" id="bm-heading">Bookmarklet</h2>
            <span className="small-pill">Sekali pasang</span>
          </div>

          <a
            ref={bookmarkletLinkRef}
            className="bookmarklet-link"
            draggable="true"
            aria-describedby="bookmarklet-desc"
            onClick={(e) => {
              e.preventDefault();
              onToast('Seret tombol ini ke bilah bookmark Chrome — jangan diklik di halaman aplikasi.', 'info');
            }}
          >
            <span className="bookmarklet-icon" aria-hidden="true">
              <Bookmark size={15} strokeWidth={2} />
            </span>
            <span className="bookmarklet-label">Isi Tiket Zendesk</span>
            <span className="drag-hint" aria-hidden="true">
              <GripVertical size={15} strokeWidth={2} />
              Seret
            </span>
          </a>

          <p className="bookmarklet-desc" id="bookmarklet-desc">
            Seret tombol di atas ke <strong>tab bookmark Chrome</strong>. Saat berada di tab New Ticket, klik bookmark tersebut untuk membaca payload dari clipboard dan mengisi form.
          </p>

          <p className="bookmarklet-warning">
            <AlertTriangle size={15} strokeWidth={2} aria-hidden="true" />
            Jangan klik tombol ini dari halaman aplikasi - seret dulu ke bilah bookmark.
          </p>

          <button className="text-btn" type="button" onClick={handleCopyBookmarklet}>
            <Copy size={14} strokeWidth={2} aria-hidden="true" />
            Salin kode bookmarklet
          </button>

          <p className="side-note">Jika Chrome meminta izin clipboard, pilih <strong>Allow</strong>. Bila clipboard tidak terbaca, panel bookmarklet akan menampilkan kotak tempel manual.</p>
        </section>

        <section className="card side-card preview-card" aria-labelledby="preview-heading">
          <div className="preview-head">
            <h2 className="side-title" id="preview-heading">Pratinjau payload</h2>
            <span className="schema-tag">JSON</span>
          </div>
          <pre
            className={`payload-preview${payloadText ? '' : ' is-empty'}`}
            tabIndex={0}
            aria-label="Pratinjau payload JSON"
          >
            {payloadText || 'Lengkapi field wajib untuk melihat payload.'}
          </pre>
          <p className="preview-foot">
            <Lock size={13} strokeWidth={2} aria-hidden="true" />
            app: ticket-prep · schemaVersion: {SCHEMA_VERSION}
          </p>
        </section>
      </aside>
    </main>
  );
}
