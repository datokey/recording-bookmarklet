/* Ticket Prep — Daily Productivity Statistics (Asia/Jakarta, based strictly on recorded_at). */
import { apiFetch } from './apiClient.js';
import {
  JAKARTA_TZ,
  formatShortDateLabel,
  getJakartaDateKey,
  getJakartaWeekStartKey,
  shiftDateKey,
} from './payloadValidator.js';

export function computeStatistics(rows, nowInput) {
  const list = Array.isArray(rows) ? rows : [];
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput || Date.now());
  const todayKey = getJakartaDateKey(now);
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const weekStartKey = getJakartaWeekStartKey(todayKey);
  const monthPrefix = todayKey.slice(0, 7);

  const dailyCounts = Object.create(null);
  let today = 0;
  let yesterday = 0;
  let thisWeek = 0;
  let thisMonth = 0;
  let pendingTotal = 0;
  let recordedTotal = 0;

  for (const row of list) {
    if (!row || row.deleted_at) continue;
    if (row.recording_status === 'pending') {
      pendingTotal += 1;
      continue;
    }
    if (row.recording_status === 'recorded' && row.recorded_at) {
      const key = getJakartaDateKey(row.recorded_at);
      if (!key) continue;
      recordedTotal += 1;
      dailyCounts[key] = (dailyCounts[key] || 0) + 1;
      if (key === todayKey) today += 1;
      if (key === yesterdayKey) yesterday += 1;
      if (key >= weekStartKey && key <= todayKey) thisWeek += 1;
      if (key.slice(0, 7) === monthPrefix) thisMonth += 1;
    }
  }

  function buildSeries(days) {
    const series = [];
    for (let d = days - 1; d >= 0; d -= 1) {
      const key = shiftDateKey(todayKey, -d);
      series.push({
        date: key,
        label: formatShortDateLabel(key),
        count: dailyCounts[key] || 0,
      });
    }
    return series;
  }

  return {
    timezone: JAKARTA_TZ,
    todayKey,
    today,
    yesterday,
    thisWeek,
    thisMonth,
    pendingTotal,
    recordedTotal,
    last7Days: buildSeries(7),
    last30Days: buildSeries(30),
  };
}

export async function fetchStatistics() {
  return apiFetch('/api/statistics');
}
