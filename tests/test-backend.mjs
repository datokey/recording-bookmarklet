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

let passed = 0;
function test(name, fn) {
  fn();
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

console.log(`\nALL ${passed} BACKEND TESTS PASSED`);
