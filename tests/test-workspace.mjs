import assert from 'node:assert/strict';
import * as utils from '../src/lib/payloadValidator.js';
import * as stats from '../src/lib/statisticsService.js';
import { MERCHANTS } from '../src/data/merchants.js';
import * as merchantSearch from '../src/lib/merchantSearch.js';
import { parsePasswordRecoveryHash } from '../src/lib/passwordRecovery.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS:', name);
}

const VALID_PAYLOAD = {
  app: 'ticket-prep',
  schemaVersion: 4,
  fields: {
    privyId: 'PRV12345',
    nik: '3201010101010001',
    phone: '081234567890',
    email: 'user@example.com',
    merchant: 'Bank BRI',
    requester: 'Agen Bank BRI',
    caseOrigin: 'Customer Care',
    outboundTicket: '-',
    detailCases: 'Apa Itu Privy'
  }
};

const LEGACY_V3_PAYLOAD = {
  app: 'ticket-prep',
  schemaVersion: 3,
  fields: {
    merchant: 'Bank BRI',
    caseOrigin: 'Customer Care',
    outboundTicket: '-',
    detailCases: 'Apa Itu Privy'
  }
};

// 1. Payload Validation
test('accepts valid schemaVersion 4 payload', () => {
  const res = utils.validatePayload(VALID_PAYLOAD);
  assert.equal(res.valid, true);
  assert.equal(res.payload.fields.merchant, 'Bank BRI');
  assert.equal(res.payload.fields.requester, 'Agen Bank BRI');
});

test('accepts valid schemaVersion 4 JSON string', () => {
  const res = utils.validatePayload(JSON.stringify(VALID_PAYLOAD, null, 2));
  assert.equal(res.valid, true);
});

test('builds requester name from cleaned merchant', () => {
  assert.equal(utils.buildRequesterName('  Bank   BRI  '), 'Agen Bank BRI');
  assert.equal(utils.buildRequesterName(''), '');
  assert.equal(utils.buildRequesterName(null), '');
});

test('accepts legacy schemaVersion 3 payload without requester', () => {
  const res = utils.validatePayload(LEGACY_V3_PAYLOAD);
  assert.equal(res.valid, true);
  assert.equal(res.payload.fields.merchant, 'Bank BRI');
});

test('rejects requester on legacy schemaVersion 3 payload', () => {
  const bad = structuredClone(LEGACY_V3_PAYLOAD);
  bad.fields.requester = 'Agen Bank BRI';
  assert.equal(utils.validatePayload(bad).valid, false);
});

test('rejects schemaVersion 4 payload without requester', () => {
  const bad = structuredClone(VALID_PAYLOAD);
  delete bad.fields.requester;
  const res = utils.validatePayload(bad);
  assert.equal(res.valid, false);
  assert.match(res.error, /Requester wajib/);
});

test('rejects schemaVersion 4 payload with mismatched requester', () => {
  const bad = structuredClone(VALID_PAYLOAD);
  bad.fields.requester = 'Agen Bank Mandiri';
  const res = utils.validatePayload(bad);
  assert.equal(res.valid, false);
  assert.match(res.error, /Requester harus/);
});

test('accepts payload without optional customer fields', () => {
  const optional = structuredClone(VALID_PAYLOAD);
  delete optional.fields.privyId;
  delete optional.fields.nik;
  delete optional.fields.phone;
  delete optional.fields.email;
  assert.equal(utils.validatePayload(optional).valid, true);
});

test('accepts legacy schemaVersion 2 payload without merchant', () => {
  const legacy = {
    app: 'ticket-prep',
    schemaVersion: 2,
    fields: {
      privyId: 'PRV999',
      nik: '1234567890123456',
      phone: '08111111111',
      caseOrigin: 'Merchant',
      outboundTicket: '-',
      detailCases: 'Apa Itu Privy'
    }
  };
  assert.equal(utils.validatePayload(legacy).valid, true);
});

