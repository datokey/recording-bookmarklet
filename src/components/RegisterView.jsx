import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, UserPlus } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';

function safeRedirectTarget(value) {
  if (typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value === '/login' || value === '/register') return '/';
  return value;
}

export default function RegisterView() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');

  const target = safeRedirectTarget(location.state?.from);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Email wajib diisi.');
      return;
    }
    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await auth.register(trimmedEmail, password);
      if (result?.needsEmailConfirmation) {
        setRegisteredEmail(trimmedEmail);
        setNeedsConfirmation(true);
      } else {
        navigate(target, { replace: true });
      }
    } catch (err) {
      setError(err?.message || 'Gagal membuat akun. Coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="shell auth-page" id="main">
      <section className="card auth-card" aria-labelledby="register-heading">
        <div className="auth-card-head">
          <span className="auth-mark" aria-hidden="true">
            <UserPlus size={18} strokeWidth={2} />
          </span>
          <div>
            <h1 className="auth-title" id="register-heading">Daftar akun</h1>
            <p className="auth-desc">
              Buat akun untuk menyimpan dan mengelola case pribadi Anda.
            </p>
          </div>
        </div>

        {needsConfirmation ? (
          <div className="auth-success" role="status">
            <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
            <div>
              <p className="auth-success-title">Akun berhasil dibuat</p>
              <p className="auth-success-desc">
                Kami mengirim tautan konfirmasi ke <strong>{registeredEmail}</strong>.
                Buka tautan tersebut untuk mengaktifkan akun, lalu masuk.
              </p>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="auth-alert" role="alert">
                <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form className="ws-form" onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label className="field-label" htmlFor="register-email">Email</label>
                <input
                  className="input"
                  id="register-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="nama@domain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="register-password">Kata sandi</label>
                <input
                  className="input"
                  id="register-password"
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
                <label className="field-label" htmlFor="register-confirm">Konfirmasi kata sandi</label>
                <input
                  className="input"
                  id="register-confirm"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
                <UserPlus size={16} strokeWidth={2} aria-hidden="true" />
                {submitting ? 'Memproses…' : 'Daftar'}
              </button>
            </form>
          </>
        )}

        <div className="auth-foot">
          <p>
            Sudah punya akun?{' '}
            <Link className="auth-link" to="/login" state={{ from: location.state?.from }}>
              Masuk
            </Link>
          </p>
          <Link className="auth-link auth-link--muted" to="/">
            Kembali ke Case Recorder
            <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
