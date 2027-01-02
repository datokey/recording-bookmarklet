import { apiFetch } from './apiClient';

export function listMembers({ search = '', page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (search) params.set('search', search);
  return apiFetch(`/api/admin/members?${params.toString()}`);
}

export function createMember({ email, temporaryPassword, mustChangePassword = true }) {
  const body = { email, mustChangePassword: mustChangePassword !== false };
  if (temporaryPassword) body.temporaryPassword = temporaryPassword;
  return apiFetch('/api/admin/members', { method: 'POST', body });
}

export function createMemberPasswordLink(memberId) {
  return apiFetch(`/api/admin/members/${encodeURIComponent(memberId)}/set-password-link`, {
    method: 'POST',
  });
}

export function deactivateMember(memberId) {
  return apiFetch(`/api/admin/members/${encodeURIComponent(memberId)}/deactivate`, {
    method: 'POST',
  });
}
