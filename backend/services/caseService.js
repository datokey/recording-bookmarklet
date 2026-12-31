import { identifierFromFields, validatePayload } from '../../src/lib/payloadValidator.js';
import { CASE_ORIGINS } from '../../src/data/options.js';
import { getJakartaDayRangeIso } from '../../src/lib/payloadValidator.js';
import { HttpError } from '../lib/http.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CASE_COLUMNS = 'id,user_id,privy_id,merchant_name,case_title,case_details,payload,recording_status,created_at,updated_at,recorded_at';

function isMissingLastCopiedColumn(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  if (code === '42703' || code === 'PGRST204') return true;
  const message = `${error.message || ''} ${error.details || ''}`.toLowerCase();
  return (
    message.includes('last_copied_at')
    && (message.includes('does not exist') || message.includes('could not find') || message.includes('unknown column'))
  );
}

function escapeLike(value) {
  return String(value || '').replace(/[%_,()"\\]/g, '').trim();
}

function requireId(id) {
  if (!UUID_RE.test(String(id || ''))) throw new HttpError(400, 'ID case tidak valid.');
  return id;
}

function dbFailure(context, error) {
  console.error(`[cases] ${context}:`, error?.message || error);
  return new HttpError(500, 'Terjadi kesalahan saat mengakses data case.');
}

function handleSingleError(context, error, data) {
  if (error) {
    if (error.code === 'PGRST116') {
      return new HttpError(404, 'Case tidak ditemukan atau Anda tidak memiliki akses.');
    }
    return dbFailure(context, error);
  }
  if (!data) return new HttpError(404, 'Case tidak ditemukan atau Anda tidak memiliki akses.');
  return null;
}

export async function listCases(supabase, userId, params = {}) {
  const page = Math.max(1, Number.parseInt(params.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(params.pageSize, 10) || 12));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const ascending = params.sort === 'oldest';

  let query = supabase
    .from('cases')
    .select(CASE_COLUMNS, { count: 'exact' })
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending })
    .range(from, to);

  if (params.status === 'pending' || params.status === 'recorded') {
    query = query.eq('recording_status', params.status);
  }

  const search = escapeLike(params.search);
  if (search) {
    const pattern = `%${search}%`;
    query = query.or(
      `privy_id.ilike.${pattern},merchant_name.ilike.${pattern},case_title.ilike.${pattern}`
    );
  }

  if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    const range = getJakartaDayRangeIso(params.date);
    query = query.gte('created_at', range.start).lte('created_at', range.end);
  }

  const [{ data, error, count }, lastCopied] = await Promise.all([
    query,
    getLastCopiedCase(supabase, userId),
  ]);
  if (error) throw dbFailure('gagal memuat daftar', error);

  const rows = Array.isArray(data) ? data : [];
  return {
    items: rows,
    total: typeof count === 'number' ? count : rows.length,
    page,
    pageSize,
    lastCopied,
  };
}

export async function getLastCopiedCase(supabase, userId) {
  const { data, error } = await supabase
    .from('cases')
    .select('id,last_copied_at')
    .eq('user_id', userId)
    .is('deleted_at', null)
    .not('last_copied_at', 'is', null)
    .order('last_copied_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isMissingLastCopiedColumn(error)) return null;
    throw dbFailure('gagal memuat case terakhir disalin', error);
  }
  if (!data) return null;
  return { caseId: data.id, copiedAt: data.last_copied_at };
}

