/**
 * Mengurai fragmen URL hasil redirect Supabase untuk tautan reset kata sandi
 * (template email default). Mengembalikan null bila fragmen bukan milik alur
 * recovery.
 */
export function parsePasswordRecoveryHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  if (!raw) return null;

  const params = new URLSearchParams(raw);
  const type = params.get('type') || '';
  if (type && type !== 'recovery') return null;

  const refreshToken = params.get('refresh_token') || '';
  const error = params.get('error') || params.get('error_code') || '';
  if (!type && !error) return null;

  return {
    refreshToken,
    error: error || (type === 'recovery' && !refreshToken ? 'invalid' : ''),
  };
}
