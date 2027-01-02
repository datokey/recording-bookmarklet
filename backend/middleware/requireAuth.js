import { getAuthClient, getUserClient } from '../config/supabase.js';
import {
  clearSessionCookie,
  parseCookies,
  HttpError,
  SESSION_COOKIE,
  setSessionCookie,
} from '../lib/http.js';
import {
  deleteSession,
  getSessionByToken,
  updateSessionTokens,
} from '../services/sessionStore.js';
import { getUserProfile } from '../services/userProfileService.js';

function decodeJwtExp(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return 0;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' ? payload.exp : 0;
  } catch {
    return 0;
  }
}

async function refreshAccessToken(session) {
  const { data, error } = await getAuthClient().auth.refreshSession({
    refresh_token: session.refresh_token,
  });
  if (error || !data?.session?.access_token) return null;
  const nextAccess = data.session.access_token;
  const nextRefresh = data.session.refresh_token || session.refresh_token;
  const nextCookieToken = await updateSessionTokens(session, nextAccess, nextRefresh);
  return { accessToken: nextAccess, refreshToken: nextRefresh, nextCookieToken };
}

/**
 * Validasi cookie sesi dan kembalikan konteks auth.
 * Bila `optional` true, request tanpa sesi valid mengembalikan null (bukan error).
 */
export async function authenticateRequest(
  req,
  res,
  { optional = false, allowPasswordChangeRequired = false } = {}
) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) {
    if (optional) return null;
    throw new HttpError(401, 'Silakan masuk terlebih dahulu.');
  }

  let session;
  try {
    session = await getSessionByToken(token);
  } catch (err) {
    console.error('[auth] gagal membaca sesi:', err?.message || err);
    throw new HttpError(500, 'Gagal memeriksa sesi login.');
  }

  if (!session) {
    clearSessionCookie(req, res);
    if (optional) return null;
    throw new HttpError(401, 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.');
  }

  const profile = await getUserProfile(session.user_id, session.email || '');
  if (!profile.isActive) {
    await deleteSession(session.id).catch(() => {});
    clearSessionCookie(req, res);
    if (optional) return null;
    throw new HttpError(401, 'Akun Anda telah dinonaktifkan. Silakan hubungi superadmin.');
  }
  if (profile.mustChangePassword && !allowPasswordChangeRequired) {
    throw new HttpError(403, 'Anda harus mengganti kata sandi sementara terlebih dahulu.');
  }

  let accessToken = session.access_token;
  const exp = decodeJwtExp(accessToken);
  const needsRefresh = !exp || exp * 1000 - Date.now() < 60_000;

  if (needsRefresh) {
    let refreshed = null;
    try {
      refreshed = await refreshAccessToken(session);
    } catch (err) {
      console.error('[auth] gagal memperbarui token:', err?.message || err);
    }
    if (!refreshed) {
      await deleteSession(session.id).catch(() => {});
      clearSessionCookie(req, res);
      if (optional) return null;
      throw new HttpError(401, 'Sesi berakhir. Silakan masuk kembali.');
    }
    accessToken = refreshed.accessToken;
    // Pastikan handler (mis. change-password) memakai token Supabase terbaru.
    session.access_token = refreshed.accessToken;
    session.refresh_token = refreshed.refreshToken;
    if (refreshed.nextCookieToken) {
      const remainingSeconds = Math.max(
        1,
        Math.floor((new Date(session.expires_at).getTime() - Date.now()) / 1000)
      );
      setSessionCookie(req, res, refreshed.nextCookieToken, remainingSeconds);
    }
  }

  return {
    user: {
      id: session.user_id,
      email: session.email || '',
      role: profile.role,
      mustChangePassword: profile.mustChangePassword,
    },
    profile,
    session,
    accessToken,
    supabase: getUserClient(accessToken),
  };
}

export async function requireSuperadmin(req, res) {
  const auth = await authenticateRequest(req, res);
  if (auth.profile?.role !== 'superadmin') {
    throw new HttpError(403, 'Akses hanya untuk superadmin.');
  }
  return auth;
}
