import crypto from 'node:crypto';
import { getServiceClient } from '../config/supabase.js';
import { HttpError } from '../lib/http.js';
import {
  ROLE_MEMBER,
  ROLE_SUPERADMIN,
  isMissingProfileTableError,
  normalizeProfileRow,
} from './userProfileService.js';
import { validateEmail, validateNewPassword } from './authService.js';
import { deleteSessionsByUserId } from './sessionStore.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROFILE_COLUMNS = 'user_id, email, role, is_active, must_change_password, created_at';

function profileTableMissingError() {
  return new HttpError(
    500,
    'Fitur manajemen anggota belum siap. Jalankan migrasi tabel user_profiles terlebih dahulu.'
  );
}

function ensureProfileTableError(error) {
  if (isMissingProfileTableError(error)) throw profileTableMissingError();
}

function mapMemberRow(row) {
  const profile = normalizeProfileRow(row);
  return {
    id: row.user_id,
    email: row.email || '',
    role: row.role === ROLE_SUPERADMIN ? ROLE_SUPERADMIN : ROLE_MEMBER,
    isActive: profile.isActive,
    mustChangePassword: profile.mustChangePassword,
    createdAt: row.created_at || null,
  };
}

function validateMemberId(memberId) {
  const value = String(memberId || '').trim();
  if (!UUID_RE.test(value)) {
    throw new HttpError(400, 'ID anggota tidak valid.');
  }
  return value;
}

function mapMemberServiceError(error, fallbackMessage) {
  const code = String(error?.code || error?.error_code || '');
  const status = Number(error?.status || 0);
  const message = String(error?.message || '');

  if (code === 'email_exists' || code === 'user_already_exists' || /already been registered|already exists/i.test(message)) {
    return new HttpError(409, 'Email sudah terdaftar.');
  }
  if (code === 'user_not_found' || /user not found/i.test(message)) {
    return new HttpError(404, 'Akun anggota tidak ditemukan.');
  }
  if (code === 'weak_password' || /password should be|password is too weak/i.test(message)) {
    return new HttpError(400, 'Password sementara terlalu lemah. Gunakan minimal 8 karakter.');
  }
  if (code === 'over_request_rate_limit' || status === 429 || /rate limit/i.test(message)) {
    return new HttpError(429, 'Terlalu banyak percobaan. Coba lagi beberapa saat lagi.');
  }
  if (code === 'email_address_not_authorized' || /not authorized/i.test(message)) {
    return new HttpError(400, 'Email tujuan belum diizinkan oleh konfigurasi email Supabase.');
  }
  if (code === 'email_address_invalid' || /invalid email/i.test(message)) {
    return new HttpError(400, 'Alamat email tidak valid.');
  }
  return new HttpError(502, fallbackMessage || 'Layanan autentikasi sedang bermasalah. Coba lagi nanti.');
}

function randomFrom(alphabet) {
  return alphabet[crypto.randomInt(0, alphabet.length)];
}

