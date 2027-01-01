import { Check, ClipboardCheck, RefreshCw } from 'lucide-react';
import { formatJakartaDateTime, resolveCaseIdentifier } from '../lib/payloadValidator';

export default function CasesView({
  configured,
  authenticated,
  cases,
  total,
  loading,
  error,
  filters,
  onFilterChange,
  onRefresh,
  onGoSettings,
  onCopyCase,
  onToggleStatus,
  onEditCase,
  onDeleteCase,
  lastCopiedCaseId,
  lastCopiedAt,
}) {
  const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));

  return (
    <section className="shell ws-view" aria-labelledby="cases-heading">
      <div className="ws-head">
        <div>
          <h1 className="ws-title" id="cases-heading">Case Management</h1>
          <p className="ws-desc">
           Kelola PrivyID tersimpan, status recording Zendesk, edit, atau hapus case.
          </p>
        </div>
        <div className="ws-head-actions">
          {configured && authenticated && !loading && !error && (
            <span className="ws-count">{total} case aktif</span>
          )}
          <button className="btn btn-secondary btn-sm" type="button" onClick={onRefresh}>
            <RefreshCw size={14} strokeWidth={2} aria-hidden="true" />
            Muat ulang
          </button>
        </div>
      </div>

      <div className="card ws-toolbar">
        <div className="ws-search">
          <label className="sr-only" htmlFor="cases-search">Cari case</label>
          <input
            className="input"
            id="cases-search"
            type="search"
            placeholder="Cari PrivyID, Nama Merchant, atau Case Title."
            value={filters.search}
            onChange={(e) => onFilterChange({ search: e.target.value, page: 1 })}
          />
        </div>
        <div className="ws-filters">
          <label className="sr-only" htmlFor="cases-status-filter">Filter status</label>
          <select
            className="input select"
            id="cases-status-filter"
            value={filters.status}
            onChange={(e) => onFilterChange({ status: e.target.value, page: 1 })}
          >
            <option value="all">Semua status</option>
            <option value="pending">PENDING</option>
            <option value="recorded">RECORDED</option>
          </select>
          <label className="sr-only" htmlFor="cases-date-filter">Filter tanggal dibuat</label>
          <input
            className="input"
            id="cases-date-filter"
            type="date"
            aria-label="Filter tanggal dibuat (Asia/Jakarta)"
            value={filters.date}
            disabled={filters.showAllDates}
            onChange={(e) => onFilterChange({ date: e.target.value, page: 1 })}
          />
          <label className="ws-check" htmlFor="cases-show-all">
            <input
              id="cases-show-all"
              type="checkbox"
              checked={!!filters.showAllDates}
              onChange={(e) => onFilterChange({ showAllDates: e.target.checked, page: 1 })}
            />
            <span>Semua record</span>
          </label>
          <label className="sr-only" htmlFor="cases-sort">Urutkan</label>
          <select
            className="input select"
            id="cases-sort"
            value={filters.sort}
            onChange={(e) => onFilterChange({ sort: e.target.value, page: 1 })}
          >
            <option value="newest">Terbaru</option>
            <option value="oldest">Terlama</option>
          </select>
        </div>
      </div>

      {!configured ? (
        <div className="ws-empty">
          <p className="ws-empty-title">Supabase belum dikonfigurasi</p>
          <p className="ws-empty-desc">
            Penyimpanan case belum tersedia sampai API backend diimplementasikan.
          </p>
          <button className="btn btn-primary btn-sm" type="button" onClick={onGoSettings}>
            Buka Settings
          </button>
        </div>
      ) : !authenticated ? (
        <div className="ws-empty">
          <p className="ws-empty-title">Belum masuk (Sign In)</p>
          <p className="ws-empty-desc">
            Masuk dengan akun Anda di tab Settings untuk melihat, mengedit, dan mengelola case Anda (dilindungi RLS).
          </p>
          <button className="btn btn-primary btn-sm" type="button" onClick={onGoSettings}>
            Buka Settings
          </button>
        </div>
      ) : loading ? (
        <div className="ws-empty">
          <p className="ws-empty-desc">Memuat daftar case…</p>
        </div>
      ) : error ? (
        <div className="ws-empty ws-empty--error">
          <p className="ws-empty-title">Gagal memuat case</p>
          <p className="ws-empty-desc">{error}</p>
        </div>
      ) : !cases.length ? (
        <div className="ws-empty">
          <p className="ws-empty-title">Tidak ada case ditemukan</p>
          <p className="ws-empty-desc">
            Simpan payload dari tab Case Recorder atau sesuaikan filter pencarian Anda.
          </p>
        </div>
      ) : (
        <>
          <div className="cases-grid">
            {cases.map((c) => {
              const isRecorded = c.recording_status === 'recorded';
              const isLastCopied = !!lastCopiedCaseId && c.id === lastCopiedCaseId;
              return (
                <article key={c.id} className={`card case-card${isLastCopied ? ' is-last-copied' : ''}`}>
                  <div className="case-card-top">
                    <div className="case-id-group">
                      <span className="case-privy">{resolveCaseIdentifier(c)}</span>
                      <span className="case-merchant">{c.merchant_name}</span>
                    </div>
                    <div className="case-card-badges">
                      {isLastCopied && (
                        <span className="copied-badge">
                          <ClipboardCheck size={11} strokeWidth={2.2} aria-hidden="true" />
                          Terakhir disalin
                        </span>
                      )}
                      <span className={`status-pill status-pill--${isRecorded ? 'recorded' : 'pending'}`}>
                        <span className="status-pill-dot" aria-hidden="true">
                          {isRecorded ? <Check size={11} strokeWidth={3} /> : '•'}
                        </span>
                        {isRecorded ? 'RECORDED' : 'PENDING'}
                      </span>
                    </div>
                  </div>
                  <h3 className="case-title">{c.case_title}</h3>
                  {c.case_details && <p className="case-details">{c.case_details}</p>}
                  <div className="case-meta">
                    <span><strong>Created:</strong> {formatJakartaDateTime(c.created_at)}</span>
                    <span><strong>Updated:</strong> {formatJakartaDateTime(c.updated_at)}</span>
                    {isRecorded && c.recorded_at && (
                      <span><strong>Recorded:</strong> {formatJakartaDateTime(c.recorded_at)}</span>
                    )}
                    {isLastCopied && lastCopiedAt && (
                      <span className="case-copied-meta">
                        <strong>Disalin:</strong> {formatJakartaDateTime(lastCopiedAt)}
                      </span>
                    )}
                  </div>
                  <div className="case-actions">
                    <button className="btn btn-primary btn-sm" type="button" onClick={() => onCopyCase(c)}>
                      {isLastCopied ? 'Disalin' : 'Copy Payload'}
                    </button>
                    <button
                      className={`btn ${isRecorded ? 'btn-ghost' : 'btn-secondary'} btn-sm`}
                      type="button"
                      onClick={() => onToggleStatus(c)}
                    >
                      {isRecorded ? 'Mark as Pending' : 'Mark as Recorded'}
                    </button>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => onEditCase(c)}>
                      Edit
                    </button>
                    <button
                      className="btn btn-ghost btn-sm btn-danger-text"
                      type="button"
                      onClick={() => onDeleteCase(c)}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="ws-pagination">
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={filters.page <= 1}
                onClick={() => onFilterChange({ page: filters.page - 1 })}
              >
                Sebelumnya
              </button>
              <span className="ws-page-info">
                Halaman {filters.page} dari {totalPages}
              </span>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={filters.page >= totalPages}
                onClick={() => onFilterChange({ page: filters.page + 1 })}
              >
                Berikutnya
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
