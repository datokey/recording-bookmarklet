import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, KeyRound, ShieldAlert } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';

export default function ChangePasswordView() {
  const auth = useAuth();
  const navigate = useNavigate();
  const mustChange = auth.user?.mustChangePassword === true;

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');

    if (!password) {
      setError('Kata sandi baru wajib diisi.');
      return;
    }
    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (password.length > 200) {
      setError('Kata sandi terlalu panjang.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      await auth.changePassword(password);
      navigate('/login?reset=success', { replace: true });
    } catch (err) {
      setError(err?.message || 'Gagal memperbarui kata sandi. Coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="shell auth-page" id="main">
      <section className="card auth-card" aria-labelledby="change-password-heading">
        <div className="auth-card-head">
          <span className="auth-mark" aria-hidden="true">
            <KeyRound size={18} strokeWidth={2} />
          </span>
          <div>
            <h1 className="auth-title" id="change-password-heading">Ganti kata sandi</h1>
            <p className="auth-desc">
              {mustChange
                ? 'Anda masuk dengan kata sandi sementara. Buat kata sandi baru sebelum melanjutkan.'
                : `Perbarui kata sandi untuk akun ${auth.user?.email || 'Anda'}.`}
            </p>
          </div>
        </div>

        {mustChange && (
          <div className="auth-notice" role="status">
            <ShieldAlert size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              Kata sandi sementara hanya berlaku untuk login pertama. Setelah diganti, Anda akan
              diminta masuk kembali dengan kata sandi baru.
            </span>
          </div>
        )}

        {error && (
          <div className="auth-alert" role="alert">
            <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form className="ws-form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="field-label" htmlFor="change-password-new">Kata sandi baru</label>
            <input
              className="input"
              id="change-password-new"
              type="password"
              autoComplete="new-password"
              placeholder="Minimal 8 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
            <p className="field-hint">Minimal 8 karakter dan berbeda dari kata sandi sebelumnya.</p>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="change-password-confirm">
              Konfirmasi kata sandi baru
            </label>
            <input
              className="input"
              id="change-password-confirm"
              type="password"
              autoComplete="new-password"
              placeholder="Ulangi kata sandi baru"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>
          <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
            <KeyRound size={16} strokeWidth={2} aria-hidden="true" />
            {submitting ? 'Menyimpan…' : 'Simpan kata sandi baru'}
          </button>
        </form>

        {!mustChange && (
          <div className="auth-foot">
            <Link className="auth-link" to="/settings">
              <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
              Kembali ke Settings
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