test('rejects malformed JSON string', () => {
  const res = utils.validatePayload('{ bad json');
  assert.equal(res.valid, false);
});

test('rejects invalid app marker', () => {
  const bad = structuredClone(VALID_PAYLOAD);
  bad.app = 'other-app';
  assert.equal(utils.validatePayload(bad).valid, false);
});

test('rejects invalid email format', () => {
  const bad = structuredClone(VALID_PAYLOAD);
  bad.fields.email = 'not-an-email';
  assert.equal(utils.validatePayload(bad).valid, false);
});

test('rejects invalid outboundTicket', () => {
  const bad = structuredClone(VALID_PAYLOAD);
  bad.fields.outboundTicket = 'YES';
  assert.equal(utils.validatePayload(bad).valid, false);
});

test('rejects unknown field key', () => {
  const bad = structuredClone(VALID_PAYLOAD);
  bad.fields.extra = 'x';
  assert.equal(utils.validatePayload(bad).valid, false);
});

test('rejects merchant set to "-"', () => {
  const bad = structuredClone(VALID_PAYLOAD);
  bad.fields.merchant = '-';
  assert.equal(utils.validatePayload(bad).valid, false);
});

// 1b. Case identifier fallback order
test('resolves identifier from fields with priority nik, privyId, email, phone', () => {
  assert.equal(
    utils.identifierFromFields({ nik: 'NIK1', privyId: 'PRV1', email: 'a@b.com', phone: '0812' }),
    'NIK1'
  );
  assert.equal(
    utils.identifierFromFields({ privyId: 'PRV1', email: 'a@b.com', phone: '0812' }),
    'PRV1'
  );
  assert.equal(
    utils.identifierFromFields({ email: 'a@b.com', phone: '0812' }),
    'a@b.com'
  );
  assert.equal(utils.identifierFromFields({ phone: '0812' }), '0812');
  assert.equal(utils.identifierFromFields({ nik: ' - ', privyId: '' }), '');
});

test('resolveCaseIdentifier uses payload fallback when stored privy_id is "-"', () => {
  const item = {
    privy_id: '-',
    payload: { fields: { privyId: 'PRV1', nik: 'NIK1', email: 'a@b.com', phone: '0812' } },
  };
  assert.equal(utils.resolveCaseIdentifier(item), 'NIK1');
  assert.equal(utils.resolveCaseIdentifier({ privy_id: 'STORED' }), 'STORED');
  assert.equal(utils.resolveCaseIdentifier({ privy_id: '-', payload: { fields: {} } }), '-');
});

// 1c. Merchant search & snapshot data
test('merchant snapshot is clean and includes Bank BRI', () => {
  assert.ok(MERCHANTS.length > 5000);
  assert.equal(MERCHANTS.includes('Bank BRI'), true);
  assert.equal(MERCHANTS.includes('-'), false);
  assert.equal(MERCHANTS.some((name) => /[<>]/.test(name)), false);
  assert.equal(merchantSearch.MERCHANT_COUNT, MERCHANTS.length);
});

test('canonicalMerchantFor normalizes spaces and case', () => {
  assert.equal(merchantSearch.canonicalMerchantFor('  bank   bri '), 'Bank BRI');
  assert.equal(merchantSearch.canonicalMerchantFor('Merchant Baru'), '');
  assert.equal(merchantSearch.canonicalMerchantFor(''), '');
});

test('searchMerchants prioritizes prefix matches and limits suggestions', () => {
  const bri = merchantSearch.searchMerchants('Bank BRI');
  assert.equal(bri[0], 'Bank BRI');
  assert.ok(bri.length <= merchantSearch.MAX_MERCHANT_SUGGESTIONS);
  assert.equal(bri.includes('-'), false);

  const empty = merchantSearch.searchMerchants('');
  assert.equal(empty.length, merchantSearch.MAX_MERCHANT_SUGGESTIONS);

  const limited = merchantSearch.searchMerchants('bri', 5);
  assert.equal(limited.length, 5);
  assert.ok(limited.every((name) => name.toLowerCase().includes('bri')));
});

