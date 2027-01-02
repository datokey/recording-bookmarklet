import crypto from 'node:crypto';
import { getServiceRoleKey } from '../config/supabase.js';
import {
  appendSetCookie,
  isSecureRequest,
  parseCookies,
} from '../lib/http.js';

export const RESET_COOKIE = 'tp_reset';
export const RESET_COOKIE_PATH = '/api/auth/reset-password';
export const PASSWORD_RESET_TTL_SECONDS = 15 * 60;

const TOKEN_PREFIX = 'r1.';
const TOKEN_PURPOSE = 'password-reset';

function getResetEncryptionKey() {
  const secret = process.env.SESSION_SECRET?.trim() || getServiceRoleKey();
  return crypto
    .createHash('sha256')
    .update(`ticket-prep-password-reset-cookie:v1:${secret}`)
    .digest();
}

function cookieAttributes(req, maxAgeSeconds) {
  const parts = [
    `Path=${RESET_COOKIE_PATH}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

export function sealPasswordResetSession(
  { userId, email, accessToken, refreshToken },
  { now = Date.now(), ttlSeconds = PASSWORD_RESET_TTL_SECONDS } = {}
) {
  if (!userId || !accessToken || !refreshToken) {
    throw new Error('Sesi reset kata sandi tidak lengkap.');
  }
  const issuedAt = Number(now);
  const expiresAt = issuedAt + Math.max(1, Number(ttlSeconds)) * 1000;
  const payload = JSON.stringify({
    purpose: TOKEN_PURPOSE,
    userId,
    email: email || '',
    accessToken,
    refreshToken,
    issuedAt,
    expiresAt,
  });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getResetEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    'r1',
    iv.toString('base64url'),
    encrypted.toString('base64url'),
    tag.toString('base64url'),
  ].join('.');
}

export function openPasswordResetSession(token, { now = Date.now() } = {}) {
  if (typeof token !== 'string' || !token.startsWith(TOKEN_PREFIX)) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 4) return null;
    const [, ivPart, dataPart, tagPart] = parts;
    const iv = Buffer.from(ivPart, 'base64url');
    const data = Buffer.from(dataPart, 'base64url');
    const tag = Buffer.from(tagPart, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', getResetEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const raw = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const payload = JSON.parse(raw);
    if (
      !payload ||
      payload.purpose !== TOKEN_PURPOSE ||
      typeof payload.userId !== 'string' ||
      typeof payload.accessToken !== 'string' ||
      typeof payload.refreshToken !== 'string' ||
      !Number.isFinite(payload.expiresAt)
    ) {
      return null;
    }
    if (payload.expiresAt <= Number(now)) return null;
    return {
      userId: payload.userId,
      email: payload.email || '',
      accessToken: payload.accessToken,
      refreshToken: payload.refreshToken,
      expiresAt: new Date(payload.expiresAt).toISOString(),
    };
  } catch {
    return null;
  }
}

export function setPasswordResetCookie(req, res, token, maxAgeSeconds = PASSWORD_RESET_TTL_SECONDS) {
  appendSetCookie(
    res,
    `${RESET_COOKIE}=${encodeURIComponent(token)}; ${cookieAttributes(req, maxAgeSeconds)}`
  );
}

export function clearPasswordResetCookie(req, res) {
  appendSetCookie(res, `${RESET_COOKIE}=; ${cookieAttributes(req, 0)}`);
}

export function readPasswordResetSession(req) {
  const token = parseCookies(req.headers?.cookie)[RESET_COOKIE];
  if (!token) return null;
  return openPasswordResetSession(token);
}
