/* Ticket Prep — Case API client (backend only, cookie session). */
import { apiFetch } from './apiClient';

export async function listCases(params = {}) {
  const query = new URLSearchParams();
  if (params.search) query.set('search', params.search);
  if (params.status) query.set('status', params.status);
  if (params.date) query.set('date', params.date);
  if (params.sort) query.set('sort', params.sort);
  if (params.page) query.set('page', String(params.page));
  if (params.pageSize) query.set('pageSize', String(params.pageSize));
  const suffix = query.toString();
  return apiFetch(`/api/cases${suffix ? `?${suffix}` : ''}`);
}

export async function createCase(payloadObj, caseDetails = '', recordingStatus = 'pending', copied = false) {
  return apiFetch('/api/cases', {
    method: 'POST',
    body: { payload: payloadObj, caseDetails, recordingStatus, copied: copied === true },
  });
}

export async function updateCase(id, patch) {
  return apiFetch(`/api/cases/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: patch,
  });
}

export async function setRecordingStatus(id, status) {
  return apiFetch(`/api/cases/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export async function markCaseCopied(id) {
  return apiFetch(`/api/cases/${encodeURIComponent(id)}/copied`, {
    method: 'PATCH',
  });
}

export async function softDeleteCase(id) {
  return apiFetch(`/api/cases/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