// 2. Security: service_role key detection
function makeFakeJwt(payload) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc(payload)}.sig`;
}

test('detects and rejects service_role JWT key', () => {
  assert.equal(utils.isServiceRoleKey(makeFakeJwt({ role: 'service_role' })), true);
  assert.equal(utils.isServiceRoleKey(makeFakeJwt({ role: 'anon' })), false);
  assert.equal(utils.isServiceRoleKey('sb_publishable_example'), false);
});

// 3. Asia/Jakarta timezone boundaries (UTC+7)
test('computes Asia/Jakarta date boundary across UTC midnight', () => {
  // 2026-12-30 16:59:59 UTC == 2026-12-30 23:59:59 WIB
  assert.equal(utils.getJakartaDateKey('2026-12-30T16:59:59Z'), '2026-12-30');
  // 2026-12-30 17:00:00 UTC == 2026-12-31 00:00:00 WIB
  assert.equal(utils.getJakartaDateKey('2026-12-30T17:00:00Z'), '2026-12-31');
});

test('generates Asia/Jakarta day range ISO strings', () => {
  const r = utils.getJakartaDayRangeIso('2026-12-31');
  assert.equal(r.start, '2026-12-31T00:00:00+07:00');
  assert.equal(r.end, '2026-12-31T23:59:59.999+07:00');
});

// 4. Daily Productivity Statistics (recorded_at, soft-delete, pending exclusion)
test('computes daily statistics strictly by recorded_at and excludes pending/deleted', () => {
  // Now: 2026-12-31 02:00:00 WIB (2026-12-30T19:00:00Z)
  const now = new Date('2026-12-30T19:00:00Z');
  const rows = [
    // Created yesterday, recorded TODAY (just after WIB midnight) -> counts TODAY
    { id: '1', recording_status: 'recorded', created_at: '2026-12-29T10:00:00Z', recorded_at: '2026-12-30T17:05:00Z', deleted_at: null },
    // Recorded YESTERDAY (just before WIB midnight) -> counts YESTERDAY
    { id: '2', recording_status: 'recorded', created_at: '2026-12-29T10:00:00Z', recorded_at: '2026-12-30T16:55:00Z', deleted_at: null },
    // Pending -> counts in pendingTotal ONLY
    { id: '3', recording_status: 'pending', created_at: '2026-12-30T18:00:00Z', recorded_at: null, deleted_at: null },
    // Reverted to pending (recorded_at null) -> counts in pendingTotal ONLY
    { id: '4', recording_status: 'pending', created_at: '2026-12-20T10:00:00Z', recorded_at: null, deleted_at: null },
    // Soft-deleted recorded case -> MUST BE EXCLUDED everywhere
    { id: '5', recording_status: 'recorded', created_at: '2026-12-30T18:00:00Z', recorded_at: '2026-12-30T18:10:00Z', deleted_at: '2026-12-30T18:20:00Z' },
    // Soft-deleted pending case -> MUST BE EXCLUDED everywhere
    { id: '6', recording_status: 'pending', created_at: '2026-12-30T18:00:00Z', recorded_at: null, deleted_at: '2026-12-30T18:20:00Z' },
    // Earlier in same month (Dec 2026) -> counts in thisMonth & recordedTotal
    { id: '7', recording_status: 'recorded', created_at: '2026-12-02T05:00:00Z', recorded_at: '2026-12-02T05:00:00Z', deleted_at: null }
  ];

  const result = stats.computeStatistics(rows, now);
  assert.equal(result.todayKey, '2026-12-31');
  assert.equal(result.today, 1);
  assert.equal(result.yesterday, 1);
  assert.equal(result.thisWeek, 2); // Mon 2026-12-28 .. Thu 2026-12-31
  assert.equal(result.thisMonth, 3);
  assert.equal(result.pendingTotal, 2);
  assert.equal(result.recordedTotal, 3);
  assert.equal(result.last7Days.length, 7);
  assert.equal(result.last30Days.length, 30);
  assert.equal(result.last7Days[6].date, '2026-12-31');
  assert.equal(result.last7Days[6].count, 1);
  assert.equal(result.last7Days[5].date, '2026-12-30');
  assert.equal(result.last7Days[5].count, 1);
});

test('computes statistics breakdown per case origin (Customer Care vs Merchant)', () => {
  const now = new Date('2026-12-30T19:00:00Z'); // 2026-12-31 02:00 WIB
  const rows = [
    // Customer Care recorded today (top-level column from backend select)
    { id: '1', recording_status: 'recorded', recorded_at: '2026-12-30T17:05:00Z', deleted_at: null, case_origin: 'Customer Care' },
    // Merchant recorded yesterday (payload fallback)
    { id: '2', recording_status: 'recorded', recorded_at: '2026-12-30T16:55:00Z', deleted_at: null, payload: { fields: { caseOrigin: 'Merchant' } } },
    // Merchant pending
    { id: '3', recording_status: 'pending', recorded_at: null, deleted_at: null, caseOrigin: 'merchant' },
    // Soft-deleted Merchant recorded -> excluded
    { id: '4', recording_status: 'recorded', recorded_at: '2026-12-30T18:00:00Z', deleted_at: '2026-12-30T18:20:00Z', case_origin: 'Merchant' },
    // Customer Care recorded earlier this month
    { id: '5', recording_status: 'recorded', recorded_at: '2026-12-02T05:00:00Z', deleted_at: null, payload: { fields: { caseOrigin: 'customer care' } } },
  ];

  const result = stats.computeStatistics(rows, now);
  assert.equal(result.today, 1);
  assert.equal(result.recordedTotal, 3);
  assert.equal(result.pendingTotal, 1);

  const care = result.byOrigin['Customer Care'];
  assert.equal(care.today, 1);
  assert.equal(care.yesterday, 0);
  assert.equal(care.thisWeek, 1);
  assert.equal(care.thisMonth, 2);
  assert.equal(care.recordedTotal, 2);
  assert.equal(care.pendingTotal, 0);
  assert.equal(care.last7Days.find((d) => d.date === '2026-12-31').count, 1);

  const merchant = result.byOrigin.Merchant;
  assert.equal(merchant.today, 0);
  assert.equal(merchant.yesterday, 1);
  assert.equal(merchant.thisWeek, 1);
  assert.equal(merchant.thisMonth, 1);
  assert.equal(merchant.recordedTotal, 1);
  assert.equal(merchant.pendingTotal, 1);
  assert.equal(merchant.last7Days.find((d) => d.date === '2026-12-30').count, 1);
});

// Password recovery fragment (default Supabase email template)
test('parses recovery redirect fragment with refresh token', () => {
  const parsed = parsePasswordRecoveryHash(
    '#access_token=abc&refresh_token=refresh-123&expires_in=3600&token_type=bearer&type=recovery'
  );
  assert.deepEqual(parsed, { refreshToken: 'refresh-123', error: '' });
});

test('parses recovery redirect fragment error', () => {
  const parsed = parsePasswordRecoveryHash(
    '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid'
  );
  assert.deepEqual(parsed, { refreshToken: '', error: 'access_denied' });
});

test('marks recovery fragment without refresh token as invalid', () => {
  assert.deepEqual(parsePasswordRecoveryHash('#type=recovery'), {
    refreshToken: '',
    error: 'invalid',
  });
});

test('ignores non-recovery fragments and empty hashes', () => {
  assert.equal(parsePasswordRecoveryHash(''), null);
  assert.equal(parsePasswordRecoveryHash('#'), null);
  assert.equal(parsePasswordRecoveryHash('#access_token=a&refresh_token=b&type=signup'), null);
  assert.equal(parsePasswordRecoveryHash('#some-anchor'), null);
});

console.log(`\nALL ${passed} TESTS PASSED`);
