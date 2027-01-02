import { Link } from 'react-router-dom';
import { KeyRound, LogOut, ShieldCheck, User } from 'lucide-react';

export default function SettingsView({ user, onLogout, logoutPending }) {
  return (
    <section className="shell ws-view" aria-labelledby="settings-heading">
      <div className="ws-head">
        <div>
          <h1 className="ws-title" id="settings-heading">Settings</h1>
          <p className="ws-desc">
            Informasi akun Anda. Kredensial Supabase hanya disimpan di server, bukan di browser.
          </p>
        </div>
      </div>

      <div className="settings-grid">
        <div className="card form-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Akun</h2>
              <p className="card-desc">Anda masuk sebagai pengguna berikut.</p>
            </div>
          </div>
          <div className="account-list">
            <div className="account-row">
              <span className="account-label">
                <User size={14} strokeWidth={2} aria-hidden="true" />
                Email
              </span>
              <span className="account-value">{user?.email || '—'}</span>
            </div>
            <div className="account-row">
              <span className="account-label">
                <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
                Peran
              </span>
              <span className="account-value">
                {user?.role === 'superadmin' ? 'Superadmin' : 'Anggota'}
              </span>
            </div>
            <div className="account-row">
              <span className="account-label">
                <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
                ID Pengguna
              </span>
              <span className="account-value account-value--mono">{user?.id || '—'}</span>
            </div>
          </div>
          <div className="ws-form-actions">
            <Link className="btn btn-secondary btn-sm" to="/change-password">
              <KeyRound size={14} strokeWidth={2} aria-hidden="true" />
              Ganti kata sandi
            </Link>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={onLogout}
              disabled={logoutPending}
            >
              <LogOut size={14} strokeWidth={2} aria-hidden="true" />
              {logoutPending ? 'Keluar…' : 'Keluar'}
            </button>
          </div>
        </div>

        <div className="card form-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Privasi data</h2>
              <p className="card-desc">Setiap pengguna hanya dapat melihat dan mengelola case miliknya sendiri.</p>
            </div>
          </div>
          <p className="card-desc">
            Sesi login disimpan dalam cookie HttpOnly dan divalidasi di backend. Daftar case, perubahan case, dan
            statistik diproses melalui API backend dengan identitas dari sesi Anda.
          </p>
        </div>
      </div>
    </section>
  );
}
