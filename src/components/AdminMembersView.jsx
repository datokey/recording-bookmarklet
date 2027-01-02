import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import {
  createMember,
  createMemberPasswordLink,
  deactivateMember,
  listMembers,
} from '../lib/memberService';
import { formatJakartaDateTime } from '../lib/payloadValidator';

function SecretDialog({ result, onClose, onToast }) {
  // result.kind: 'password' | 'link'
  const dialogRef = useRef(null);
  const textareaRef = useRef(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (result) {
      setCopied(false);
      if (!dialog.open) dialog.showModal();
      setTimeout(() => {
        textareaRef.current?.focus();
        textareaRef.current?.select();
      }, 0);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [result]);

  async function handleCopy() {
    if (!result) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(result.value);
        setCopied(true);
        onToast?.('Disalin ke clipboard.', 'success');
        return;
      }
    } catch {
      // Fallback ke pemilihan manual di bawah.
    }
    textareaRef.current?.focus();
    textareaRef.current?.select();
    onToast?.('Clipboard tidak tersedia. Salin teks yang sudah dipilih secara manual.', 'info');
  }

  const isLink = result?.kind === 'link';
  const secretLabel = isLink
    ? 'Tautan atur kata sandi'
    : result?.passwordKind === 'temporary'
      ? 'Kata sandi sementara'
      : 'Kata sandi tetap';

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="member-secret-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="dialog-card">
        <h2 className="dialog-title" id="member-secret-title">
          {result?.title || 'Detail akun'}
        </h2>
        <p className="dialog-desc">{result?.description || ''}</p>
        <textarea
          ref={textareaRef}
          className="dialog-textarea dialog-textarea--secret"
          readOnly
          spellCheck={false}
          aria-label={secretLabel}
          value={result?.value || ''}
        />
        <div className="dialog-actions">
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
            Tutup
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={handleCopy}>
            {copied ? (
              <Check size={14} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Copy size={14} strokeWidth={2} aria-hidden="true" />
            )}
            {copied ? 'Tersalin' : 'Salin'}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function DeactivateMemberDialog({ member, onClose, onConfirm }) {
  const dialogRef = useRef(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (member) {
      setWorking(false);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [member]);

  async function handleConfirm() {
    if (!member || working) return;
    setWorking(true);
    try {
      await onConfirm(member);
    } finally {
      setWorking(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="deactivate-member-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="dialog-card">
        <h2 className="dialog-title" id="deactivate-member-title">Nonaktifkan anggota?</h2>
        <p className="dialog-desc">
          Anggota berikut tidak dapat login lagi dan seluruh sesinya akan dicabut. Data case milik anggota
          tetap tersimpan.
        </p>
        <p className="ws-delete-target">{member?.email || ''}</p>
        <div className="dialog-actions">
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose} disabled={working}>
            Batal
          </button>
          <button
            className="btn btn-danger btn-sm"
            type="button"
            disabled={working}
            onClick={handleConfirm}
          >
            {working ? 'Menonaktifkan…' : 'Nonaktifkan Anggota'}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default function AdminMembersView({ currentUserId, onToast }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const pageSize = 10;

  const [email, setEmail] = useState('');
  const [passwordKind, setPasswordKind] = useState('temporary');
  const [passwordMode, setPasswordMode] = useState('auto');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [creating, setCreating] = useState(false);

  const [result, setResult] = useState(null);
  const [linkBusyId, setLinkBusyId] = useState('');
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  // Debounce pencarian agar daftar tidak dimuat pada setiap ketikan.
  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return undefined;
    const timer = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, 320);
    return () => clearTimeout(timer);
  }, [searchInput, search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    listMembers({ search, page, pageSize })
      .then((data) => {
        if (cancelled) return;
        setItems(Array.isArray(data?.items) ? data.items : []);
        setTotal(Number(data?.total || 0));
      })
      .catch((err) => {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
        setError(err?.message || 'Gagal memuat daftar anggota.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [search, page, refreshTick]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  async function handleCreate(event) {
    event.preventDefault();
    if (creating) return;
    setFormError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setFormError('Email wajib diisi.');
      return;
    }
    if (passwordMode === 'manual') {
      if (!temporaryPassword) {
        setFormError('Kata sandi sementara wajib diisi.');
        return;
      }
      if (temporaryPassword.length < 8) {
        setFormError('Kata sandi sementara minimal 8 karakter.');
        return;
      }
      if (temporaryPassword.length > 200) {
        setFormError('Kata sandi sementara terlalu panjang.');
        return;
      }
    }

    setCreating(true);
    try {
      const isTemporary = passwordKind === 'temporary';
      const data = await createMember({
        email: trimmedEmail,
        temporaryPassword: passwordMode === 'manual' ? temporaryPassword : undefined,
        mustChangePassword: isTemporary,
      });
      const createdEmail = data?.member?.email || trimmedEmail;
      const createdMustChange =
        data?.member?.mustChangePassword === true || data?.mustChangePassword === true;
      setEmail('');
      setTemporaryPassword('');
      setPasswordMode('auto');
      setPasswordKind('temporary');
      setPage(1);
      setRefreshTick((tick) => tick + 1);
      onToast?.(`Akun anggota ${createdEmail} berhasil dibuat.`, 'success');
      setResult({
        kind: 'password',
        passwordKind: createdMustChange ? 'temporary' : 'permanent',
        title: createdMustChange ? 'Kata sandi sementara' : 'Kata sandi tetap',
        description: createdMustChange
          ? `Berikan kata sandi sementara untuk ${createdEmail} secara aman. Kata sandi ini hanya ditampilkan sekali dan wajib diganti saat login pertama.`
          : `Berikan kata sandi untuk ${createdEmail} secara aman. Kata sandi ini hanya ditampilkan sekali dan langsung berlaku tanpa kewajiban menggantinya saat login pertama.`,
        value: data?.temporaryPassword || '',
      });
    } catch (err) {
      setFormError(err?.message || 'Gagal membuat akun anggota.');
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateLink(member) {
    if (linkBusyId) return;
    setLinkBusyId(member.id);
    try {
      const data = await createMemberPasswordLink(member.id);
      setResult({
        kind: 'link',
        title: 'Tautan atur kata sandi',
        description: `Bagikan tautan ini kepada ${member.email}. Tautan hanya ditampilkan sekali dan tidak dikirim lewat email.`,
        value: data?.link || '',
      });
    } catch (err) {
      onToast?.(err?.message || 'Gagal membuat tautan atur kata sandi.', 'error');
    } finally {
      setLinkBusyId('');
    }
  }

  async function handleDeactivateConfirm(member) {
    try {
      await deactivateMember(member.id);
      setDeactivateTarget(null);
      setRefreshTick((tick) => tick + 1);
      onToast?.(`Anggota ${member.email} dinonaktifkan.`, 'success');
    } catch (err) {
      setDeactivateTarget(null);
      onToast?.(err?.message || 'Gagal menonaktifkan anggota.', 'error');
    }
  }

  return (
    <section className="shell ws-view" aria-labelledby="members-heading">
      <div className="ws-head">
        <div>
          <h1 className="ws-title" id="members-heading">Anggota</h1>
          <p className="ws-desc">
            Kelola akun anggota. Superadmin hanya mengelola akun, bukan case atau statistik milik anggota.
          </p>
        </div>
        <div className="ws-head-actions">
          {!loading && !error && <span className="ws-count">{total} anggota</span>}
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            onClick={() => setRefreshTick((tick) => tick + 1)}
          >
            <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
            Muat ulang
          </button>
        </div>
      </div>

      <div className="card form-card members-add-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Tambah anggota</h2>
            <p className="card-desc">
              Akun langsung aktif tanpa email verifikasi. Pilih apakah kata sandi awal berlaku sementara
              (wajib diganti saat login pertama) atau tetap.
            </p>
          </div>
          <span className="members-card-icon" aria-hidden="true">
            <UserPlus size={18} strokeWidth={2} />
          </span>
        </div>

        {formError && (
          <div className="auth-alert members-form-alert" role="alert">
            <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <form className="members-add-form" onSubmit={handleCreate} noValidate>
          <div className="field members-add-email">
            <label className="field-label" htmlFor="member-email">Email anggota</label>
            <input
              className="input"
              id="member-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="nama@domain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={creating}
              required
            />
          </div>

          <div className="field members-add-kind">
            <label className="field-label" htmlFor="member-password-kind">Jenis kata sandi</label>
            <select
              className="input select"
              id="member-password-kind"
              value={passwordKind}
              onChange={(e) => setPasswordKind(e.target.value)}
              disabled={creating}
            >
              <option value="temporary">Sementara — wajib diganti saat login pertama</option>
              <option value="permanent">Tetap — tidak wajib diganti</option>
            </select>
          </div>

          <div className="field members-add-mode">
            <label className="field-label" htmlFor="member-password-mode">Sumber kata sandi</label>
            <select
              className="input select"
              id="member-password-mode"
              value={passwordMode}
              onChange={(e) => setPasswordMode(e.target.value)}
              disabled={creating}
            >
              <option value="auto">Buat otomatis</option>
              <option value="manual">Isi manual</option>
            </select>
          </div>

          {passwordMode === 'manual' && (
            <div className="field members-add-password">
              <label className="field-label" htmlFor="member-temp-password">
                <KeyRound size={13} strokeWidth={2} aria-hidden="true" />
                Password manual
              </label>
              <input
                className="input"
                id="member-temp-password"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Minimal 8 karakter"
                value={temporaryPassword}
                onChange={(e) => setTemporaryPassword(e.target.value)}
                disabled={creating}
              />
              <p className="field-hint">Ditampilkan sekali setelah akun dibuat.</p>
            </div>
          )}

          <div className="members-add-actions">
            <button className="btn btn-primary" type="submit" disabled={creating}>
              <UserPlus size={16} strokeWidth={2} aria-hidden="true" />
              {creating ? 'Membuat akun…' : 'Tambah anggota'}
            </button>
          </div>
        </form>
      </div>

      <div className="card ws-toolbar members-toolbar">
        <div className="ws-search">
          <span className="members-search-icon" aria-hidden="true">
            <Search size={15} strokeWidth={2} />
          </span>
          <label className="sr-only" htmlFor="members-search">Cari anggota</label>
          <input
            className="input"
            id="members-search"
            type="search"
            placeholder="Cari berdasarkan email…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
      </div>

      {loading && !items.length ? (
        <div className="ws-empty">
          <p className="ws-empty-desc">Memuat daftar anggota.</p>
        </div>
      ) : error ? (
        <div className="ws-empty ws-empty--error">
          <p className="ws-empty-title">Gagal memuat anggota</p>
          <p className="ws-empty-desc">{error}</p>
          <button
            className="btn btn-primary btn-sm"
            type="button"
            onClick={() => setRefreshTick((tick) => tick + 1)}
          >
            Coba lagi
          </button>
        </div>
      ) : !items.length ? (
        <div className="ws-empty">
          <p className="ws-empty-title">
            {search ? 'Anggota tidak ditemukan' : 'Belum ada anggota'}
          </p>
          <p className="ws-empty-desc">
            {search
              ? 'Coba kata kunci email lain.'
              : 'Tambahkan akun anggota baru melalui formulir di atas.'}
          </p>
        </div>
      ) : (
        <>
          <div className="card members-table-card">
            <div className="members-table-wrap">
              <table className="members-table">
                <thead>
                  <tr>
                    <th scope="col">Email</th>
                    <th scope="col">Status</th>
                    <th scope="col">Dibuat</th>
                    <th scope="col" className="members-col-actions">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((member) => {
                    const isSuperadmin = member.role === 'superadmin';
                    const isSelf = member.id === currentUserId;
                    const canDeactivate = !isSuperadmin && member.isActive;
                    return (
                      <tr key={member.id}>
                        <td>
                          <div className="member-email-cell">
                            <span className="member-email">{member.email}</span>
                            <span className="member-badges">
                              {isSuperadmin && (
                                <span className="member-badge member-badge--superadmin">
                                  <ShieldCheck size={11} strokeWidth={2.2} aria-hidden="true" />
                                  Superadmin
                                </span>
                              )}
                              {isSelf && <span className="member-badge">Anda</span>}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className="member-status-cell">
                            <span
                              className={`member-badge ${
                                member.isActive
                                  ? 'member-badge--active'
                                  : 'member-badge--inactive'
                              }`}
                            >
                              {member.isActive ? 'Aktif' : 'Nonaktif'}
                            </span>
                            {member.mustChangePassword && (
                              <span className="member-badge member-badge--warning">
                                Wajib ganti kata sandi
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="member-created-cell">
                          {formatJakartaDateTime(member.createdAt)}
                        </td>
                        <td>
                          <div className="member-actions">
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              disabled={isSuperadmin || !member.isActive || linkBusyId === member.id}
                              onClick={() => handleCreateLink(member)}
                              title={
                                isSuperadmin
                                  ? 'Tidak tersedia untuk akun superadmin'
                                  : 'Buat tautan atur kata sandi sekali pakai'
                              }
                            >
                              <Link2 size={14} strokeWidth={2} aria-hidden="true" />
                              {linkBusyId === member.id ? 'Membuat…' : 'Buat ulang tautan'}
                            </button>
                            <button
                              className="btn btn-ghost btn-sm btn-danger-text"
                              type="button"
                              disabled={!canDeactivate}
                              onClick={() => setDeactivateTarget(member)}
                              title={
                                isSuperadmin
                                  ? 'Akun superadmin tidak dapat dinonaktifkan'
                                  : !member.isActive
                                    ? 'Akun sudah nonaktif'
                                    : 'Nonaktifkan akun anggota'
                              }
                            >
                              <UserX size={14} strokeWidth={2} aria-hidden="true" />
                              Nonaktifkan
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {totalPages > 1 && (
            <div className="ws-pagination">
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </button>
              <span className="ws-page-info">
                Halaman {page} dari {totalPages}
              </span>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
              </button>
            </div>
          )}
        </>
      )}

      <div className="members-hint">
        <Users size={14} strokeWidth={2} aria-hidden="true" />
        <span>
          Superadmin tidak dapat melihat case atau statistik anggota lain. Pendaftaran publik tetap aktif
          dan akun baru otomatis berperan anggota.
        </span>
      </div>

      <SecretDialog result={result} onClose={() => setResult(null)} onToast={onToast} />
      <DeactivateMemberDialog
        member={deactivateTarget}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={handleDeactivateConfirm}
      />
    </section>
  );
}
