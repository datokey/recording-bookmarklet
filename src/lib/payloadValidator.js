/* Ticket Prep — Shared payload validator & Asia/Jakarta date utilities (ES Module). */

export const APP_ID = 'ticket-prep';
export const SCHEMA_VERSION = 4;
export const LEGACY_SCHEMA_VERSION = 2;
export const LEGACY_SCHEMA_V3 = 3;
export const OUTBOUND_LOCK = '-';
export const JAKARTA_TZ = 'Asia/Jakarta';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_ORIGINS = ['Customer Care', 'Merchant'];
const ALLOWED_KEYS = ['privyId', 'nik', 'phone', 'email', 'merchant', 'requester', 'caseOrigin', 'outboundTicket', 'detailCases'];
const V3_KEYS = ['privyId', 'nik', 'phone', 'email', 'merchant', 'caseOrigin', 'outboundTicket', 'detailCases'];
const LEGACY_KEYS = ['privyId', 'nik', 'phone', 'email', 'caseOrigin', 'outboundTicket', 'detailCases'];

export function cleanText(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

export function buildRequesterName(merchant) {
  const name = cleanText(merchant);
  return name ? `Agen ${name}` : '';
}

const IDENTIFIER_FIELDS = ['nik', 'privyId', 'email', 'phone'];

function usableIdentifier(value) {
  const text = cleanText(value);
  return text && text !== OUTBOUND_LOCK ? text : '';
}

export function identifierFromFields(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return '';
  for (const key of IDENTIFIER_FIELDS) {
    const value = usableIdentifier(fields[key]);
    if (value) return value;
  }
  return '';
}

export function resolveCaseIdentifier(item) {
  const stored = usableIdentifier(item?.privy_id);
  if (stored) return stored;
  const fields = item?.payload?.fields || item?.fields;
  return identifierFromFields(fields) || OUTBOUND_LOCK;
}

export function validatePayload(input, allowedOrigins) {
  const origins = Array.isArray(allowedOrigins) && allowedOrigins.length ? allowedOrigins : DEFAULT_ORIGINS;
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input.trim());
    } catch {
      return { valid: false, error: 'JSON payload tidak valid. Periksa sintaks koma, tanda kutip, atau kurung.' };
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, error: 'Payload harus berupa objek JSON.' };
  }
  if (data.app !== APP_ID) {
    return { valid: false, error: `Penanda "app" pada payload harus "${APP_ID}".` };
  }
  const isLegacyV2 = data.schemaVersion === LEGACY_SCHEMA_VERSION;
  const isLegacyV3 = data.schemaVersion === LEGACY_SCHEMA_V3;
  const isLegacy = isLegacyV2 || isLegacyV3;
  if (data.schemaVersion !== SCHEMA_VERSION && !isLegacy) {
    return { valid: false, error: 'schemaVersion tidak didukung (harus 4 atau legacy 2/3).' };
  }
  const f = data.fields;
  if (!f || typeof f !== 'object' || Array.isArray(f)) {
    return { valid: false, error: 'Payload harus memiliki objek "fields".' };
  }
  const allowedKeys = isLegacyV2 ? LEGACY_KEYS : isLegacyV3 ? V3_KEYS : ALLOWED_KEYS;
  const unknownKeys = Object.keys(f).filter((k) => !allowedKeys.includes(k));
  if (unknownKeys.length) {
    return { valid: false, error: `Field tidak dikenal di payload: ${unknownKeys.join(', ')}.` };
  }

  const optionalText = [
    ['privyId', 'PrivyID'],
    ['nik', 'NIK/Passport'],
    ['phone', 'Nomor HP'],
    ['email', 'Email'],
  ];
  for (const [key, label] of optionalText) {
    if (f[key] !== undefined && f[key] !== null && typeof f[key] !== 'string') {
      return { valid: false, error: `${label} harus berupa teks.` };
    }
  }
  if (typeof f.email === 'string' && f.email.trim() && !EMAIL_RE.test(f.email.trim())) {
    return { valid: false, error: 'Format email pada payload belum valid.' };
  }

  if (typeof f.detailCases !== 'string' || !f.detailCases.trim()) {
    return { valid: false, error: 'Detail Cases wajib berupa teks dan tidak boleh kosong.' };
  }

  if (typeof f.caseOrigin !== 'string' || !origins.includes(f.caseOrigin.trim())) {
    return { valid: false, error: 'Case Origin pada payload tidak dikenali.' };
  }

  if (typeof f.outboundTicket !== 'string' || f.outboundTicket.trim() !== OUTBOUND_LOCK) {
    return { valid: false, error: 'Outbound Ticket harus bernilai "-".' };
  }

  if (!isLegacyV2) {
    if (typeof f.merchant !== 'string' || !cleanText(f.merchant) || cleanText(f.merchant) === OUTBOUND_LOCK) {
      return { valid: false, error: 'Nama Merchant wajib diisi dan tidak boleh "-".' };
    }
  }

  if (data.schemaVersion === SCHEMA_VERSION) {
    if (typeof f.requester !== 'string' || !cleanText(f.requester)) {
      return { valid: false, error: 'Requester wajib diisi pada payload schemaVersion 4.' };
    }
    if (cleanText(f.requester) !== buildRequesterName(f.merchant)) {
      return { valid: false, error: 'Requester harus bernilai "Agen " diikuti Nama Merchant.' };
    }
  }

  return { valid: true, payload: data };
}

export function decodeJwtPayload(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function isServiceRoleKey(key) {
  const payload = decodeJwtPayload(key);
  return !!(payload && payload.role === 'service_role');
}

export function getJakartaDateKey(dateInput) {
  if (!dateInput) return '';
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  return `${map.year}-${map.month}-${map.day}`;
}

export function shiftDateKey(dateKey, deltaDays) {
  const [y0, m0, d0] = String(dateKey).split('-').map(Number);
  const d = new Date(Date.UTC(y0, m0 - 1, d0 + deltaDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getJakartaWeekStartKey(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const day = utc.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return shiftDateKey(dateKey, diffToMonday);
}

export function getJakartaDayRangeIso(dateKey) {
  return {
    start: `${dateKey}T00:00:00+07:00`,
    end: `${dateKey}T23:59:59.999+07:00`,
  };
}

export function formatJakartaDateTime(dateInput) {
  if (!dateInput) return '—';
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: JAKARTA_TZ,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' WIB'
  );
}

export function formatShortDateLabel(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
  }).format(utc);
}
