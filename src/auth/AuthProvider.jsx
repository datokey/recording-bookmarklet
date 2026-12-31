import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '../lib/apiClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // status: 'loading' | 'authenticated' | 'anonymous' | 'error'
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  const checkSession = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setStatus('loading');
    setError('');
    try {
      const data = await apiFetch('/api/auth/me', { skipAuthEvent: true });
      if (requestIdRef.current !== requestId) return;
      const nextUser = data?.user || null;
      setUser(nextUser);
      setStatus(nextUser ? 'authenticated' : 'anonymous');
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setUser(null);
      setError(err?.message || 'Gagal memeriksa status login.');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  useEffect(() => {
    const onUnauthorized = () => {
      requestIdRef.current += 1;
      setUser(null);
      setError('');
      setStatus('anonymous');
    };
    window.addEventListener('ticket-prep:unauthorized', onUnauthorized);
    return () => window.removeEventListener('ticket-prep:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthEvent: true,
    });
    requestIdRef.current += 1;
    setUser(data.user);
    setStatus('authenticated');
    setError('');
    return data.user;
  }, []);

  const register = useCallback(async (email, password) => {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { email, password },
      skipAuthEvent: true,
    });
    if (data?.user && !data.needsEmailConfirmation) {
      requestIdRef.current += 1;
      setUser(data.user);
      setStatus('authenticated');
      setError('');
    }
    return data;
  }, []);

  const completeSession = useCallback(async (refreshToken) => {
    const data = await apiFetch('/api/auth/session', {
      method: 'POST',
      body: { refreshToken },
      skipAuthEvent: true,
    });
    requestIdRef.current += 1;
    setUser(data.user);
    setStatus('authenticated');
    setError('');
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', skipAuthEvent: true });
    requestIdRef.current += 1;
    setUser(null);
    setError('');
    setStatus('anonymous');
  }, []);

  const value = useMemo(() => ({
    status,
    user,
    error,
    login,
    register,
    logout,
    completeSession,
    retry: checkSession,
  }), [status, user, error, login, register, logout, completeSession, checkSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  return context;
}
