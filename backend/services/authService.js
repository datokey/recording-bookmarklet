import { getAuthClient } from '../config/supabase.js';
import { HttpError } from '../lib/http.js';
import {
  SESSION_TTL_SECONDS,
  createSession,
} from './sessionStore.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

export function validateCredentials(email, password, { requireStrong = false } = {}) {
  const normalized = normalizeEmail(email);
  if (!normalized || !EMAIL_RE.test(normalized)) {
    throw new HttpError(400, 'Masukkan alamat email yang valid.');
  }
  if (typeof password !== 'string' || !password) {
    throw new HttpError(400, 'Kata sandi wajib diisi.');
  }
  if (requireStrong && password.length < 8) {
    throw new HttpError(400, 'Kata sandi minimal 8 karakter.');
  }
  if (password.length > 200) {
    throw new HttpError(400, 'Kata sandi terlalu panjang.');
  }
  return { email: normalized, password };
}

export function publicUser(user) {
  return {
    id: user.id,
    email: user.email || '',
    createdAt: user.created_at || null,
  };
}

function mapAuthError(error) {
  const code = String(error?.code || error?.error_code || '');
  const status = Number(error?.status || 0);
  const message = String(error?.message || '');

  if (code === 'invalid_credentials' || status === 400 && /invalid login credentials/i.test(message)) {
    return new HttpError(401, 'Email atau kata sandi salah.');
  }
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message)) {
    return new HttpError(403, 'Email belum dikonfirmasi. Periksa kotak masuk email Anda.');
  }
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered|already been registered/i.test(message)) {
    return new HttpError(409, 'Email sudah terdaftar. Silakan masuk.');
  }
  if (code === 'weak_password' || /password should be|password is too weak/i.test(message)) {
    return new HttpError(400, 'Kata sandi terlalu lemah. Gunakan minimal 8 karakter.');
  }
  if (code === 'over_request_rate_limit' || status === 429 || /rate limit/i.test(message)) {
    return new HttpError(429, 'Terlalu banyak percobaan. Coba lagi beberapa saat lagi.');
  }
  if (code === 'signup_disabled') {
    return new HttpError(403, 'Pendaftaran akun sedang dinonaktifkan.');
  }
  if (code === 'email_address_invalid' || /invalid email/i.test(message)) {
    return new HttpError(400, 'Alamat email tidak valid.');
  }
  return new HttpError(502, 'Layanan autentikasi sedang bermasalah. Coba lagi nanti.');
}

async function persistSession(authSession) {
  if (!authSession?.user?.id || !authSession?.access_token || !authSession?.refresh_token) {
    throw new HttpError(502, 'Respons autentikasi tidak lengkap. Coba lagi.');
  }
  try {
    return await createSession({
      userId: authSession.user.id,
      email: authSession.user.email || '',
      accessToken: authSession.access_token,
      refreshToken: authSession.refresh_token,
    });
  } catch (err) {
    console.error('[auth] gagal menyimpan sesi:', err?.message || err);
    throw new HttpError(500, 'Gagal membuat sesi login. Coba lagi.');
  }
}

export async function login(emailInput, passwordInput) {
  const { email, password } = validateCredentials(emailInput, passwordInput);
  const { data, error } = await getAuthClient().auth.signInWithPassword({ email, password });
  if (error) throw mapAuthError(error);
  if (!data?.session || !data?.user) {
    throw new HttpError(401, 'Email atau kata sandi salah.');
  }
  const { token } = await persistSession(data.session);
  return { user: publicUser(data.user), token, maxAge: SESSION_TTL_SECONDS };
}

export async function register(emailInput, passwordInput, origin) {
  const { email, password } = validateCredentials(emailInput, passwordInput, { requireStrong: true });
  const redirectTo = `${String(origin || '').replace(/\/+$/, '')}/api/auth/confirm`;
  const { data, error } = await getAuthClient().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: redirectTo },
  });
  if (error) throw mapAuthError(error);

  // Dengan proteksi enumerasi email, Supabase dapat mengembalikan user tanpa identities.
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new HttpError(409, 'Email sudah terdaftar. Silakan masuk.');
  }

  if (data?.session && data?.user) {
    const { token } = await persistSession(data.session);
    return { user: publicUser(data.user), token, maxAge: SESSION_TTL_SECONDS, needsEmailConfirmation: false };
  }

  return {
    user: data?.user ? publicUser(data.user) : null,
    token: null,
    needsEmailConfirmation: true,
  };
}

export async function verifyEmailToken({ tokenHash, type, origin }) {
  if (!tokenHash) throw new HttpError(400, 'Token konfirmasi tidak ditemukan.');
  const otpType = type || 'email';
  const allowedTypes = ['signup', 'email', 'magiclink', 'recovery', 'invite', 'email_change'];
  if (!allowedTypes.includes(otpType)) throw new HttpError(400, 'Tipe konfirmasi tidak didukung.');

  const { data, error } = await getAuthClient().auth.verifyOtp({
    token_hash: tokenHash,
    type: otpType,
  });
  if (error || !data?.session) throw mapAuthError(error || {});
  const { token } = await persistSession(data.session);
  return { user: publicUser(data.user), token, maxAge: SESSION_TTL_SECONDS, origin };
}

export async function exchangeRefreshToken(refreshToken) {
  if (typeof refreshToken !== 'string' || !refreshToken) {
    throw new HttpError(400, 'Token sesi tidak ditemukan.');
  }
  const { data, error } = await getAuthClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data?.session) {
    throw new HttpError(401, 'Tautan konfirmasi tidak valid atau sudah kedaluwarsa.');
  }
  const { token } = await persistSession(data.session);
  return { user: publicUser(data.session.user), token, maxAge: SESSION_TTL_SECONDS };
}
