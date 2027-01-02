import assert from 'node:assert/strict';
import {
  appendSetCookie,
  assertSameOrigin,
  parseCookies,
  isSecureRequest,
  HttpError,
} from '../backend/lib/http.js';
import {
  hashSessionToken,
  generateSessionToken,
  isCookieSessionToken,
  isMissingSessionTableError,
} from '../backend/services/sessionStore.js';
import {
  exchangePasswordResetToken,
  normalizeEmail,
  publicUser,
  validateCredentials,
  validateNewPassword,
  verifyEmailToken,
} from '../backend/services/authService.js';
import {
  assertCanCreatePasswordLink,
  assertCanDeactivateProfile,
  generateTemporaryPassword,
} from '../backend/services/memberService.js';
import {
  isMissingProfileTableError,
  isSuperadminProfile,
  normalizeProfileRow,
} from '../backend/services/userProfileService.js';
import {
  PASSWORD_RESET_TTL_SECONDS,
  openPasswordResetSession,
  sealPasswordResetSession,
} from '../backend/services/passwordResetStore.js';
import {
  createCase,
  getLastCopiedCase,
  listCases,
  markCaseCopied,
  updateCase,
} from '../backend/services/caseService.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS:', name);
}
async function testAsync(name, fn) {
  await fn();
  passed += 1;
  console.log('PASS:', name);
}

// Cookies
test('parses multiple cookies and decodes values', () => {
  const cookies = parseCookies('tp_session=abc%2Ddef; theme=dark; other="quoted"');
  assert.equal(cookies.tp_session, 'abc-def');
  assert.equal(cookies.theme, 'dark');
  assert.equal(cookies.other, 'quoted');
  assert.deepEqual(parseCookies(''), {});
});

test('appends multiple Set-Cookie headers without overwriting existing cookies', () => {
  const headers = {};
  const res = {
    getHeader(name) { return headers[name.toLowerCase()]; },
    setHeader(name, value) { headers[name.toLowerCase()] = value; },
  };
  appendSetCookie(res, 'a=1; Path=/');
  appendSetCookie(res, 'b=2; Path=/');
  assert.deepEqual(headers['set-cookie'], ['a=1; Path=/', 'b=2; Path=/']);
});

// Origin / CSRF
test('allows same-origin state-changing request', () => {
  assert.doesNotThrow(() => assertSameOrigin({
    method: 'POST',
    headers: { origin: 'https://app.example.com', host: 'app.example.com' },
  }));
});

test('rejects cross-origin state-changing request', () => {
  assert.throws(() => assertSameOrigin({
    method: 'POST',
    headers: { origin: 'https://evil.example', host: 'app.example.com' },
  }), (err) => err instanceof HttpError && err.status === 403);
});

test('allows GET requests without origin check', () => {
  assert.doesNotThrow(() => assertSameOrigin({
    method: 'GET',
    headers: { origin: 'https://evil.example', host: 'app.example.com' },
  }));
});

