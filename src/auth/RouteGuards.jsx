import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';

export function AuthGate({ message = 'Memeriksa status login…' }) {
  return (
    <main className="shell auth-gate" aria-busy="true" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p className="auth-gate-text">{message}</p>
    </main>
  );
}

export function AuthErrorScreen({ message, onRetry }) {
  return (
    <main className="shell auth-gate">
      <div className="card auth-gate-card" role="alert">
        <p className="auth-gate-title">Tidak dapat memeriksa status login</p>
        <p className="auth-gate-desc">{message || 'Terjadi gangguan saat menghubungi server.'}</p>
        <button className="btn btn-primary btn-sm" type="button" onClick={onRetry}>
          Coba lagi
        </button>
      </div>
    </main>
  );
}

function safeRedirectTarget(value) {
  if (typeof value !== 'string') return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value === '/login' || value === '/register') return '/';
  return value;
}

export function ProtectedRoute({ children }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') return <AuthGate />;
  if (auth.status === 'error') {
    return <AuthErrorScreen message={auth.error} onRetry={auth.retry} />;
  }
  if (auth.status !== 'authenticated') {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return children;
}

export function SuperadminRoute({ children }) {
  const auth = useAuth();

  if (auth.status === 'loading') return <AuthGate />;
  if (auth.status === 'error') {
    return <AuthErrorScreen message={auth.error} onRetry={auth.retry} />;
  }
  if (auth.status !== 'authenticated' || auth.user?.role !== 'superadmin') {
    return <Navigate to="/" replace />;
  }
  return children;
}

export function PublicOnlyRoute({ children }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') return <AuthGate />;
  if (auth.status === 'error') {
    return <AuthErrorScreen message={auth.error} onRetry={auth.retry} />;
  }
  if (auth.status === 'authenticated') {
    return <Navigate to={safeRedirectTarget(location.state?.from)} replace />;
  }
  return children;
}
