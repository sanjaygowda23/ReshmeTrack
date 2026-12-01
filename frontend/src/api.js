export const MARKETS = ['Ramanagara', 'Siddlaghatta', 'Kollegal', 'Kolar'];
export const MARKET_KEYS = { Ramanagara: 'ram', Siddlaghatta: 'sid', Kollegal: 'kol', Kolar: 'kar' };
export const VARIETIES = ['BV', 'CB'];

export const money = n => n == null ? '—' : '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const localDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export async function api(path, opts) {
  const r = await fetch('/api/v1/' + path, opts);
  if (!r.ok) throw Object.assign(new Error('request'), { status: r.status });
  return r.json();
}

export const post = (body, key) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Admin-Key': key } : {}) },
  body: JSON.stringify(body),
});

export const errorKey = e => ({ 401: 'badkey', 422: 'badinput', 429: 'limit' })[e.status] || 'error';