test('respects ALLOWED_ORIGINS override', () => {
  const previous = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = 'https://trusted.example';
  try {
    assert.doesNotThrow(() => assertSameOrigin({
      method: 'POST',
      headers: { origin: 'https://trusted.example', host: 'app.example.com' },
    }));
  } finally {
    if (previous === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = previous;
  }
});

// Secure cookie detection
test('marks request secure behind https proxy', () => {
  assert.equal(isSecureRequest({ headers: { 'x-forwarded-proto': 'https' } }), true);
  assert.equal(isSecureRequest({ headers: {} }), !!process.env.VERCEL);
});

// Session token helpers
test('session tokens are random and stored only as hashes', () => {
  const a = generateSessionToken();
  const b = generateSessionToken();
  assert.ok(a.length >= 40);
  assert.notEqual(a, b);
  assert.equal(hashSessionToken(a), hashSessionToken(a));
  assert.notEqual(hashSessionToken(a), a);
  assert.notEqual(hashSessionToken(a), hashSessionToken(b));
});

test('detects missing auth_sessions table errors and cookie fallback tokens', () => {
  assert.equal(isMissingSessionTableError({
    code: 'PGRST205',
    message: "Could not find the table 'public.auth_sessions' in the schema cache",
  }), true);
  assert.equal(isMissingSessionTableError({
    code: '42P01',
    message: 'relation "public.auth_sessions" does not exist',
  }), true);
  assert.equal(isMissingSessionTableError({ code: '23505', message: 'duplicate key' }), false);
  assert.equal(isMissingSessionTableError(null), false);
  assert.equal(isCookieSessionToken('v1.abc.def.ghi'), true);
  assert.equal(isCookieSessionToken(generateSessionToken()), false);
});

// Password reset cookie session
test('seals and opens a password reset session with a separate token prefix', () => {
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-password-reset-secret';
  try {
    const now = 1_800_000_000_000;
    const token = sealPasswordResetSession(
      {
        userId: 'user-1',
        email: 'user@example.com',
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      },
      { now, ttlSeconds: PASSWORD_RESET_TTL_SECONDS }
    );
    assert.ok(token.startsWith('r1.'));
    assert.equal(isCookieSessionToken(token), false);
    const opened = openPasswordResetSession(token, { now: now + 60_000 });
    assert.deepEqual(opened, {
      userId: 'user-1',
      email: 'user@example.com',
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      expiresAt: new Date(now + PASSWORD_RESET_TTL_SECONDS * 1000).toISOString(),
    });
  } finally {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  }
});

test('rejects tampered, expired, and malformed password reset tokens', () => {
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-password-reset-secret';
  try {
    const now = 1_800_000_000_000;
    const token = sealPasswordResetSession(
      {
        userId: 'user-1',
        email: 'user@example.com',
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      },
      { now, ttlSeconds: 60 }
    );
    const parts = token.split('.');
    // Ubah karakter pertama ciphertext agar bit data benar-benar berubah
    // (karakter terakhir base64 bisa berisi bit padding saja).
    const first = parts[2][0];
    parts[2] = `${first === 'A' ? 'B' : 'A'}${parts[2].slice(1)}`;
    assert.equal(openPasswordResetSession(parts.join('.'), { now: now + 1000 }), null);
    assert.equal(openPasswordResetSession(token, { now: now + 61_000 }), null);
    assert.equal(openPasswordResetSession('r1.bad', { now }), null);
    assert.equal(openPasswordResetSession('v1.abc.def.ghi', { now }), null);
  } finally {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  }
});

// Credentials validation
test('normalizes email and validates login input', () => {
  assert.equal(normalizeEmail('  User@Example.COM '), 'user@example.com');
  const res = validateCredentials('User@Example.com', 'secret');
  assert.equal(res.email, 'user@example.com');
});

test('rejects invalid email and empty password', () => {
  assert.throws(() => validateCredentials('bukan-email', 'secret'), (err) => err.status === 400);
  assert.throws(() => validateCredentials('user@example.com', ''), (err) => err.status === 400);
});

test('enforces minimum password length on registration', () => {
  assert.throws(
    () => validateCredentials('user@example.com', 'short', { requireStrong: true }),
    (err) => err.status === 400
  );
  assert.doesNotThrow(() => validateCredentials('user@example.com', 'longenough', { requireStrong: true }));
});

test('validates the new password for password reset', () => {
  assert.equal(validateNewPassword('longenough'), 'longenough');
  assert.throws(() => validateNewPassword(''), (err) => err.status === 400 && /wajib diisi/.test(err.message));
  assert.throws(() => validateNewPassword('short'), (err) => err.status === 400 && /minimal 8/.test(err.message));
  assert.throws(
    () => validateNewPassword('x'.repeat(201)),
    (err) => err.status === 400 && /terlalu panjang/.test(err.message)
  );
});

await testAsync('email confirmation endpoint rejects recovery tokens', async () => {
  await assert.rejects(
    () => verifyEmailToken({ tokenHash: 'dummy-token', type: 'recovery' }),
    (err) => err instanceof HttpError && err.status === 400
  );
});

await testAsync('password reset token exchange rejects missing refresh token', async () => {
  await assert.rejects(
    () => exchangePasswordResetToken(''),
    (err) => err instanceof HttpError && err.status === 401
  );
  await assert.rejects(
    () => exchangePasswordResetToken(null),
    (err) => err instanceof HttpError && err.status === 401
  );
});

// Case creation status
function makeFakeCaseSupabase() {
  let inserted = null;
  return {
    from(table) {
      assert.equal(table, 'cases');
      return {
        insert(record) {
          inserted = record;
          return {
            select() {
              return {
                async single() {
                  return { data: { id: 'case-1', ...record }, error: null };
                },
              };
            },
          };
        },
      };
    },
    inserted: () => inserted,
  };
}

const validCasePayload = {
  app: 'ticket-prep',
  schemaVersion: 4,
  fields: {
    merchant: 'Bank BRI',
    requester: 'Agen Bank BRI',
    caseOrigin: 'Customer Care',
    outboundTicket: '-',
    detailCases: 'Lupa Password',
  },
};

await testAsync('creates case as pending by default', async () => {
  const supabase = makeFakeCaseSupabase();
  const created = await createCase(supabase, 'user-1', { payload: validCasePayload });
  assert.equal(created.recording_status, 'pending');
  assert.equal(supabase.inserted().recording_status, 'pending');
  assert.equal(supabase.inserted().recorded_at, null);
  assert.equal(Object.prototype.hasOwnProperty.call(supabase.inserted(), 'last_copied_at'), false);
});

await testAsync('creates case with last_copied_at when copied flag is true', async () => {
  const supabase = makeFakeCaseSupabase();
  const created = await createCase(supabase, 'user-1', {
    payload: validCasePayload,
    copied: true,
  });
  assert.match(supabase.inserted().last_copied_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(created.last_copied_at, supabase.inserted().last_copied_at);
});

await testAsync('creates case without last_copied_at when column migration is missing', async () => {
  const inserts = [];
  const supabase = {
    from(table) {
      assert.equal(table, 'cases');
      return {
        insert(record) {
          inserts.push(record);
          const hasCopiedColumn = Object.prototype.hasOwnProperty.call(record, 'last_copied_at');
          const result = hasCopiedColumn
            ? { data: null, error: { code: '42703', message: 'column cases.last_copied_at does not exist' } }
            : { data: { id: 'case-1', ...record }, error: null };
          return {
            select() {
              return {
                async single() {
                  return result;
                },
              };
            },
          };
        },
      };
    },
  };
  const created = await createCase(supabase, 'user-1', {
    payload: validCasePayload,
    copied: true,
  });
  assert.equal(inserts.length, 2);
  assert.equal(inserts[0].last_copied_at !== undefined, true);
  assert.equal(inserts[1].last_copied_at, undefined);
  assert.equal(created.id, 'case-1');
  assert.match(created.last_copied_at, /^\d{4}-\d{2}-\d{2}T/);
});

await testAsync('creates case as recorded with recorded_at timestamp', async () => {
  const supabase = makeFakeCaseSupabase();
  const created = await createCase(supabase, 'user-1', {
    payload: validCasePayload,
    recordingStatus: 'recorded',
  });
  assert.equal(created.recording_status, 'recorded');
  assert.match(supabase.inserted().recorded_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(Number.isNaN(Date.parse(supabase.inserted().recorded_at)), false);
});

await testAsync('rejects invalid recording status on create', async () => {
  const supabase = makeFakeCaseSupabase();
  await assert.rejects(
    createCase(supabase, 'user-1', { payload: validCasePayload, recordingStatus: 'archived' }),
    (err) => err instanceof HttpError && err.status === 400
  );
  assert.equal(supabase.inserted(), null);
});

function payloadWithFields(fields) {
  return {
    ...validCasePayload,
    fields: { ...validCasePayload.fields, ...fields },
  };
}

await testAsync('stores fallback identifier with priority nik, privyId, email, phone', async () => {
  const supabase = makeFakeCaseSupabase();
  await createCase(supabase, 'user-1', {
    payload: payloadWithFields({
      nik: '3201010101010001',
      privyId: 'PRV12345',
      email: 'user@example.com',
      phone: '081234567890',
    }),
  });
  assert.equal(supabase.inserted().privy_id, '3201010101010001');
});

await testAsync('stores email/phone fallback when nik and privyId are absent', async () => {
  const supabase = makeFakeCaseSupabase();
  await createCase(supabase, 'user-1', {
    payload: payloadWithFields({ email: 'user@example.com', phone: '081234567890' }),
  });
  assert.equal(supabase.inserted().privy_id, 'user@example.com');

  const supabasePhone = makeFakeCaseSupabase();
  await createCase(supabasePhone, 'user-1', {
    payload: payloadWithFields({ phone: '081234567890' }),
  });
  assert.equal(supabasePhone.inserted().privy_id, '081234567890');
});

await testAsync('stores "-" when no identifier fields are present', async () => {
  const supabase = makeFakeCaseSupabase();
  await createCase(supabase, 'user-1', { payload: validCasePayload });
  assert.equal(supabase.inserted().privy_id, '-');
});

function makeFakeUpdateCaseSupabase() {
  let updated = null;
  return {
    from(table) {
      assert.equal(table, 'cases');
      return {
        update(record) {
          updated = record;
          const chain = {
            eq() { return chain; },
            is() { return chain; },
            select() {
              return {
                async single() {
                  return { data: { id: 'case-1', ...record }, error: null };
                },
              };
            },
          };
          return chain;
        },
      };
    },
    updated: () => updated,
  };
}

await testAsync('updateCase derives fallback identifier from payload when privyId is "-"', async () => {
  const supabase = makeFakeUpdateCaseSupabase();
  await updateCase(supabase, 'user-1', '11111111-1111-4111-8111-111111111111', {
    privyId: '-',
    merchantName: 'Bank BRI',
    caseTitle: 'Lupa Password',
    caseDetails: '',
    payload: payloadWithFields({ nik: '3201010101010001', email: 'user@example.com' }),
  });
  assert.equal(supabase.updated().privy_id, '3201010101010001');
});

await testAsync('markCaseCopied sets last_copied_at timestamp', async () => {
  const supabase = makeFakeUpdateCaseSupabase();
  const updated = await markCaseCopied(supabase, 'user-1', '11111111-1111-4111-8111-111111111111');
  assert.match(supabase.updated().last_copied_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(updated.id, 'case-1');
});

function makeFakeLastCopiedSupabase(row, error = null) {
  let ascending = null;
  return {
    from(table) {
      assert.equal(table, 'cases');
      return {
        select(columns) {
          assert.equal(columns, 'id,last_copied_at');
          const chain = {
            eq() { return chain; },
            is() { return chain; },
            not() { return chain; },
            order(_column, opts) {
              ascending = opts?.ascending;
              return chain;
            },
            limit() { return chain; },
            async maybeSingle() {
              return { data: error ? null : row, error };
            },
          };
          return chain;
        },
      };
    },
    ascending: () => ascending,
  };
}

await testAsync('getLastCopiedCase returns latest active copied case', async () => {
  const supabase = makeFakeLastCopiedSupabase({
    id: 'case-9',
    last_copied_at: '2027-01-01T03:00:00.000Z',
  });
  const result = await getLastCopiedCase(supabase, 'user-1');
  assert.deepEqual(result, {
    caseId: 'case-9',
    copiedAt: '2027-01-01T03:00:00.000Z',
  });
  assert.equal(supabase.ascending(), false);
});

await testAsync('getLastCopiedCase returns null when no copied case exists', async () => {
  const supabase = makeFakeLastCopiedSupabase(null);
  assert.equal(await getLastCopiedCase(supabase, 'user-1'), null);
});

await testAsync('getLastCopiedCase tolerates missing last_copied_at column', async () => {
  const supabase = makeFakeLastCopiedSupabase(null, {
    code: '42703',
    message: 'column cases.last_copied_at does not exist',
  });
  assert.equal(await getLastCopiedCase(supabase, 'user-1'), null);
});

function makeFakeListCasesSupabase(lastRow) {
  return {
    from(table) {
      assert.equal(table, 'cases');
      return {
        select(columns, opts) {
          if (columns === 'id,last_copied_at') {
            const chain = {
              eq() { return chain; },
              is() { return chain; },
              not() { return chain; },
              order() { return chain; },
              limit() { return chain; },
              async maybeSingle() {
                return { data: lastRow, error: null };
              },
            };
            return chain;
          }
          const result = {
            data: [{ id: 'case-1' }],
            error: null,
            count: opts?.count === 'exact' ? 1 : null,
          };
          const chain = {
            eq() { return chain; },
            is() { return chain; },
            order() { return chain; },
            range() { return chain; },
            then(resolve, reject) {
              return Promise.resolve(result).then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
  };
}

await testAsync('listCases includes lastCopied metadata', async () => {
  const supabase = makeFakeListCasesSupabase({
    id: 'case-9',
    last_copied_at: '2027-01-01T03:00:00.000Z',
  });
  const result = await listCases(supabase, 'user-1', {});
  assert.equal(result.items.length, 1);
  assert.equal(result.total, 1);
  assert.deepEqual(result.lastCopied, {
    caseId: 'case-9',
    copiedAt: '2027-01-01T03:00:00.000Z',
  });
});

// Superadmin role & member management
test('normalizes missing profile as active member without password change', () => {
  assert.deepEqual(normalizeProfileRow(null, 'user-1', 'user@example.com'), {
    userId: 'user-1',
    email: 'user@example.com',
    role: 'member',
    isActive: true,
    mustChangePassword: false,
    createdAt: null,
  });
});

test('normalizes superadmin profile flags from database row', () => {
  const profile = normalizeProfileRow({
    user_id: 'user-1',
    email: 'admin@example.com',
    role: 'superadmin',
    is_active: false,
    must_change_password: true,
    created_at: '2027-01-01T00:00:00.000Z',
  });
  assert.equal(profile.role, 'superadmin');
  assert.equal(profile.isActive, false);
  assert.equal(profile.mustChangePassword, true);
  assert.equal(isSuperadminProfile(profile), true);
  assert.equal(isSuperadminProfile(normalizeProfileRow(null)), false);
});

test('publicUser exposes role and mustChangePassword from profile only', () => {
  const user = publicUser(
    { id: 'user-1', email: 'user@example.com', created_at: '2027-01-01T00:00:00.000Z' },
    {
      role: 'superadmin',
      mustChangePassword: true,
    }
  );
  assert.deepEqual(user, {
    id: 'user-1',
    email: 'user@example.com',
    createdAt: '2027-01-01T00:00:00.000Z',
    role: 'superadmin',
    mustChangePassword: true,
  });
  const fallback = publicUser({ id: 'user-2', email: 'member@example.com' });
  assert.equal(fallback.role, 'member');
  assert.equal(fallback.mustChangePassword, false);
});

test('detects missing user_profiles table errors', () => {
  assert.equal(isMissingProfileTableError({
    code: 'PGRST205',
    message: "Could not find the table 'public.user_profiles' in the schema cache",
  }), true);
  assert.equal(isMissingProfileTableError({
    code: '42P01',
    message: 'relation "public.user_profiles" does not exist',
  }), true);
  assert.equal(isMissingProfileTableError({ code: '23505', message: 'duplicate key' }), false);
});

test('generates strong temporary passwords that pass password validation', () => {
  const first = generateTemporaryPassword();
  const second = generateTemporaryPassword();
  assert.equal(first.length, 16);
  assert.notEqual(first, second);
  assert.match(first, /[A-Z]/);
  assert.match(first, /[a-z]/);
  assert.match(first, /[0-9]/);
  assert.match(first, /[!@#$%^&*\-_=+]/);
  assert.equal(validateNewPassword(first), first);
  assert.throws(() => validateNewPassword('short'), (err) => err.status === 400);
});

test('superadmin account can never be deactivated or given a member reset link', () => {
  assert.throws(
    () => assertCanDeactivateProfile({ role: 'superadmin', is_active: true }),
    (err) => err.status === 400
  );
  assert.throws(
    () => assertCanCreatePasswordLink({
      role: 'superadmin',
      is_active: true,
      email: 'admin@example.com',
    }),
    (err) => err.status === 400
  );
  assert.doesNotThrow(() => assertCanDeactivateProfile({ role: 'member', is_active: true }));
});

test('password reset links are rejected for inactive members and allowed for active members', () => {
  assert.throws(
    () => assertCanCreatePasswordLink({
      role: 'member',
      is_active: false,
      email: 'member@example.com',
    }),
    (err) => err.status === 400 && /nonaktif/i.test(err.message)
  );
  assert.doesNotThrow(() => assertCanCreatePasswordLink({
    role: 'member',
    is_active: true,
    email: 'member@example.com',
  }));
});

await testAsync('user_profiles migration enforces server-only access and superadmin role constraint', async () => {
  const fs = await import('node:fs/promises');
  const sql = await fs.readFile(
    new URL('../supabase/migrations/20270102000001_user_profiles.sql', import.meta.url),
    'utf8'
  );
  assert.match(sql, /create table if not exists public\.user_profiles/i);
  assert.match(sql, /role in \('superadmin', 'member'\)/i);
  assert.match(sql, /must_change_password boolean not null default false/i);
  assert.match(sql, /alter table public\.user_profiles enable row level security/i);
  assert.match(sql, /revoke all on public\.user_profiles from anon/i);
  assert.match(sql, /revoke all on public\.user_profiles from authenticated/i);
  assert.match(sql, /create table if not exists public\.admin_audit_log/i);
  assert.match(sql, /after insert or update of email on auth\.users/i);
});

await testAsync('migration SQL is idempotent for profile triggers and backfills existing users', async () => {
  const fs = await import('node:fs/promises');
  const sql = await fs.readFile(
    new URL('../supabase/migrations/20270102000001_user_profiles.sql', import.meta.url),
    'utf8'
  );
  assert.match(sql, /drop trigger if exists trg_auth_users_profile_sync on auth\.users/i);
  assert.match(sql, /insert into public\.user_profiles[\s\S]*from auth\.users/i);
});

console.log(`\nALL ${passed} BACKEND TESTS PASSED`);
