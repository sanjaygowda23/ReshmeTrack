// Signed-in requests. The session is an HttpOnly cookie, so no script ever holds it.
export async function call(path, method = 'GET', body) {
  const r = await fetch('/api/v1/admin/' + path, {
    method, cache: 'no-store',
    headers: { 'X-Requested-With': 'ReshmeTrack', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
  });
  const data = await r.json().catch(() => null);
  if (r.ok) return data;
  throw Object.assign(new Error('request'), { status: r.status, detail: typeof data?.detail === 'string' ? data.detail : '' });
}

const CODES = ['wrong', 'locked', 'busy', 'weak', 'not_yours', 'super_only', 'no_access', 'username', 'username_taken'];
export const message = e => CODES.includes(e.detail) ? e.detail : ({ 401: 'expired', 404: 'gone', 409: 'conflict', 422: 'badinput', 429: 'locked' })[e.status] || 'error';
