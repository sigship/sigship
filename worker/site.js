// The sigship.dev Worker. It serves the static site, takes waitlist and Lookout sign-ups, and draws badge pictures at /b/<ID>.svg.
import { ID_RE, OWN_ID, OWN_SITE, badgeSvg } from '../scripts/badge-id.js';
// Sign-ups are passed on to private addresses held in the Worker secrets WAITLIST_URL and LOOKOUT_API,
// which never appear in the page. WAITLIST_SECRET is an optional second lock. 'lookout' is the Monday notice.
const PLANS = new Set(['pro', 'business', 'solo', 'team', 'agency', 'cloud', 'lookout']);
const TOOLS = new Set(['lovable', 'bolt', 'replit', 'v0', 'cursor', 'claude-code', 'codex', 'copilot', 'windsurf', 'other']);
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,24}$/i;
// A real person takes a few seconds to fill the form. Bots post at once.
const MIN_FILL_MS = 2500;
// Where the records of issued badges are looked up.
const BADGE_API = 'https://app.sigship.dev/api/v1/badges/';
const LICENCE_BADGE_API = 'https://api.sigship.dev/v1/badge/';
const RECORD_TTL = 300;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const clean = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max) : '');
// A value that starts with = + - or @ can run as a formula if it is ever opened in a spreadsheet. A leading quote keeps it plain text.
const cell = (text) => (/^[=+\-@]/.test(text) ? `'${text}` : text);
const SORRY = 'Something went wrong on our side. Try again in a minute.';

async function readForm(request) {
  const type = request.headers.get('content-type') ?? '';
  if (type.includes('application/json')) return { data: await request.json(), wantsJson: true };
  const form = await request.formData();
  return { data: Object.fromEntries(form), wantsJson: false };
}

// Shared by the waitlist and the Lookout form: read the entry, drop bots, check the email.
// Returns { data, reply } or a Response to send straight back.
async function intake(request, { now, back, key }) {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  let data;
  let wantsJson;
  try {
    ({ data, wantsJson } = await readForm(request));
  } catch {
    return json({ error: 'Send the form again.' }, 400);
  }
  // Plain HTML form posts (no JavaScript) get sent back to the page with the result in the address.
  const reply = (status, ok, error) =>
    wantsJson ? json(ok ? { ok: true } : { error }, status) : Response.redirect(new URL(`${back}?${key}=${ok ? 'ok' : 'error'}#${key}`, request.url).toString(), 303);
  // Bots fill the hidden field or post too fast. Tell them it worked and keep nothing.
  if (clean(data.website, 200)) return reply(200, true);
  const started = Number(data.started);
  if (Number.isFinite(started) && now() - started < MIN_FILL_MS) return reply(200, true);
  const email = clean(data.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return reply(400, false, 'Enter a valid email address.');
  return { data, email, reply };
}

async function store(row, env, fetch) {
  try {
    const res = await fetch(env.WAITLIST_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(env.WAITLIST_SECRET ? { secret: env.WAITLIST_SECRET } : {}), ...row }), redirect: 'follow' });
    const body = await res.json().catch(() => ({}));
    return res.ok && body.ok === true;
  } catch {
    return false;
  }
}

export async function waitlist(request, env, { fetch = globalThis.fetch, now = Date.now } = {}) {
  const in_ = await intake(request, { now, back: '/', key: 'waitlist' });
  if (in_ instanceof Response) return in_;
  const { data, email, reply } = in_;
  const plan = clean(data.plan, 20).toLowerCase();
  const tool = clean(data.tool, 20).toLowerCase();
  if (!PLANS.has(plan)) return reply(400, false, 'Choose a plan.');
  if (!env.WAITLIST_URL) return reply(503, false, 'The waitlist is not open yet. Email support@sigship.dev and we will add you.');
  let link = clean(data.link, 200);
  if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
  if (link && !/^https?:\/\/[\w.-]+\.[a-z]{2,}(?:[/?#][^\s]*)?$/i.test(link)) return reply(400, false, 'The link should look like https://yourapp.com.');
  const row = { email: cell(email), name: cell(clean(data.name, 80)), building: cell(clean(data.building, 300)), link: cell(link), plan, tool: TOOLS.has(tool) ? tool : '', country: clean(request.headers.get('cf-ipcountry') ?? '', 4), at: new Date(now()).toISOString() };
  return (await store(row, env, fetch)) ? reply(200, true) : reply(502, false, SORRY);
}

// The Monday notice sign-up from /lookout/.
export async function lookout(request, env, { fetch = globalThis.fetch, now = Date.now } = {}) {
  const in_ = await intake(request, { now, back: '/lookout/', key: 'lookout' });
  if (in_ instanceof Response) return in_;
  const { email, reply } = in_;
  const country = clean(request.headers.get('cf-ipcountry') ?? '', 4);
  if (env.LOOKOUT_API) {
    try {
      const res = await fetch(env.LOOKOUT_API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, source: 'sigship.dev', country }) });
      if (res.status === 400) return reply(400, false, 'Enter a valid email address.');
      if (!res.ok) return reply(502, false, SORRY);
      return reply(200, true);
    } catch {
      return reply(502, false, SORRY);
    }
  }
  if (!env.WAITLIST_URL) return reply(503, false, 'The list is not open yet. Email support@sigship.dev and we will add you.');
  const row = { email: cell(email), name: '', plan: 'lookout', tool: '', country, at: new Date(now()).toISOString() };
  return (await store(row, env, fetch)) ? reply(200, true) : reply(502, false, SORRY);
}

