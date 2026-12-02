export const DEMO = import.meta.env.VITE_DEMO === '1';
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
// The demo shows plain dates: "today" or "yesterday" would be wrong for anyone visiting later.
export function when(iso, today, t, lang) {
  const near = [t.today, t.yesterday][daysOld(iso, today)];
  return DEMO || !near ? shortDate(iso, lang) : near;
}

// Demo rows exist so the API is never empty; farmers must never see them as prices.
export const realRate = (data, variety) => data?.rates.find(r => r.variety === variety && r.source !== 'demo');

// The public demo has no backend: it reads a snapshot of real CSB prices published with the site.
let snapshot;
async function demo(path) {
  snapshot ??= fetch(import.meta.env.BASE_URL + 'demo.json').then(r => r.json());
  const s = await snapshot, u = new URL(path, 'https://x/'), m = s.markets[u.searchParams.get('market')];
  if (u.pathname === '/status') return s.status;
  if (u.pathname === '/rates/latest' && m) return { today: s.today, rates: m.latest };
  if (u.pathname === '/rates/history' && m) {
    const from = new Date(Date.parse(s.today) - (Number(u.searchParams.get('days')) - 1) * 864e5).toISOString().slice(0, 10);
    return m.history.filter(r => r.auction_date >= from);
  }
  throw Object.assign(new Error('demo'), { status: 503 });
}
export const demoDate = async () => DEMO ? (await demo('status'), (await snapshot).today) : null;

export async function api(path, opts) {
  if (DEMO) return demo(path);
  const r = await fetch('/api/v1/' + path, opts);
  if (!r.ok) throw Object.assign(new Error('request'), { status: r.status });
  return r.json();
}

// The same read, plus when it was saved if the app had to fall back to its offline copy.
export async function read(path) {
  if (DEMO) return { data: await demo(path), savedAt: null };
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
