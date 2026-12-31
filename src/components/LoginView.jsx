import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Lock, LogIn } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';

function safeRedirectTarget(value) {
  if (typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value === '/login' || value === '/register') return '/';
  return value;
}

export default function LoginView() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [exchanging, setExchanging] = useState(false);
  const hashHandledRef = useRef(false);

  const confirmInvalid = searchParams.get('confirm') === 'invalid';
  const target = safeRedirectTarget(location.state?.from);

  // Dukung template email default Supabase yang mengirim token di fragmen URL.
  useEffect(() => {
    if (hashHandledRef.current) return;
    hashHandledRef.current = true;

    const rawHash = window.location.hash.replace(/^#/, '');
    if (!rawHash) return;

    const params = new URLSearchParams(rawHash);
    const refreshToken = params.get('refresh_token');
    if (!refreshToken) return;

    // Bersihkan token dari URL sebelum diproses.
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    setExchanging(true);
    auth
      .completeSession(refreshToken)
      .then(() => navigate('/', { replace: true }))
      .catch(() => {
        setError('Tautan konfirmasi tidak valid atau sudah kedaluwarsa. Silakan masuk atau daftar ulang.');
      })
      .finally(() => setExchanging(false));
  }, [auth, navigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Email wajib diisi.');
      return;
    }
    if (!password) {
      setError('Kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await auth.login(trimmedEmail, password);
      navigate(target, { replace: true });
    } catch (err) {
      setError(err?.message || 'Gagal masuk. Coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="shell auth-page" id="main">
      <section className="card auth-card" aria-labelledby="login-heading">
        <div className="auth-card-head">
          <span className="auth-mark" aria-hidden="true">
            <Lock size={18} strokeWidth={2} />
          </span>
          <div>
            <h1 className="auth-title" id="login-heading">Masuk</h1>
            <p className="auth-desc">
              Masuk untuk menyimpan case, melihat daftar case, dan statistik milik Anda.
            </p>
          </div>
        </div>

        {(confirmInvalid || error) && (
          <div className="auth-alert" role="alert">
            <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
            <span>
              {error || 'Tautan konfirmasi tidak valid atau sudah kedaluwarsa. Silakan masuk atau daftar ulang.'}
            </span>
          </div>
        )}

        {exchanging ? (
          <div className="auth-inline-loading" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Menyelesaikan konfirmasi akun…</span>
          </div>
        ) : (
          <form className="ws-form" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="login-email">Email</label>
              <input
                className="input"
                id="login-email"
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
              <label className="field-label" htmlFor="login-password">Kata sandi</label>
              <input
                className="input"
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="Masukkan kata sandi"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
              <LogIn size={16} strokeWidth={2} aria-hidden="true" />
              {submitting ? 'Memproses…' : 'Masuk'}
            </button>
          </form>
        )}

        <div className="auth-foot">
          <p>
            Belum punya akun?{' '}
            <Link className="auth-link" to="/register" state={{ from: location.state?.from }}>
              Daftar sekarang
            </Link>
          </p>
          <Link className="auth-link auth-link--muted" to="/">
            Lanjut tanpa akun ke Case Recorder
            <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
