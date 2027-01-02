import { getAuthClient } from '../config/supabase.js';
import { HttpError } from '../lib/http.js';
import {
  SESSION_TTL_SECONDS,
  createSession,
  deleteSessionsByUserId,
} from './sessionStore.js';
import {
  findProfileByEmail,
  getUserProfile,
  isMissingProfileTableError,
  updateUserProfile,
} from './userProfileService.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_RESET_INVALID_MESSAGE =
  'Tautan reset kata sandi tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.';
const ACCOUNT_DISABLED_MESSAGE =
  'Akun Anda telah dinonaktifkan. Hubungi superadmin untuk informasi lebih lanjut.';

export function normalizeEmail(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

export function validateEmail(emailInput) {
  const normalized = normalizeEmail(emailInput);
  if (!normalized || !EMAIL_RE.test(normalized)) {
    throw new HttpError(400, 'Masukkan alamat email yang valid.');
  }
  return normalized;
}

export function validateNewPassword(passwordInput) {
  if (typeof passwordInput !== 'string' || !passwordInput) {
    throw new HttpError(400, 'Kata sandi baru wajib diisi.');
  }
  if (passwordInput.length < 8) {
    throw new HttpError(400, 'Kata sandi minimal 8 karakter.');
  }
  if (passwordInput.length > 200) {
    throw new HttpError(400, 'Kata sandi terlalu panjang.');
  }
  return passwordInput;
}

export function validateCredentials(email, password, { requireStrong = false } = {}) {
  const normalized = validateEmail(email);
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

export function publicUser(user, profile) {
  return {
    id: user.id,
    email: user.email || '',
    createdAt: user.created_at || null,
    role: profile?.role === 'superadmin' ? 'superadmin' : 'member',
    mustChangePassword: profile?.mustChangePassword === true,
  };
}

async function loadActiveProfile(userId, email) {
  const profile = await getUserProfile(userId, email || '');
  if (!profile.isActive) throw new HttpError(403, ACCOUNT_DISABLED_MESSAGE);
  return profile;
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

function mapPasswordChangeError(error) {
  const code = String(error?.code || error?.error_code || '');
  const status = Number(error?.status || 0);
  const message = String(error?.message || '');
  if (code === 'same_password' || /same password|different from the old password/i.test(message)) {
    return new HttpError(400, 'Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya.');
  }
  if (code === 'weak_password' || /password should be|password is too weak/i.test(message)) {
    return mapAuthError(error);
  }
  if (status === 401 || code === 'session_not_found' || /session.*not found|jwt expired/i.test(message)) {
    return new HttpError(401, 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.');
  }
  return mapAuthError(error || {});
}

function mapPasswordResetError(error, { verifying = false } = {}) {
  const code = String(error?.code || error?.error_code || '');
  const status = Number(error?.status || 0);
  const message = String(error?.message || '');

  if (code === 'over_request_rate_limit' || status === 429 || /rate limit/i.test(message)) {
    return mapAuthError(error);
  }
  if (code === 'same_password' || /same password|different from the old password/i.test(message)) {
    return new HttpError(400, 'Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya.');
  }
  if (code === 'weak_password' || /password should be|password is too weak/i.test(message)) {
    return mapAuthError(error);
  }
  if (
    ['otp_expired', 'bad_otp', 'flow_state_expired', 'flow_state_not_found', 'session_not_found'].includes(code) ||
    [400, 401, 403, 404].includes(status) ||
    /expired|invalid/i.test(message)
  ) {
    return new HttpError(verifying ? 400 : 401, PASSWORD_RESET_INVALID_MESSAGE);
  }
  return mapAuthError(error || {});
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
  const authClient = getAuthClient();
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error) throw mapAuthError(error);
  if (!data?.session || !data?.user) {
    throw new HttpError(401, 'Email atau kata sandi salah.');
  }
  const profile = await getUserProfile(data.user.id, data.user.email);
  if (!profile.isActive) {
    try {
      await authClient.auth.signOut({ scope: 'local' });
    } catch {
      /* ignore */
    }
    throw new HttpError(403, ACCOUNT_DISABLED_MESSAGE);
  }
  const { token } = await persistSession(data.session);
  return { user: publicUser(data.user, profile), token, maxAge: SESSION_TTL_SECONDS };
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
    const profile = await getUserProfile(data.user.id, data.user.email);
    if (!profile.isActive) throw new HttpError(403, ACCOUNT_DISABLED_MESSAGE);
    const { token } = await persistSession(data.session);
    return {
      user: publicUser(data.user, profile),
      token,
      maxAge: SESSION_TTL_SECONDS,
      needsEmailConfirmation: false,
    };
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
  const allowedTypes = ['signup', 'email', 'magiclink', 'invite', 'email_change'];
  if (!allowedTypes.includes(otpType)) throw new HttpError(400, 'Tipe konfirmasi tidak didukung.');

  const { data, error } = await getAuthClient().auth.verifyOtp({
    token_hash: tokenHash,
    type: otpType,
  });
  if (error || !data?.session) throw mapAuthError(error || {});
  const profile = await loadActiveProfile(data.user?.id, data.user?.email);
  const { token } = await persistSession(data.session);
  return { user: publicUser(data.user, profile), token, maxAge: SESSION_TTL_SECONDS, origin };
}

export async function requestPasswordReset(emailInput, origin) {
  const email = validateEmail(emailInput);
  try {
    const profile = await findProfileByEmail(email);
    if (profile && !profile.isActive) return { ok: true };
  } catch (err) {
    console.error('[auth] gagal memeriksa status akun untuk reset:', err?.message || err);
  }
  const base = String(origin || '').replace(/\/+$/, '');
  // Template kustom memakai {{ .SiteURL }} menuju endpoint backend. Template
  // default Supabase memakai redirectTo ini dan mengirim token di fragmen URL
  // ke halaman utama, lalu ditangani exchangePasswordResetToken().
  const redirectTo = `${base}/`;
  const { error } = await getAuthClient().auth.resetPasswordForEmail(email, { redirectTo });
  if (!error) return { ok: true };

  // Jangan membocorkan apakah sebuah email terdaftar.
  const code = String(error.code || error.error_code || '');
  const message = String(error.message || '');
  if (code === 'user_not_found' || /user not found|email not found/i.test(message)) {
    return { ok: true };
  }
  throw mapAuthError(error);
}

export async function verifyPasswordResetToken({ tokenHash, type }) {
  if (!tokenHash) throw new HttpError(400, PASSWORD_RESET_INVALID_MESSAGE);
  const otpType = type || 'recovery';
  if (otpType !== 'recovery') throw new HttpError(400, PASSWORD_RESET_INVALID_MESSAGE);

  const { data, error } = await getAuthClient().auth.verifyOtp({
    token_hash: tokenHash,
    type: 'recovery',
  });
  if (
    error ||
    !data?.session?.access_token ||
    !data?.session?.refresh_token ||
    !data?.user?.id
  ) {
    throw mapPasswordResetError(error || {}, { verifying: true });
  }
  await loadActiveProfile(data.user.id, data.user.email);
  return {
    userId: data.user.id,
    email: data.user.email || '',
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  };
}

export async function exchangePasswordResetToken(refreshToken) {
  if (typeof refreshToken !== 'string' || !refreshToken) {
    throw new HttpError(401, PASSWORD_RESET_INVALID_MESSAGE);
  }
  const { data, error } = await getAuthClient().auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (
    error ||
    !data?.session?.access_token ||
    !data?.session?.refresh_token ||
    !data?.user?.id
  ) {
    throw mapPasswordResetError(error || { status: 401 }, { verifying: false });
  }
  await loadActiveProfile(data.user.id, data.user.email);
  return {
    userId: data.user.id,
    email: data.user.email || '',
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  };
}

export async function completePasswordReset(passwordInput, resetSession) {
  if (
    !resetSession?.userId ||
    !resetSession?.accessToken ||
    !resetSession?.refreshToken
  ) {
    throw new HttpError(401, PASSWORD_RESET_INVALID_MESSAGE);
  }
  const password = validateNewPassword(passwordInput);
  await loadActiveProfile(resetSession.userId, resetSession.email);
  const client = getAuthClient();

  const { data: sessionData, error: sessionError } = await client.auth.setSession({
    access_token: resetSession.accessToken,
    refresh_token: resetSession.refreshToken,
  });
  if (sessionError || !sessionData?.session || !sessionData?.user) {
    throw mapPasswordResetError(sessionError || { status: 401 }, { verifying: false });
  }
  if (sessionData.user.id !== resetSession.userId) {
    throw new HttpError(401, PASSWORD_RESET_INVALID_MESSAGE);
  }

  const { data, error } = await client.auth.updateUser({ password });
  if (error || !data?.user) {
    throw mapPasswordResetError(error || {}, { verifying: false });
  }
  try {
    await updateUserProfile(data.user.id, { must_change_password: false });
  } catch (profileError) {
    if (!isMissingProfileTableError(profileError)) {
      console.error('[auth] gagal memperbarui status wajib ganti kata sandi:', profileError?.message || profileError);
    }
  }

  // Password sudah berubah. Pencabutan sesi lama dijalankan best-effort agar
  // pengguna tidak menerima pesan gagal padahal password baru sudah aktif.
  try {
    const { error: signOutError } = await client.auth.signOut({ scope: 'global' });
    if (signOutError) {
      console.error('[auth] gagal mencabut sesi Supabase setelah reset:', signOutError.message || signOutError);
    }
  } catch (err) {
    console.error('[auth] gagal mencabut sesi Supabase setelah reset:', err?.message || err);
  }
  try {
    await deleteSessionsByUserId(data.user.id);
  } catch (err) {
    console.error('[auth] gagal menghapus sesi aplikasi setelah reset:', err?.message || err);
  }

  return { ok: true, userId: data.user.id };
}

export async function changeOwnPassword(passwordInput, session) {
  if (!session?.user_id || !session?.access_token || !session?.refresh_token) {
    throw new HttpError(401, 'Sesi tidak valid. Silakan masuk kembali.');
  }
  const password = validateNewPassword(passwordInput);
  const profile = await getUserProfile(session.user_id, session.email || '');
  if (!profile.isActive) throw new HttpError(403, ACCOUNT_DISABLED_MESSAGE);

  const client = getAuthClient();
  const { data: sessionData, error: sessionError } = await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  if (sessionError || !sessionData?.session || !sessionData?.user) {
    throw new HttpError(401, 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.');
  }
  if (sessionData.user.id !== session.user_id) {
    throw new HttpError(401, 'Sesi tidak valid. Silakan masuk kembali.');
  }

  const { data, error } = await client.auth.updateUser({ password });
  if (error || !data?.user) {
    throw mapPasswordChangeError(error || {});
  }

  try {
    await updateUserProfile(session.user_id, { must_change_password: false });
  } catch (profileError) {
    if (!isMissingProfileTableError(profileError)) {
      console.error('[auth] gagal membersihkan status wajib ganti kata sandi:', profileError?.message || profileError);
    }
  }

  try {
    const { error: signOutError } = await client.auth.signOut({ scope: 'global' });
    if (signOutError) {
      console.error('[auth] gagal mencabut sesi Supabase setelah ganti kata sandi:', signOutError.message || signOutError);
    }
  } catch (err) {
    console.error('[auth] gagal mencabut sesi Supabase setelah ganti kata sandi:', err?.message || err);
  }
  try {
    await deleteSessionsByUserId(session.user_id);
  } catch (err) {
    console.error('[auth] gagal menghapus sesi aplikasi setelah ganti kata sandi:', err?.message || err);
  }

  return { ok: true, userId: session.user_id };
}

export async function exchangeRefreshToken(refreshToken) {
  if (typeof refreshToken !== 'string' || !refreshToken) {
    throw new HttpError(400, 'Token sesi tidak ditemukan.');
  }
  const { data, error } = await getAuthClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data?.session) {
    throw new HttpError(401, 'Tautan konfirmasi tidak valid atau sudah kedaluwarsa.');
  }
  const profile = await loadActiveProfile(data.session.user?.id, data.session.user?.email);
  const { token } = await persistSession(data.session);
  return { user: publicUser(data.session.user, profile), token, maxAge: SESSION_TTL_SECONDS };
}
