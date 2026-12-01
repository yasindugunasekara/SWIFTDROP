import { API_URL, getMobileAccessToken, getMobileSessionRevision, isMobileSessionCurrent, logoutMobile, refreshMobileAccessToken } from './auth';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function mobileApiFetch(endpoint: string, options: RequestInit = {}) {
  const version = getMobileSessionRevision();
  const token = await getMobileAccessToken();
  const headers = new Headers(options.headers);
  if (!(typeof FormData !== 'undefined' && options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const request = async () => {
    try {
      return await fetch(`${API_URL}${endpoint}`, { ...options, headers });
    } catch (netErr) {
      if (API_URL.includes(':5000')) {
        const altUrl = API_URL.replace(':5000', ':3000');
        try {
          return await fetch(`${altUrl}${endpoint}`, { ...options, headers });
        } catch {
          // Both unreachable
        }
      }
      throw netErr;
    }
  };
  let response = await request();
  if (response.status === 401 && token && isMobileSessionCurrent(version)) {
    const fresh = await refreshMobileAccessToken(token);
    if (fresh && isMobileSessionCurrent(version)) {
      headers.set('Authorization', `Bearer ${fresh}`);
      response = await request();
    }
  }
  if (token && !isMobileSessionCurrent(version)) throw new Error('Your session has changed. Please try again.');

  if (!response.ok) {
    if (response.status === 401 && token) await logoutMobile();
    if (response.status === 401) throw new ApiError(401, 'Your session expired. Please sign in again.');
    const data = await response.json().catch(() => null);
    const message = typeof data?.error === 'string' && data.error ? data.error : `Request failed (${response.status}). Please retry.`;
    throw new ApiError(response.status, message);
  }

  return response.json();
}
