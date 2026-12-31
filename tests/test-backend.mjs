import assert from 'node:assert/strict';
import {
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
  normalizeEmail,
  validateCredentials,
} from '../backend/services/authService.js';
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

console.log(`\nALL ${passed} BACKEND TESTS PASSED`);
