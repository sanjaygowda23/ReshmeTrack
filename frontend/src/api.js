export const MARKETS = ['Ramanagara', 'Siddlaghatta', 'Kollegal', 'Kolar'];
export const MARKET_KEYS = { Ramanagara: 'ram', Siddlaghatta: 'sid', Kollegal: 'kol', Kolar: 'kar' };
export const VARIETIES = ['BV', 'CB'];

const rupees = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
export const money = n => n == null ? '—' : '₹' + rupees.format(n);
export const roundMoney = n => '₹' + whole.format(n);
export const localDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const locale = lang => lang === 'kn' ? 'kn-IN-u-nu-latn' : 'en-IN';
export const shortDate = (iso, lang) => new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso));
export const daysOld = (iso, today) => Math.round((Date.parse(today) - Date.parse(iso)) / 864e5);
export const when = (iso, today, t, lang) => ({ 0: t.today, 1: t.yesterday })[daysOld(iso, today)] || shortDate(iso, lang);

// Demo rows exist so the API is never empty; farmers must never see them as prices.
export const realRate = (data, variety) => data?.rates.find(r => r.variety === variety && r.source !== 'demo');

export async function api(path, opts) {
  const r = await fetch('/api/v1/' + path, opts);
  if (!r.ok) throw Object.assign(new Error('request'), { status: r.status });
  return r.json();
}

// The same read, plus when it was saved if the app had to fall back to its offline copy.
export async function read(path) {
  const r = await fetch('/api/v1/' + path);
  if (!r.ok) throw Object.assign(new Error('request'), { status: r.status });
  return { data: await r.json(), savedAt: r.headers.get('X-From-Saved') ? r.headers.get('X-Saved-At') : null };
}

export const post = body => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json'},
  body: JSON.stringify(body),
});

export const errorKey = e => ({ 422: 'badinput', 429: 'limit' })[e.status] || 'error';
