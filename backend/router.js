import {
  HttpError,
  assertSameOrigin,
  clearSessionCookie,
  getOrigin,
  parseCookies,
  readJsonBody,
  sendJson,
  sendRedirect,
  setSessionCookie,
  SESSION_COOKIE,
} from './lib/http.js';
import { authenticateRequest, requireSuperadmin } from './middleware/requireAuth.js';
import {
  changeOwnPassword,
  completePasswordReset,
  exchangePasswordResetToken,
  exchangeRefreshToken,
  login,
  register,
  requestPasswordReset,
  verifyEmailToken,
  verifyPasswordResetToken,
} from './services/authService.js';
import {
  createMember,
  createMemberPasswordLink,
  deactivateMember,
  listMembers,
} from './services/memberService.js';
import {
  PASSWORD_RESET_TTL_SECONDS,
  clearPasswordResetCookie,
  readPasswordResetSession,
  sealPasswordResetSession,
  setPasswordResetCookie,
} from './services/passwordResetStore.js';
import { deleteSessionByToken } from './services/sessionStore.js';
import {
  createCase,
  listCases,
  markCaseCopied,
  setRecordingStatus,
  softDeleteCase,
  updateCase,
} from './services/caseService.js';
import { fetchStatistics } from './services/statistics.js';

function getSegments(req) {
  const queryPath = req.query?.path;
  if (queryPath) {
    const arr = Array.isArray(queryPath) ? queryPath : String(queryPath).split('/');
    return arr.filter(Boolean);
  }
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    pathname = '/';
  }
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'api') parts.shift();
  return parts;
}

function getSearchParams(req) {
  try {
    return new URL(req.url || '/', 'http://localhost').searchParams;
  } catch {
    return new URLSearchParams();
  }
}

