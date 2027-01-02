import crypto from 'node:crypto';
import { getServiceClient, getServiceRoleKey } from '../config/supabase.js';

const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 7);
export const SESSION_TTL_SECONDS = Math.max(1, Number.isFinite(SESSION_TTL_DAYS) ? SESSION_TTL_DAYS : 7) * 24 * 60 * 60;

const COOKIE_TOKEN_PREFIX = 'v1.';
const COOKIE_SESSION_ID_PREFIX = 'cookie:';
let warnedMissingTable = false;

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Tabel auth_sessions mungkin belum dibuat bila migrasi belum dijalankan.
 * Deteksi error PostgREST/Postgres yang menandakan tabel tidak ada.
 */
export function isMissingSessionTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || error.details || '');
  if (code === 'PGRST205' || code === '42P01' || code === 'PGRST202') return true;
  return /could not find the table .*auth_sessions|relation .*auth_sessions.* does not exist/i.test(message);
}

export function isCookieSessionToken(token) {
  return typeof token === 'string' && token.startsWith(COOKIE_TOKEN_PREFIX);
}

function getCookieEncryptionKey() {
  const secret = process.env.SESSION_SECRET?.trim() || getServiceRoleKey();
  return crypto
    .createHash('sha256')
    .update(`ticket-prep-session-cookie:v1:${secret}`)
    .digest();
}

function sealCookieSession({
  sid,
  userId,
  email,
  accessToken,
  refreshToken,
  expiresAt,
  createdAt,
}) {
  const payload = JSON.stringify({
    sid: sid || crypto.randomBytes(16).toString('hex'),
    userId,
    email: email || '',
    accessToken,
    refreshToken,
    expiresAt,
    createdAt: createdAt || new Date().toISOString(),
  });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getCookieEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    encrypted.toString('base64url'),
    tag.toString('base64url'),
  ].join('.');
}

function openCookieSession(token) {
  if (!isCookieSessionToken(token)) return null;
  try {
    const parts = String(token).split('.');
    if (parts.length !== 4) return null;
    const [, ivPart, dataPart, tagPart] = parts;
    const iv = Buffer.from(ivPart, 'base64url');
    const data = Buffer.from(dataPart, 'base64url');
    const tag = Buffer.from(tagPart, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', getCookieEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const raw = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const payload = JSON.parse(raw);
    if (
      !payload ||
      typeof payload.sid !== 'string' ||
      typeof payload.userId !== 'string' ||
      typeof payload.accessToken !== 'string' ||
      typeof payload.refreshToken !== 'string' ||
      typeof payload.expiresAt !== 'string'
    ) {
      return null;
    }
    if (new Date(payload.expiresAt).getTime() <= Date.now()) return null;
    return {
      id: `${COOKIE_SESSION_ID_PREFIX}${payload.sid}`,
      user_id: payload.userId,
      email: payload.email || '',
      access_token: payload.accessToken,
      refresh_token: payload.refreshToken,
      expires_at: payload.expiresAt,
      created_at: payload.createdAt || new Date().toISOString(),
      __cookie: true,
    };
  } catch {
    return null;
  }
}

function warnMissingTableOnce() {
  if (warnedMissingTable) return;
  warnedMissingTable = true;
  console.warn(
    '[auth] Tabel public.auth_sessions belum ada; sesi login memakai cookie terenkripsi. ' +
    'Jalankan migrasi supabase/migrations/20261231000004_auth_sessions.sql untuk menyimpan sesi di database.'
  );
}

export async function createSession({ userId, email, accessToken, refreshToken }) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const token = generateSessionToken();

  try {
    const { error } = await getServiceClient()
      .from('auth_sessions')
      .insert({
        token_hash: hashSessionToken(token),
        user_id: userId,
        email: email || '',
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_at: expiresAt,
      });
    if (error) throw error;

    // Bersihkan sesi kedaluwarsa secara best-effort.
    getServiceClient()
      .from('auth_sessions')
      .delete()
      .lt('expires_at', new Date().toISOString())
      .then(() => {}, () => {});

    return { token, expiresAt };
  } catch (err) {
    if (!isMissingSessionTableError(err)) throw err;
    warnMissingTableOnce();
    const cookieToken = sealCookieSession({
      userId,
      email: email || '',
      accessToken,
      refreshToken,
      expiresAt,
    });
    return { token: cookieToken, expiresAt };
  }
}

export async function getSessionByToken(token) {
  if (!token) return null;
  if (isCookieSessionToken(token)) return openCookieSession(token);

  const { data, error } = await getServiceClient()
    .from('auth_sessions')
    .select('id, user_id, email, access_token, refresh_token, expires_at, created_at')
    .eq('token_hash', hashSessionToken(token))
    .maybeSingle();
  if (error) {
    if (isMissingSessionTableError(error)) return null;
    throw error;
  }
  if (!data) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) {
    await deleteSession(data.id).catch(() => {});
    return null;
  }
  return data;
}

/**
 * Perbarui token Supabase pada sesi.
 * Mengembalikan token cookie baru bila sesi disimpan di cookie fallback; null untuk sesi database.
 */
export async function updateSessionTokens(session, accessToken, refreshToken) {
  if (!session) return null;
  if (session.__cookie || String(session.id || '').startsWith(COOKIE_SESSION_ID_PREFIX)) {
    const sid = String(session.id || '').slice(COOKIE_SESSION_ID_PREFIX.length);
    return sealCookieSession({
      sid,
      userId: session.user_id,
      email: session.email || '',
      accessToken,
      refreshToken,
      expiresAt: session.expires_at,
      createdAt: session.created_at,
    });
  }

  const { error } = await getServiceClient()
    .from('auth_sessions')
    .update({
      access_token: accessToken,
      refresh_token: refreshToken,
      updated_at: new Date().toISOString(),
    })
    .eq('id', session.id);
  if (error) throw error;
  return null;
}

export async function deleteSession(sessionOrId) {
  const id = typeof sessionOrId === 'object' && sessionOrId ? sessionOrId.id : sessionOrId;
  if (!id || String(id).startsWith(COOKIE_SESSION_ID_PREFIX)) return;
  const { error } = await getServiceClient().from('auth_sessions').delete().eq('id', id);
  if (error && !isMissingSessionTableError(error)) throw error;
}

export async function deleteSessionByToken(token) {
  if (!token || isCookieSessionToken(token)) return;
  const { error } = await getServiceClient()
    .from('auth_sessions')
    .delete()
    .eq('token_hash', hashSessionToken(token));
  if (error && !isMissingSessionTableError(error)) throw error;
}

export async function deleteSessionsByUserId(userId) {
  if (!userId) return;
  const { error } = await getServiceClient()
    .from('auth_sessions')
    .delete()
    .eq('user_id', userId);
  if (error && !isMissingSessionTableError(error)) throw error;
}
