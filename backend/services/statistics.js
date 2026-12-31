import { computeStatistics } from '../../src/lib/statisticsService.js';
import { HttpError } from '../lib/http.js';

export async function fetchStatistics(supabase, userId) {
  const { data, error } = await supabase
    .from('cases')
    .select('id,recording_status,recorded_at,deleted_at,case_origin:payload->fields->>caseOrigin')
    .eq('user_id', userId)
    .is('deleted_at', null)
    .limit(10000);

  if (error) {
    console.error('[statistics] gagal memuat:', error?.message || error);
    throw new HttpError(500, 'Gagal mengambil statistik.');
  }
  return computeStatistics(data || [], new Date());
}
