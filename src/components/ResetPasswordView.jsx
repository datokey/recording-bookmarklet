import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, KeyRound } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';

export default function ResetPasswordView() {
  const auth = useAuth();
  const navigate = useNavigate();
  const checkPasswordResetSession = auth.checkPasswordResetSession;

  const [status, setStatus] = useState('checking');
  const [checkTick, setCheckTick] = useState(0);
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStatus('checking');
    setError('');

    checkPasswordResetSession()
      .then((data) => {
        if (cancelled) return;
        setStatus(data?.valid ? 'ready' : 'invalid');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setError(err?.message || 'Gagal memeriksa tautan reset. Coba lagi.');
      });

    return () => {
      cancelled = true;
    };
  }, [checkPasswordResetSession, checkTick]);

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
      await auth.resetPassword(password);
      navigate('/login?reset=success', { replace: true });
    } catch (err) {
      if (err?.status === 401) {
        setStatus('invalid');
        setError('');
      } else {
        setError(err?.message || 'Gagal memperbarui kata sandi. Coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="shell auth-page" id="main">
      <section className="card auth-card" aria-labelledby="reset-heading">
        <div className="auth-card-head">
          <span className="auth-mark" aria-hidden="true">
            <KeyRound size={18} strokeWidth={2} />
          </span>
          <div>
            <h1 className="auth-title" id="reset-heading">Atur ulang kata sandi</h1>
            <p className="auth-desc">
              Masukkan kata sandi baru untuk akun Anda.
            </p>
          </div>
        </div>

        {status === 'checking' && (
          <div className="auth-inline-loading" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Memeriksa tautan reset…</span>
          </div>
        )}

        {status === 'invalid' && (
          <>
            <div className="auth-alert" role="alert">
              <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
              <span>
                Tautan reset kata sandi tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.
              </span>
            </div>
            <Link className="btn btn-primary btn-block" to="/forgot-password">
              Minta tautan baru
            </Link>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="auth-alert" role="alert">
              <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              className="btn btn-secondary btn-block"
              type="button"
              onClick={() => setCheckTick((tick) => tick + 1)}
            >
              Coba lagi
            </button>
          </>
        )}

        {status === 'ready' && (
          <>
            {error && (
              <div className="auth-alert" role="alert">
                <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form className="ws-form" onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label className="field-label" htmlFor="reset-password">Kata sandi baru</label>
                <input
                  className="input"
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Minimal 8 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
                <p className="field-hint">Minimal 8 karakter.</p>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="reset-confirm">Konfirmasi kata sandi baru</label>
                <input
                  className="input"
                  id="reset-confirm"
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
          </>
        )}

        <div className="auth-foot">
          <Link className="auth-link" to="/login">
            <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
            Kembali ke halaman masuk
          </Link>
        </div>
      </section>
    </main>
  );
}
