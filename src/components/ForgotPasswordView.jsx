import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Mail, Send } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';

export default function ForgotPasswordView() {
  const auth = useAuth();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');
  const [invalidLink, setInvalidLink] = useState(searchParams.get('status') === 'invalid');

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Email wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await auth.requestPasswordReset(trimmedEmail);
      setSentEmail(trimmedEmail);
      setInvalidLink(false);
      setSent(true);
    } catch (err) {
      setError(err?.message || 'Gagal mengirim tautan reset. Coba lagi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="shell auth-page" id="main">
      <section className="card auth-card" aria-labelledby="forgot-heading">
        <div className="auth-card-head">
          <span className="auth-mark" aria-hidden="true">
            <Mail size={18} strokeWidth={2} />
          </span>
          <div>
            <h1 className="auth-title" id="forgot-heading">Lupa kata sandi</h1>
            <p className="auth-desc">
              Masukkan email akun Anda. Kami akan mengirim tautan untuk mengatur ulang kata sandi.
            </p>
          </div>
        </div>

        {sent ? (
          <>
            <div className="auth-success" role="status">
              <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
              <div>
                <p className="auth-success-title">Periksa email Anda</p>
                <p className="auth-success-desc">
                  Jika email tersebut terdaftar, kami telah mengirim tautan untuk mengatur ulang
                  kata sandi ke <strong>{sentEmail}</strong>. Periksa kotak masuk dan folder spam.
                  Tautan hanya berlaku untuk waktu terbatas.
                </p>
              </div>
            </div>
            <button
              className="btn btn-secondary btn-block"
              type="button"
              onClick={() => {
                setSent(false);
                setError('');
                setInvalidLink(false);
              }}
            >
              Gunakan email lain
            </button>
          </>
        ) : (
          <>
            {invalidLink && !error && (
              <div className="auth-alert" role="alert">
                <AlertCircle size={16} strokeWidth={2} aria-hidden="true" />
                <span>
                  Tautan reset kata sandi tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.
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
                <label className="field-label" htmlFor="forgot-email">Email</label>
                <input
                  className="input"
                  id="forgot-email"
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

              <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
                <Send size={16} strokeWidth={2} aria-hidden="true" />
                {submitting ? 'Mengirim…' : 'Kirim tautan reset'}
              </button>
            </form>
          </>
        )}

        <div className="auth-foot">
          <p>
            Ingat kata sandi Anda?{' '}
            <Link className="auth-link" to="/login">
              Masuk
            </Link>
          </p>
          <Link className="auth-link auth-link--muted" to="/">
            <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
            Kembali ke Case Recorder
          </Link>
        </div>
      </section>
    </main>
  );
}
