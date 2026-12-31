import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const CLIENT_OPTIONS = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variabel lingkungan ${name} belum diisi.`);
  return value;
}

export function getSupabaseUrl() {
  return requireEnv('SUPABASE_URL');
}

export function getServiceRoleKey() {
  return requireEnv('SUPABASE_SERVICE_ROLE_KEY');
}

/**
 * Key untuk operasi auth (signIn/signUp/refresh). Gunakan anon key bila tersedia.
 * Fallback ke service role key hanya untuk kompatibilitas deployment lama;
 * sebaiknya isi SUPABASE_ANON_KEY.
 */
export function getAuthKey() {
  return process.env.SUPABASE_ANON_KEY?.trim() || getServiceRoleKey();
}

/** Client berhak istimewa: hanya untuk tabel sesi server, bukan untuk melayani data pengguna. */
export function getServiceClient() {
  return createClient(getSupabaseUrl(), getServiceRoleKey(), CLIENT_OPTIONS);
}

/** Client auth tanpa sesi persisten (signInWithPassword, signUp, refreshSession, verifyOtp). */
export function getAuthClient() {
  return createClient(getSupabaseUrl(), getAuthKey(), CLIENT_OPTIONS);
}

/**
 * Client yang bertindak sebagai pengguna (RLS berlaku) memakai access token Supabase.
 */
export function getUserClient(accessToken) {
  return createClient(getSupabaseUrl(), getAuthKey(), {
    ...CLIENT_OPTIONS,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/** Alias lama untuk kompatibilitas dokumentasi/konfigurasi. */
export function getSupabaseClient() {
  return getServiceClient();
}
