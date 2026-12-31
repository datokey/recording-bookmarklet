export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch(path, { method = 'GET', body, signal, skipAuthEvent = false } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.', 0);
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const fallback = response.status === 401
      ? 'Sesi berakhir. Silakan masuk kembali.'
      : 'Permintaan gagal diproses. Coba lagi.';
    const message = (data && typeof data.error === 'string' && data.error) || fallback;
    const error = new ApiError(message, response.status);
    if (response.status === 401 && !skipAuthEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('ticket-prep:unauthorized'));
    }
    throw error;
  }

  return data;
}
