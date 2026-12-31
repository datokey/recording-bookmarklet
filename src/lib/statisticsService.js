/* Ticket Prep — Daily Productivity Statistics (Asia/Jakarta, based strictly on recorded_at). */
import { apiFetch } from './apiClient.js';
import { CASE_ORIGINS } from '../data/options.js';
import {
  JAKARTA_TZ,
  formatShortDateLabel,
  getJakartaDateKey,
  getJakartaWeekStartKey,
  shiftDateKey,
} from './payloadValidator.js';

function normalizeCaseOrigin(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === 'customer care') return 'Customer Care';
  if (raw === 'merchant') return 'Merchant';
  return '';
}

function resolveCaseOrigin(row) {
  const payload = row?.payload && typeof row.payload === 'object' ? row.payload : null;
  return normalizeCaseOrigin(
    row?.case_origin ?? row?.caseOrigin ?? payload?.fields?.caseOrigin
  );
}

function createAccumulator() {
  return {
    dailyCounts: Object.create(null),
    today: 0,
    yesterday: 0,
    thisWeek: 0,
    thisMonth: 0,
    pendingTotal: 0,
    recordedTotal: 0,
  };
}

function accumulateRow(acc, row, ctx) {
  if (row.recording_status === 'pending') {
    acc.pendingTotal += 1;
    return;
  }
  if (row.recording_status === 'recorded' && row.recorded_at) {
    const key = getJakartaDateKey(row.recorded_at);
    if (!key) return;
    acc.recordedTotal += 1;
    acc.dailyCounts[key] = (acc.dailyCounts[key] || 0) + 1;
    if (key === ctx.todayKey) acc.today += 1;
    if (key === ctx.yesterdayKey) acc.yesterday += 1;
    if (key >= ctx.weekStartKey && key <= ctx.todayKey) acc.thisWeek += 1;
    if (key.slice(0, 7) === ctx.monthPrefix) acc.thisMonth += 1;
  }
}

function buildSeries(dailyCounts, days, todayKey) {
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

function finalizeAccumulator(acc, todayKey) {
  return {
    today: acc.today,
    yesterday: acc.yesterday,
    thisWeek: acc.thisWeek,
    thisMonth: acc.thisMonth,
    pendingTotal: acc.pendingTotal,
    recordedTotal: acc.recordedTotal,
    last7Days: buildSeries(acc.dailyCounts, 7, todayKey),
    last30Days: buildSeries(acc.dailyCounts, 30, todayKey),
  };
}

export function computeStatistics(rows, nowInput) {
  const list = Array.isArray(rows) ? rows : [];
  const now = nowInput instanceof Date ? nowInput : new Date(nowInput || Date.now());
  const todayKey = getJakartaDateKey(now);
  const ctx = {
    todayKey,
    yesterdayKey: shiftDateKey(todayKey, -1),
    weekStartKey: getJakartaWeekStartKey(todayKey),
    monthPrefix: todayKey.slice(0, 7),
  };

  const total = createAccumulator();
  const byOriginAcc = Object.create(null);
  for (const origin of CASE_ORIGINS) byOriginAcc[origin] = createAccumulator();

  for (const row of list) {
    if (!row || row.deleted_at) continue;
    accumulateRow(total, row, ctx);
    const origin = resolveCaseOrigin(row);
    if (origin && byOriginAcc[origin]) {
      accumulateRow(byOriginAcc[origin], row, ctx);
    }
  }

  const byOrigin = {};
  for (const origin of CASE_ORIGINS) {
    byOrigin[origin] = finalizeAccumulator(byOriginAcc[origin], todayKey);
  }

  return {
    timezone: JAKARTA_TZ,
    todayKey,
    ...finalizeAccumulator(total, todayKey),
    byOrigin,
  };
}

export async function fetchStatistics() {
  return apiFetch('/api/statistics');
}