async function handleAuth(req, res, segments, method) {
  const action = segments[1] || '';

  if (action === 'me' && method === 'GET') {
    const auth = await authenticateRequest(req, res, {
      optional: true,
      allowPasswordChangeRequired: true,
    });
    return sendJson(res, 200, { user: auth ? auth.user : null });
  }

  if (action === 'login' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await login(body.email, body.password);
    setSessionCookie(req, res, result.token, result.maxAge);
    return sendJson(res, 200, { user: result.user });
  }

  if (action === 'change-password' && method === 'POST') {
    const auth = await authenticateRequest(req, res, {
      allowPasswordChangeRequired: true,
    });
    const body = await readJsonBody(req);
    await changeOwnPassword(body.password, auth.session);
    clearSessionCookie(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'register' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await register(body.email, body.password, getOrigin(req));
    if (result.token) setSessionCookie(req, res, result.token, result.maxAge);
    return sendJson(res, 201, {
      user: result.user,
      needsEmailConfirmation: result.needsEmailConfirmation,
    });
  }

  if (action === 'forgot-password' && method === 'POST') {
    const body = await readJsonBody(req);
    await requestPasswordReset(body.email, getOrigin(req));
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'reset-password' && segments[2] === 'confirm' && method === 'GET') {
    const params = getSearchParams(req);
    try {
      const resetSession = await verifyPasswordResetToken({
        tokenHash: params.get('token_hash'),
        type: params.get('type') || 'recovery',
      });
      const token = sealPasswordResetSession(resetSession);
      setPasswordResetCookie(req, res, token, PASSWORD_RESET_TTL_SECONDS);
      res.setHeader('Referrer-Policy', 'no-referrer');
      return sendRedirect(res, '/reset-password');
    } catch (err) {
      console.error('[auth] verifikasi tautan reset kata sandi gagal:', err?.message || err);
      clearPasswordResetCookie(req, res);
      return sendRedirect(res, '/forgot-password?status=invalid');
    }
  }

  if (action === 'reset-password' && segments[2] === 'exchange' && method === 'POST') {
    const body = await readJsonBody(req);
    let resetSession;
    try {
      resetSession = await exchangePasswordResetToken(body.refreshToken);
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        clearPasswordResetCookie(req, res);
      }
      throw err;
    }
    const token = sealPasswordResetSession(resetSession);
    setPasswordResetCookie(req, res, token, PASSWORD_RESET_TTL_SECONDS);
    res.setHeader('Referrer-Policy', 'no-referrer');
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'reset-password' && segments[2] === 'status' && method === 'GET') {
    const resetSession = readPasswordResetSession(req);
    if (!resetSession) {
      clearPasswordResetCookie(req, res);
      return sendJson(res, 200, { valid: false });
    }
    return sendJson(res, 200, { valid: true });
  }

  if (action === 'reset-password' && segments.length === 2 && method === 'POST') {
    const body = await readJsonBody(req);
    const resetSession = readPasswordResetSession(req);
    if (!resetSession) {
      clearPasswordResetCookie(req, res);
      throw new HttpError(
        401,
        'Tautan reset kata sandi tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.'
      );
    }
    try {
      await completePasswordReset(body.password, resetSession);
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        clearPasswordResetCookie(req, res);
      }
      throw err;
    }
    clearPasswordResetCookie(req, res);
    clearSessionCookie(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'logout' && method === 'POST') {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) {
      try {
        await deleteSessionByToken(token);
      } catch (err) {
        console.error('[auth] gagal menghapus sesi:', err?.message || err);
        throw new HttpError(500, 'Gagal keluar. Coba lagi.');
      }
    }
    clearSessionCookie(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (action === 'session' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await exchangeRefreshToken(body.refreshToken);
    setSessionCookie(req, res, result.token, result.maxAge);
    return sendJson(res, 200, { user: result.user });
  }

  if (action === 'confirm' && method === 'GET') {
    const params = getSearchParams(req);
    const tokenHash = params.get('token_hash');
    if (!tokenHash) {
      // Template email default Supabase mengirim token di fragmen URL; teruskan ke /login.
      return sendRedirect(res, '/login');
    }
    try {
      const result = await verifyEmailToken({
        tokenHash,
        type: params.get('type') || 'email',
        origin: getOrigin(req),
      });
      setSessionCookie(req, res, result.token, result.maxAge);
      return sendRedirect(res, '/');
    } catch (err) {
      console.error('[auth] konfirmasi email gagal:', err?.message || err);
      if (err instanceof HttpError && err.status === 403) {
        return sendRedirect(res, '/login?account=inactive');
      }
      return sendRedirect(res, '/login?confirm=invalid');
    }
  }

  throw new HttpError(404, 'Endpoint autentikasi tidak ditemukan.');
}

async function handleAdmin(req, res, segments, method) {
  const auth = await requireSuperadmin(req, res);
  const actor = { userId: auth.user.id, email: auth.user.email };

  if (segments.length === 2 && segments[1] === 'members' && method === 'GET') {
    const params = getSearchParams(req);
    const result = await listMembers({
      search: params.get('search') || '',
      page: params.get('page') || 1,
      pageSize: params.get('pageSize') || 10,
    });
    return sendJson(res, 200, result);
  }

  if (segments.length === 2 && segments[1] === 'members' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await createMember({
      emailInput: body.email,
      temporaryPasswordInput: body.temporaryPassword,
      mustChangePassword: body.mustChangePassword,
      actor,
    });
    return sendJson(res, 201, result);
  }

  if (
    segments.length === 4 &&
    segments[1] === 'members' &&
    segments[3] === 'set-password-link' &&
    method === 'POST'
  ) {
    const result = await createMemberPasswordLink({
      memberId: segments[2],
      actor,
      origin: getOrigin(req),
    });
    return sendJson(res, 200, result);
  }

  if (
    segments.length === 4 &&
    segments[1] === 'members' &&
    segments[3] === 'deactivate' &&
    method === 'POST'
  ) {
    const result = await deactivateMember({
      memberId: segments[2],
      actor,
    });
    return sendJson(res, 200, result);
  }

  throw new HttpError(404, 'Endpoint admin tidak ditemukan.');
}

async function handleCases(req, res, segments, method, searchParams) {
  const auth = await authenticateRequest(req, res);
  const { supabase, user } = auth;

  if (segments.length === 1 && method === 'GET') {
    const result = await listCases(supabase, user.id, {
      search: searchParams.get('search') || '',
      status: searchParams.get('status') || 'all',
      date: searchParams.get('date') || '',
      sort: searchParams.get('sort') || 'newest',
      page: searchParams.get('page') || 1,
      pageSize: searchParams.get('pageSize') || 12,
    });
    return sendJson(res, 200, result);
  }

  if (segments.length === 1 && method === 'POST') {
    const body = await readJsonBody(req);
    const created = await createCase(supabase, user.id, body);
    return sendJson(res, 201, created);
  }

  if (segments.length === 2 && method === 'PATCH') {
    const body = await readJsonBody(req);
    const updated = await updateCase(supabase, user.id, segments[1], body);
    return sendJson(res, 200, updated);
  }

  if (segments.length === 2 && method === 'DELETE') {
    const deleted = await softDeleteCase(supabase, user.id, segments[1]);
    return sendJson(res, 200, deleted);
  }

  if (segments.length === 3 && segments[2] === 'status' && method === 'PATCH') {
    const body = await readJsonBody(req);
    const updated = await setRecordingStatus(supabase, user.id, segments[1], body.status);
    return sendJson(res, 200, updated);
  }

  if (segments.length === 3 && segments[2] === 'copied' && method === 'PATCH') {
    const updated = await markCaseCopied(supabase, user.id, segments[1]);
    return sendJson(res, 200, updated);
  }

  throw new HttpError(404, 'Endpoint case tidak ditemukan.');
}

async function handleStatistics(req, res, method) {
  const auth = await authenticateRequest(req, res);
  if (method !== 'GET') throw new HttpError(404, 'Endpoint statistik tidak ditemukan.');
  const stats = await fetchStatistics(auth.supabase, auth.user.id);
  return sendJson(res, 200, stats);
}

async function route(req, res) {
  const method = String(req.method || 'GET').toUpperCase();
  const segments = getSegments(req);
  const searchParams = getSearchParams(req);

  if (segments[0] === 'auth') return handleAuth(req, res, segments, method);
  if (segments[0] === 'admin') return handleAdmin(req, res, segments, method);
  if (segments[0] === 'cases') return handleCases(req, res, segments, method, searchParams);
  if (segments[0] === 'statistics') return handleStatistics(req, res, method);
  throw new HttpError(404, 'Endpoint tidak ditemukan.');
}

export async function handleApiRequest(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');

  try {
    assertSameOrigin(req);
    await route(req, res);
  } catch (err) {
    if (err instanceof HttpError) {
      return sendJson(res, err.status, { error: err.message });
    }
    console.error('[api] kesalahan tak terduga:', err);
    if (!res.headersSent) {
      return sendJson(res, 500, { error: 'Terjadi kesalahan pada server.' });
    }
    if (!res.writableEnded) res.end();
  }
}
