import { getServiceClient } from '../config/supabase.js';

export const ROLE_SUPERADMIN = 'superadmin';
export const ROLE_MEMBER = 'member';

let warnedMissingTable = false;

export function isMissingProfileTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || error.details || '');
  if (code === 'PGRST205' || code === '42P01' || code === 'PGRST202') return true;
  return /could not find the table .*user_profiles|relation .*user_profiles.* does not exist/i.test(message);
}

function warnMissingTableOnce() {
  if (warnedMissingTable) return;
  warnedMissingTable = true;
  console.warn(
    '[auth] Tabel public.user_profiles belum ada; role default member dipakai. ' +
    'Jalankan migrasi supabase/migrations/20270102000001_user_profiles.sql.'
  );
}

export function normalizeProfileRow(row, fallbackUserId = '', fallbackEmail = '') {
  return {
    userId: row?.user_id || fallbackUserId,
    email: row?.email || fallbackEmail || '',
    role: row?.role === ROLE_SUPERADMIN ? ROLE_SUPERADMIN : ROLE_MEMBER,
    isActive: row ? row.is_active !== false : true,
    mustChangePassword: row ? row.must_change_password === true : false,
    createdAt: row?.created_at || null,
  };
}

export function isSuperadminProfile(profile) {
  return profile?.role === ROLE_SUPERADMIN;
}

export async function getUserProfile(userId, fallbackEmail = '') {
  if (!userId) return normalizeProfileRow(null, '', fallbackEmail);
  const { data, error } = await getServiceClient()
    .from('user_profiles')
    .select('user_id, email, role, is_active, must_change_password, created_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    if (isMissingProfileTableError(error)) {
      warnMissingTableOnce();
      return normalizeProfileRow(null, userId, fallbackEmail);
    }
    throw error;
  }
  return normalizeProfileRow(data, userId, fallbackEmail);
}

export async function findProfileByEmail(email) {
  if (!email) return null;
  const { data, error } = await getServiceClient()
    .from('user_profiles')
    .select('user_id, email, role, is_active, must_change_password, created_at')
    .eq('email', email)
    .maybeSingle();
  if (error) {
    if (isMissingProfileTableError(error)) {
      warnMissingTableOnce();
      return null;
    }
    throw error;
  }
  return data ? normalizeProfileRow(data) : null;
}

export async function updateUserProfile(userId, patch) {
  if (!userId) return null;
  const updates = {};
  if (Object.prototype.hasOwnProperty.call(patch, 'role')) updates.role = patch.role;
  if (Object.prototype.hasOwnProperty.call(patch, 'is_active')) updates.is_active = patch.is_active;
  if (Object.prototype.hasOwnProperty.call(patch, 'must_change_password')) {
    updates.must_change_password = patch.must_change_password;
  }
  if (Object.keys(updates).length === 0) return getUserProfile(userId);

  const { data, error } = await getServiceClient()
    .from('user_profiles')
    .update(updates)
    .eq('user_id', userId)
    .select('user_id, email, role, is_active, must_change_password, created_at')
    .maybeSingle();
  if (error) throw error;
  return data ? normalizeProfileRow(data) : null;
}