export function generateTemporaryPassword(length = 16) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+';
  const all = upper + lower + digits + symbols;
  const size = Math.max(12, Math.min(64, Number(length) || 16));
  const chars = [
    randomFrom(upper),
    randomFrom(lower),
    randomFrom(digits),
    randomFrom(symbols),
  ];
  while (chars.length < size) chars.push(randomFrom(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

async function recordAudit({ actor, action, targetId, targetEmail, metadata = {} }) {
  try {
    const { error } = await getServiceClient().from('admin_audit_log').insert({
      actor_user_id: actor?.userId || null,
      actor_email: actor?.email || '',
      action,
      target_user_id: targetId || null,
      target_email: targetEmail || '',
      metadata,
    });
    if (error) {
      console.error('[admin] gagal menulis audit log:', error.message || error);
    }
  } catch (err) {
    console.error('[admin] gagal menulis audit log:', err?.message || err);
  }
}

export async function listMembers({ search = '', page = 1, pageSize = 10 } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeSize = Math.min(50, Math.max(1, Number.parseInt(pageSize, 10) || 10));
  const keyword = String(search || '')
    .replace(/[^a-zA-Z0-9@._+-]/g, '')
    .slice(0, 100);
  const from = (safePage - 1) * safeSize;
  const to = from + safeSize - 1;

  let query = getServiceClient()
    .from('user_profiles')
    .select(PROFILE_COLUMNS, { count: 'exact' });
  if (keyword) query = query.ilike('email', `%${keyword}%`);
  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(from, to);
  if (error) {
    ensureProfileTableError(error);
    console.error('[admin] gagal memuat anggota:', error.message || error);
    throw new HttpError(500, 'Gagal memuat daftar anggota.');
  }
  return {
    items: (data || []).map(mapMemberRow),
    total: Number(count || 0),
    page: safePage,
    pageSize: safeSize,
  };
}

export async function createMember({
  emailInput,
  temporaryPasswordInput,
  mustChangePassword = true,
  actor,
}) {
  const email = validateEmail(emailInput);
  const provided = temporaryPasswordInput == null ? '' : String(temporaryPasswordInput);
  const temporaryPassword = provided
    ? validateNewPassword(provided)
    : generateTemporaryPassword();
  const requirePasswordChange = mustChangePassword !== false;

  const service = getServiceClient();
  const { data: existing, error: existingError } = await service
    .from('user_profiles')
    .select('user_id')
    .eq('email', email)
    .maybeSingle();
  if (existingError) {
    ensureProfileTableError(existingError);
    throw new HttpError(500, 'Gagal memeriksa email anggota.');
  }
  if (existing) throw new HttpError(409, 'Email sudah terdaftar.');

  const { data, error } = await service.auth.admin.createUser({
    email,
    password: temporaryPassword,
    email_confirm: true,
  });
  if (error || !data?.user?.id) {
    throw mapMemberServiceError(error || {}, 'Gagal membuat akun anggota.');
  }

  const userId = data.user.id;
  let profileRow = null;
  try {
    const { data: profile, error: profileError } = await service
      .from('user_profiles')
      .upsert(
        {
          user_id: userId,
          email,
          role: ROLE_MEMBER,
          is_active: true,
          must_change_password: requirePasswordChange,
          created_by: actor?.userId || null,
        },
        { onConflict: 'user_id' }
      )
      .select(PROFILE_COLUMNS)
      .maybeSingle();
    if (profileError) {
      ensureProfileTableError(profileError);
      throw profileError;
    }
    profileRow = profile || {
      user_id: userId,
      email,
      role: ROLE_MEMBER,
      is_active: true,
      must_change_password: requirePasswordChange,
      created_at: new Date().toISOString(),
    };
  } catch (err) {
    // Jangan tinggalkan akun auth tanpa profil.
    try {
      await service.auth.admin.deleteUser(userId);
    } catch (rollbackErr) {
      console.error('[admin] gagal rollback akun baru:', rollbackErr?.message || rollbackErr);
    }
    if (err instanceof HttpError) throw err;
    console.error('[admin] gagal menyimpan profil anggota:', err?.message || err);
    throw new HttpError(500, 'Gagal menyimpan profil anggota.');
  }

  await recordAudit({
    actor,
    action: 'member_created',
    targetId: userId,
    targetEmail: email,
    metadata: { mustChangePassword: requirePasswordChange },
  });

  return {
    member: mapMemberRow(profileRow),
    temporaryPassword,
    mustChangePassword: requirePasswordChange,
  };
}

export function assertCanDeactivateProfile(profile) {
  if (!profile) throw new HttpError(404, 'Akun anggota tidak ditemukan.');
  if (profile.role === ROLE_SUPERADMIN) {
    throw new HttpError(400, 'Akun superadmin tidak dapat dinonaktifkan.');
  }
  return profile;
}

export function assertCanCreatePasswordLink(profile) {
  if (!profile) throw new HttpError(404, 'Akun anggota tidak ditemukan.');
  if (profile.role !== ROLE_MEMBER) {
    throw new HttpError(400, 'Tautan atur kata sandi hanya dapat dibuat untuk akun anggota.');
  }
  if (!profile.is_active && !profile.isActive) {
    throw new HttpError(400, 'Akun anggota sedang nonaktif. Aktifkan kembali sebelum membuat tautan.');
  }
  if (!profile.email) {
    throw new HttpError(400, 'Akun anggota tidak memiliki alamat email.');
  }
  return profile;
}

export async function createMemberPasswordLink({ memberId, actor, origin }) {
  const id = validateMemberId(memberId);
  const service = getServiceClient();
  const { data: profile, error } = await service
    .from('user_profiles')
    .select(PROFILE_COLUMNS)
    .eq('user_id', id)
    .maybeSingle();
  if (error) {
    ensureProfileTableError(error);
    throw new HttpError(500, 'Gagal memuat akun anggota.');
  }
  assertCanCreatePasswordLink(profile);

  const base = String(origin || '').replace(/\/+$/, '');
  const { data, error: linkError } = await service.auth.admin.generateLink({
    type: 'recovery',
    email: profile.email,
    options: { redirectTo: `${base}/` },
  });
  const hashedToken = data?.properties?.hashed_token;
  if (linkError || !hashedToken) {
    throw mapMemberServiceError(linkError || {}, 'Gagal membuat tautan atur kata sandi.');
  }

  const link = `${base}/api/auth/reset-password/confirm?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`;

  await recordAudit({
    actor,
    action: 'member_password_link_created',
    targetId: id,
    targetEmail: profile.email,
  });

  return {
    member: mapMemberRow(profile),
    link,
  };
}

export async function deactivateMember({ memberId, actor }) {
  const id = validateMemberId(memberId);
  const service = getServiceClient();
  const { data: profile, error } = await service
    .from('user_profiles')
    .select(PROFILE_COLUMNS)
    .eq('user_id', id)
    .maybeSingle();
  if (error) {
    ensureProfileTableError(error);
    throw new HttpError(500, 'Gagal memuat akun anggota.');
  }
  assertCanDeactivateProfile(profile);
  if (!profile.is_active) {
    return { member: mapMemberRow(profile), alreadyInactive: true };
  }

  const { data: updated, error: updateError } = await service
    .from('user_profiles')
    .update({ is_active: false })
    .eq('user_id', id)
    .select(PROFILE_COLUMNS)
    .maybeSingle();
  if (updateError) {
    ensureProfileTableError(updateError);
    console.error('[admin] gagal menonaktifkan anggota:', updateError.message || updateError);
    throw new HttpError(500, 'Gagal menonaktifkan akun anggota.');
  }

  try {
    await deleteSessionsByUserId(id);
  } catch (sessionError) {
    console.error('[admin] gagal mencabut sesi anggota:', sessionError?.message || sessionError);
  }

  await recordAudit({
    actor,
    action: 'member_deactivated',
    targetId: id,
    targetEmail: profile.email,
  });

  return { member: mapMemberRow(updated || { ...profile, is_active: false }) };
}