// The record for an issued badge level. Cached for five minutes. A missing or broken record is null, which draws the grey "not issued" badge.
async function record(id, env, fetch) {
  const sources = [`${env.BADGE_API || BADGE_API}${id}`];
  if (id[3] === 'D') sources.push(`${env.LICENCE_BADGE_API || LICENCE_BADGE_API}${id}`);
  for (const url of sources) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, cf: { cacheTtl: RECORD_TTL, cacheEverything: true } });
      if (!res.ok) continue;
      const rec = await res.json();
      if (rec && rec.id === id && typeof rec.level === 'string') return rec;
    } catch { /* next source */ }
  }
  return null;
}

// Self-checked (S) badges for any site come from the formula. Every other level comes from its record.
// sigship.dev's own Live-checked badge is drawn here when the record store has nothing yet.
export async function badge(pathname, env = {}, { fetch = globalThis.fetch, now = Date.now } = {}) {
  const id = decodeURIComponent(pathname.slice(3, -4)).toUpperCase();
  const headers = { 'content-type': 'image/svg+xml; charset=utf-8', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" };
  if (!pathname.endsWith('.svg') || !ID_RE.test(id)) return new Response('Not a SIGSHIP badge.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (id[3] === 'S') return new Response(badgeSvg(id), { headers: { ...headers, 'cache-control': 'public, max-age=86400' } });
  let rec = await record(id, env, fetch);
  if (!rec && id === OWN_ID) rec = { id, level: 'L', state: 'live', site: OWN_SITE };
  return new Response(badgeSvg(id, rec, now()), { headers: { ...headers, 'cache-control': `public, max-age=${RECORD_TTL}` } });
}

// ---------- Product Hunt badge: fetched here so visitors never load anything from Product Hunt ----------
// The badge carries a live upvote count. The Worker fetches it at most every few minutes and serves it from
// sigship.dev. If Product Hunt is down or sends anything but a plain SVG, the saved copy without a count is served,
// so the page never shows a wrong number.
const PH_POST = '1308610';
const PH_TTL = 300;
const SVG_HEADERS = { 'content-type': 'image/svg+xml; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff' };
export const safeSvg = (text) => typeof text === 'string' && text.length < 20000 && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(text) && !/<script|<foreignObject|\son[a-z]+\s*=|(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|javascript:|data:)|url\(\s*["']?\s*(?:https?:|\/\/)/i.test(text);
export async function productHuntBadge(theme, env = {}, { fetch = globalThis.fetch } = {}) {
  if (theme !== 'light' && theme !== 'dark') return new Response('Not found.', { status: 404 });
  try {
    const res = await fetch(`https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=${PH_POST}&theme=${theme}`, { cf: { cacheTtl: PH_TTL, cacheEverything: true } });
    const text = res.ok ? await res.text() : '';
    if (safeSvg(text)) return new Response(text, { headers: { ...SVG_HEADERS, 'cache-control': `public, max-age=${PH_TTL}` } });
  } catch {}
  const saved = env.ASSETS ? await env.ASSETS.fetch(new Request(`https://sigship.dev/media/product-hunt-${theme}.svg`)) : null;
  return new Response(saved && saved.ok ? await saved.text() : '', { status: saved && saved.ok ? 200 : 502, headers: { ...SVG_HEADERS, 'cache-control': 'public, max-age=60' } });
}

// ---------- PeerPush badge: fetched here for the same reason, so visitors never load anything from PeerPush ----------
// PeerPush redraws the picture as the launch goes on ("Coming soon", then live). The Worker fetches it at most every
// few minutes and serves it from sigship.dev. If PeerPush is down or sends anything but a small PNG, the saved copy is served.
const PP_BADGE = 'https://peerpush.com/p/sigship/badge.png';
const PP_TTL = 300;
const PP_MAX_BYTES = 200000;
const PNG_HEADERS = { 'content-type': 'image/png', 'x-content-type-options': 'nosniff' };
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const safePng = (buf) => {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength <= PNG_SIGNATURE.length || buf.byteLength > PP_MAX_BYTES) return false;
  const head = new Uint8Array(buf, 0, PNG_SIGNATURE.length);
  return PNG_SIGNATURE.every((b, i) => head[i] === b);
};
export async function peerPushBadge(env = {}, { fetch = globalThis.fetch } = {}) {
  try {
    const res = await fetch(PP_BADGE, { cf: { cacheTtl: PP_TTL, cacheEverything: true } });
    const tooBig = Number(res.headers.get('content-length') ?? 0) > PP_MAX_BYTES;
    const body = res.ok && !tooBig ? await res.arrayBuffer() : null;
    if (safePng(body)) return new Response(body, { headers: { ...PNG_HEADERS, 'cache-control': `public, max-age=${PP_TTL}` } });
  } catch {}
  const saved = env.ASSETS ? await env.ASSETS.fetch(new Request('https://sigship.dev/media/peerpush.png')) : null;
  return new Response(saved && saved.ok ? await saved.arrayBuffer() : null, { status: saved && saved.ok ? 200 : 502, headers: { ...PNG_HEADERS, 'cache-control': 'public, max-age=60' } });
}

// Buying a plan. /buy/pro and /buy/business send the visitor to the checkout page held in the Worker secrets
// CHECKOUT_PRO and CHECKOUT_BUSINESS, so the page itself names no payment provider. Until the end of launch week
// (Sunday 6 December 2026, Pacific), CHECKOUT_PRO_LAUNCH and CHECKOUT_BUSINESS_LAUNCH, the same pages with the launch
// discount already applied, are used when set. With no page set, the visitor goes to the waitlist for that plan.
// Each click is counted: one data point in Workers Analytics Engine (BUY_CLICKS) and one log line, holding the plan,
// which page was used, the visitor's country and the host of the page that sent them. Never the IP address.
const BUY_PLANS = new Set(['pro', 'business']);
export const LAUNCH_UNTIL = Date.parse('2026-12-07T08:00:00Z');
const refHost = (request) => {
  try { return new URL(request?.headers?.get('referer') || '').host.slice(0, 100); } catch { return ''; }
};
export function buy(pathname, env = {}, { now = Date.now, request } = {}) {
  const plan = pathname.slice('/buy/'.length).replace(/\/$/, '').toLowerCase();
  if (!BUY_PLANS.has(plan)) return new Response('No such plan.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const key = plan.toUpperCase();
  const launch = now() < LAUNCH_UNTIL ? env[`CHECKOUT_${key}_LAUNCH`] : '';
  const target = launch || env[`CHECKOUT_${key}`] || `/waitlist/?plan=${plan}`;
  const page = launch ? 'launch' : env[`CHECKOUT_${key}`] ? 'plain' : 'waitlist';
  const country = String(request?.cf?.country || '').slice(0, 2);
  const from = refHost(request);
  try { env.BUY_CLICKS?.writeDataPoint({ indexes: [plan], blobs: [plan, page, country, from], doubles: [1] }); } catch {}
  if (request) console.log(JSON.stringify({ event: 'buy_click', plan, page, country, from }));
  return new Response(null, { status: 302, headers: { location: target, 'cache-control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/buy/')) return buy(url.pathname, env, { request });
    if (url.pathname === '/api/waitlist') return waitlist(request, env);
    if (url.pathname === '/api/lookout') return lookout(request, env);
    if (url.pathname.startsWith('/b/')) return badge(url.pathname, env);
    const ph = url.pathname.match(/^\/ph\/featured-(light|dark)\.svg$/);
    if (ph) return productHuntBadge(ph[1], env);
    if (url.pathname === '/pp/badge.png') return peerPushBadge(env);
    return env.ASSETS.fetch(request);
  },
};
