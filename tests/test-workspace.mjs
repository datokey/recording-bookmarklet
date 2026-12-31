import assert from 'node:assert/strict';
import * as utils from '../src/lib/payloadValidator.js';
import * as stats from '../src/lib/statisticsService.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS:', name);
}

const VALID_PAYLOAD = {
  app: 'ticket-prep',
  schemaVersion: 3,
  fields: {
    privyId: 'PRV12345',
    nik: '3201010101010001',
    phone: '081234567890',
    email: 'user@example.com',
    merchant: 'Bank BRI',
    caseOrigin: 'Customer Care',
    outboundTicket: '-',
    detailCases: 'Apa Itu Privy'
  }
};

// 1. Payload Validation
test('accepts valid schemaVersion 3 payload', () => {
  const res = utils.validatePayload(VALID_PAYLOAD);
  assert.equal(res.valid, true);
  assert.equal(res.payload.fields.merchant, 'Bank BRI');
});

test('accepts valid schemaVersion 3 JSON string', () => {
  const res = utils.validatePayload(JSON.stringify(VALID_PAYLOAD, null, 2));
  assert.equal(res.valid, true);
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

console.log(`\nALL ${passed} TESTS PASSED`);