export async function createCase(supabase, userId, body = {}) {
  const check = validatePayload(body.payload, CASE_ORIGINS);
  if (!check.valid) throw new HttpError(400, check.error);

  const recordingStatus = body.recordingStatus === undefined ? 'pending' : body.recordingStatus;
  if (recordingStatus !== 'pending' && recordingStatus !== 'recorded') {
    throw new HttpError(400, 'Status recording tidak valid.');
  }

  const fields = check.payload.fields;
  const copied = body.copied === true;
  const copiedAt = copied ? new Date().toISOString() : null;
  const record = {
    user_id: userId,
    privy_id: identifierFromFields(fields) || '-',
    merchant_name: String(fields.merchant || '-').trim(),
    case_title: String(fields.detailCases).trim(),
    case_details: String(body.caseDetails || '').trim().slice(0, 2000),
    payload: check.payload,
    recording_status: recordingStatus,
    recorded_at: recordingStatus === 'recorded' ? new Date().toISOString() : null,
    ...(copied ? { last_copied_at: copiedAt } : {}),
  };

  let { data, error } = await supabase.from('cases').insert(record).select(CASE_COLUMNS).single();
  if (error && copied && isMissingLastCopiedColumn(error)) {
    const { last_copied_at: _ignored, ...recordWithoutCopied } = record;
    ({ data, error } = await supabase
      .from('cases')
      .insert(recordWithoutCopied)
      .select(CASE_COLUMNS)
      .single());
  }
  if (error) throw dbFailure('gagal menyimpan', error);
  if (copied && data && !data.last_copied_at) {
    return { ...data, last_copied_at: copiedAt };
  }
  return data;
}

export async function updateCase(supabase, userId, idInput, patch = {}) {
  const id = requireId(idInput);
  const check = validatePayload(patch.payload, CASE_ORIGINS);
  if (!check.valid) throw new HttpError(400, check.error);

  const patchedPrivyId = String(patch.privyId || '').trim();
  const privyId = (patchedPrivyId && patchedPrivyId !== '-' ? patchedPrivyId : '')
    || identifierFromFields(check.payload.fields)
    || '-';
  const merchantName = String(patch.merchantName || '').trim();
  const caseTitle = String(patch.caseTitle || '').trim();
  const caseDetails = String(patch.caseDetails || '').trim().slice(0, 2000);

  if (!merchantName) throw new HttpError(400, 'Merchant Name wajib diisi.');
  if (!caseTitle) throw new HttpError(400, 'Case Title wajib diisi.');

  const { data, error } = await supabase
    .from('cases')
    .update({
      privy_id: privyId,
      merchant_name: merchantName,
      case_title: caseTitle,
      case_details: caseDetails,
      payload: check.payload,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .select(CASE_COLUMNS)
    .single();

  const failure = handleSingleError('gagal memperbarui', error, data);
  if (failure) throw failure;
  return data;
}

export async function setRecordingStatus(supabase, userId, idInput, status) {
  const id = requireId(idInput);
  if (status !== 'pending' && status !== 'recorded') {
    throw new HttpError(400, 'Status recording tidak valid.');
  }

  const { data, error } = await supabase
    .from('cases')
    .update({
      recording_status: status,
      recorded_at: status === 'recorded' ? new Date().toISOString() : null,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .select(CASE_COLUMNS)
    .single();

  const failure = handleSingleError('gagal mengubah status', error, data);
  if (failure) throw failure;
  return data;
}

export async function markCaseCopied(supabase, userId, idInput) {
  const id = requireId(idInput);
  const copiedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from('cases')
    .update({ last_copied_at: copiedAt })
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .select(CASE_COLUMNS)
    .single();

  if (isMissingLastCopiedColumn(error)) {
    throw new HttpError(500, 'Kolom penanda terakhir disalin belum tersedia di database. Terapkan migrasi terbaru.');
  }
  const failure = handleSingleError('gagal menandai terakhir disalin', error, data);
  if (failure) throw failure;
  return { ...data, last_copied_at: copiedAt };
}

export async function softDeleteCase(supabase, userId, idInput) {
  const id = requireId(idInput);

  const { data, error } = await supabase
    .from('cases')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .select(CASE_COLUMNS)
    .single();

  const failure = handleSingleError('gagal menghapus', error, data);
  if (failure) throw failure;
  return data;
}
