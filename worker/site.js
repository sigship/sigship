// The sigship.dev Worker. It serves the static site, takes waitlist and Lookout sign-ups, and draws badge pictures at /b/<ID>.svg.
import { ID_RE, OWN_ID, OWN_SITE, badgeSvg } from '../scripts/badge-id.js';
import { SUPPORT, button, codeBox, details, esc, layout, mime, paragraphs } from './mail.js';
import { LAUNCH_UNTIL, PH_BADGES, SUPPORT_TOPICS } from './constants.js';
import { FOUNDER } from '../scripts/pricing.js';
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

// Help and problem reports from /support/, the CLI (npx sigship report) and the dashboard. Nothing is lost:
// 1. The report is emailed to the support inbox through Cloudflare Email Routing (binding SUPPORT_MAIL; the inbox
//    address is the secret SUPPORT_INBOX, a verified destination). Reply-To is the person, so a reply goes to them.
// 2. It is also kept as a row through WAITLIST_URL (plan "support"), when that is set.
// 3. The person gets a branded confirmation with their ticket number, through Resend when RESEND_KEY is set.
// The answer succeeds when 1 or 2 worked. Otherwise the person is told to email support@sigship.dev directly.
const SOURCES = new Set(['site', 'cli', 'ui', 'app', 'mcp', 'email']);
const TICKET_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ticketId = (random = (n) => crypto.getRandomValues(new Uint8Array(n))) => `SIG-${Array.from(random(6), (b) => TICKET_CHARS[b % TICKET_CHARS.length]).join('')}`;

export function supportMail({ ticket, topic, email, name, message, context }) {
  const label = SUPPORT_TOPICS[topic] || SUPPORT_TOPICS.other;
  const first = message.replace(/\s+/g, ' ').slice(0, 60);
  const rows = [['Ticket', ticket], ['Topic', label], ['From', name ? `${name} <${email}>` : email], ['Came from', context.source], ['Page', context.page], ['SIGSHIP version', context.version], ['System', context.os], ['Node.js', context.node], ['Country', context.country]];
  const inbox = {
    subject: `[${ticket}] ${label}: ${first}`,
    text: `${label}\nTicket ${ticket}\nFrom ${name ? `${name} <${email}>` : email}\n\n${message}\n\n--\n${rows.slice(3).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReply to this email to answer ${email} directly.`,
    html: layout({ title: `${ticket}: ${label}`, preheader: first, eyebrow: `New report · ${ticket}`, heading: label, body: `${paragraphs(message)}${details(rows)}${paragraphs(`Reply to this email to answer ${email} directly. Keep ${ticket} in the subject.`)}`, footerNote: 'Sent from the SIGSHIP support form.' }),
  };
  const security = topic === 'security';
  const ack = {
    subject: `We got your report · ${ticket}`,
    text: `Hi${name ? ` ${name}` : ''},\n\nThanks for telling us. Your ticket number is ${ticket}. A person reads every report, and we aim to reply within one working day${security ? '. Security reports go to the front of the queue' : ''}.\n\nTo add details or a screenshot, reply to this email and keep ${ticket} in the subject.\n\nWhat you sent (${label}):\n\n${message}\n\nSIGSHIP support\n${SUPPORT} · https://sigship.dev/support/`,
    html: layout({
      title: `We got your report · ${ticket}`,
      preheader: `Ticket ${ticket}. We aim to reply within one working day.`,
      eyebrow: 'Report received',
      heading: name ? `Thanks, ${name}. We are on it.` : 'Thanks. We are on it.',
      body: `${paragraphs(`A person reads every report, and we aim to reply within one working day${security ? '. Security reports go to the front of the queue' : ''}. To add details or a screenshot, just reply to this email.`)}${codeBox(ticket, 'Your ticket')}${details([['Topic', label], ['What you sent', message.length > 600 ? `${message.slice(0, 600)}…` : message]])}${button('Visit the help page', 'https://sigship.dev/support/')}`,
      footerNote: 'You are getting this because you sent a report on sigship.dev. We send nothing else from it.',
    }),
  };
  return { inbox, ack };
}

async function resend(env, fetch, msg) {
  const res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.SUPPORT_FROM || `SIGSHIP Support <${SUPPORT}>`, reply_to: SUPPORT, ...msg }) });
  return res.ok;
}

export async function support(request, env, { fetch = globalThis.fetch, now = Date.now, EmailMessage, random } = {}) {
  const in_ = await intake(request, { now, back: '/support/', key: 'report' });
  if (in_ instanceof Response) return in_;
  const { data, email, reply } = in_;
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (env.SUPPORT_LIMIT && ip) {
    try { if (!(await env.SUPPORT_LIMIT.limit({ key: ip })).success) return reply(429, false, 'That is a lot of reports at once. Wait a minute, or email support@sigship.dev.'); } catch {}
  }
  const topic = Object.hasOwn(SUPPORT_TOPICS, clean(data.topic, 20)) ? clean(data.topic, 20) : 'other';
  const message = typeof data.message === 'string' ? data.message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 5000) : '';
  if (message.length < 10) return reply(400, false, 'Tell us a little more: what happened, and what you expected.');
  const name = clean(data.name, 80);
  const source = SOURCES.has(clean(data.source, 10)) ? clean(data.source, 10) : 'site';
  const context = { source, page: clean(data.page, 200), version: clean(data.version, 20), os: clean(data.os, 40), node: clean(data.node, 20), country: clean(request.headers.get('cf-ipcountry') ?? '', 4) };
  const ticket = ticketId(random);
  const { inbox, ack } = supportMail({ ticket, topic, email, name, message, context });
  let delivered = false;
  if (env.SUPPORT_MAIL && env.SUPPORT_INBOX) {
    try {
      const Message = EmailMessage || (await import('cloudflare:email')).EmailMessage;
      const from = env.SUPPORT_SENDER || 'desk@sigship.dev';
      await env.SUPPORT_MAIL.send(new Message(from, env.SUPPORT_INBOX, mime({ from, fromName: `SIGSHIP support form`, to: env.SUPPORT_INBOX, replyTo: email, subject: inbox.subject, text: inbox.text, html: inbox.html, messageId: ticket })));
      delivered = true;
    } catch (e) {
      console.log(JSON.stringify({ event: 'support_mail_failed', ticket, error: String(e?.message || e).slice(0, 200) }));
    }
  }
  if (env.WAITLIST_URL) {
    const row = { email: cell(email), name: cell(name), plan: 'support', tool: '', building: cell(`${ticket} ${topic}: ${message}`.slice(0, 1000)), link: cell(context.page), country: context.country, at: new Date(now()).toISOString() };
    if (await store(row, env, fetch)) delivered = true;
  }
  console.log(JSON.stringify({ event: 'support_report', ticket, topic, source, delivered }));
  // A count per ticket for the team's own numbers: ticket number, topic, where it came from, country. Never the words.
  try { env.SUPPORT_EVENTS?.writeDataPoint({ indexes: [topic], blobs: [ticket, topic, source, context.country], doubles: [1] }); } catch {}
  if (!delivered) return reply(502, false, 'We could not send that just now. Please email support@sigship.dev, and nothing will be lost.');
  if (env.RESEND_KEY) { try { await resend(env, fetch, { to: [email], subject: ack.subject, text: ack.text, html: ack.html }); } catch {} }
  return wantsTicket(reply, ticket, request);
}
// JSON callers get the ticket number back; a plain form post goes back to the page with it in the address.
function wantsTicket(reply, ticket, request) {
  const res = reply(200, true);
  if ((res.headers.get('content-type') || '').includes('application/json')) return json({ ok: true, ticket });
  return Response.redirect(new URL(`/support/?report=ok&ticket=${ticket}#report`, request.url).toString(), 303);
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

// ---------- Product Hunt badges: fetched here so visitors never load anything from Product Hunt ----------
// Three badges, each at /ph/<kind>-<theme>.svg. Featured is the launch and carries a live upvote count; Follow and
// Review point at the product page, so they keep working after launch day. The Worker fetches each at most every few
// minutes and serves it from sigship.dev. If Product Hunt is down or sends anything but a plain SVG, the saved copy
// in /media/ is served instead (for Featured, one without a count), so the page never shows a wrong number.
const PH_TTL = 300;
const SVG_HEADERS = { 'content-type': 'image/svg+xml; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff' };
export const safeSvg = (text) => typeof text === 'string' && text.length < 20000 && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(text) && !/<script|<foreignObject|\son[a-z]+\s*=|(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|javascript:|data:)|url\(\s*["']?\s*(?:https?:|\/\/)/i.test(text);
export async function productHuntBadge(theme, env = {}, { fetch = globalThis.fetch, kind = 'featured' } = {}) {
  const badge = Object.hasOwn(PH_BADGES, kind) ? PH_BADGES[kind] : null;
  if (!badge || (theme !== 'light' && theme !== 'dark')) return new Response('Not found.', { status: 404 });
  try {
    const res = await fetch(badge.src(theme), { cf: { cacheTtl: PH_TTL, cacheEverything: true } });
    const text = res.ok ? await res.text() : '';
    if (safeSvg(text)) return new Response(text, { headers: { ...SVG_HEADERS, 'cache-control': `public, max-age=${PH_TTL}` } });
  } catch {}
  const saved = env.ASSETS ? await env.ASSETS.fetch(new Request(`https://sigship.dev${badge.saved(theme)}`)) : null;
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

// ---------- The Solo Founder welcome offer: the seats left, and the Founder Wall ----------
// Solo, monthly billing only, with a real cap on seats (scripts/pricing.js). The Cloud app keeps the count:
// FOUNDER_SEATS_URL answers {total, left}, where left is null when the app does not know. /api/founder-seats passes on
// a good answer and keeps it for 60 seconds. When the app cannot be reached or answers anything else, the last good answer stands; with none, left
// is null and the page shows no number. FOUNDERS_URL lists the apps whose owners chose to be on the Founder Wall
// (/founders/) as {founders: [{name, url, badge_id, streak}]}, kept for 5 minutes; with no good list the answer is an
// empty one. Answers are held in this Worker instance's memory, per address, and fetched through the edge cache.
const SEATS_TTL = 60;
const FOUNDERS_TTL = 300;
const UPSTREAM_MS = 3000;
const founderMemo = {};
const founderOn = (env) => env.FOUNDER_OFFER === '1' && Boolean(env.CHECKOUT_SOLO_MONTHLY_FOUNDER);
const upstream = async (url, ttl, fetch) => {
  const res = await fetch(url, { headers: { accept: 'application/json' }, cf: { cacheTtl: ttl, cacheEverything: true }, signal: AbortSignal.timeout(UPSTREAM_MS) });
  return res.ok ? res.json() : null;
};
// A good answer: a whole total, and left either null or a whole number from 0 to the total.
const seatAnswer = (body) => {
  const total = body?.total;
  const left = body?.left;
  if (!Number.isInteger(total) || total < 1 || total > 100000 || left === undefined) return null;
  if (left !== null && !(Number.isInteger(left) && left >= 0 && left <= total)) return null;
  return { total, left };
};
// The seats left as {total, left}. At most one call to the Cloud app per minute per instance. Never throws.
async function seatCount(env, { fetch = globalThis.fetch, now = Date.now, memo = founderMemo } = {}) {
  const url = env.FOUNDER_SEATS_URL || '';
  const unknown = { total: FOUNDER.seats, left: null };
  if (!url) return unknown;
  if (memo.seatsUrl !== url) Object.assign(memo, { seatsUrl: url, seats: null, seatsAt: 0 });
  if (now() - memo.seatsAt < SEATS_TTL * 1000) return memo.seats || unknown;
  memo.seatsAt = now();
  try {
    const fresh = seatAnswer(await upstream(url, SEATS_TTL, fetch));
    if (fresh) memo.seats = fresh;
  } catch { /* the last good answer stands */ }
  return memo.seats || unknown;
}
// What /buy/ knows without waiting: the last answer this instance holds for the configured address.
const cachedSeats = (env) => (env.FOUNDER_SEATS_URL && founderMemo.seatsUrl === env.FOUNDER_SEATS_URL ? founderMemo.seats : null);

export async function founderSeats(env = {}, opts = {}) {
  const { total, left } = await seatCount(env, opts);
  return new Response(JSON.stringify({ total, left }), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${SEATS_TTL}` } });
}

// One app on the wall, or null. Only an http(s) link, a name with no markup, a well-formed badge ID and a whole streak get through.
const WEB = /^https?:\/\/[\w.-]+\.[a-z]{2,}(?::\d{2,5})?(?:[/?#]\S*)?$/i;
const founderCard = (f) => {
  if (!f || typeof f !== 'object') return null;
  const name = clean(f.name ?? f.app_name, 80);
  const url = typeof f.url === 'string' ? f.url.trim() : '';
  if (!name || url.length > 300 || !WEB.test(url)) return null;
  const badge = String(f.badge_id ?? f.badge ?? '').toUpperCase();
  const streak = Number.isInteger(f.streak) && f.streak >= 0 ? Math.min(f.streak, 100000) : null;
  return { name, url, badge_id: ID_RE.test(badge) ? badge : '', streak };
};
export async function founders(env = {}, { fetch = globalThis.fetch, now = Date.now, memo = founderMemo } = {}) {
  const url = env.FOUNDERS_URL || '';
  const send = (list, cache) => new Response(JSON.stringify({ founders: list }), { headers: { 'content-type': 'application/json', 'cache-control': cache } });
  if (url && memo.foundersUrl === url && now() - memo.foundersAt < FOUNDERS_TTL * 1000) return send(memo.founders, `public, max-age=${FOUNDERS_TTL}`);
  if (url) {
    try {
      const body = await upstream(url, FOUNDERS_TTL, fetch);
      const list = Array.isArray(body) ? body : body?.founders;
      if (Array.isArray(list)) {
        const cards = list.slice(0, 1000).map(founderCard).filter(Boolean);
        Object.assign(memo, { foundersUrl: url, founders: cards, foundersAt: now() });
        return send(cards, `public, max-age=${FOUNDERS_TTL}`);
      }
    } catch { /* an empty wall below */ }
  }
  return send([], 'no-store');
}

// Buying a plan. /buy/pro and /buy/business send the visitor to the checkout page held in the Worker secrets
// CHECKOUT_PRO and CHECKOUT_BUSINESS, so the page itself names no payment provider. Until the end of launch week
// (Sunday 6 December 2026, Pacific), CHECKOUT_PRO_LAUNCH and CHECKOUT_BUSINESS_LAUNCH, the same pages with the launch
// discount already applied, are used when set. With no page set, the visitor goes to the waitlist for that plan.
// Each click is counted: one data point in Workers Analytics Engine (BUY_CLICKS) and one log line, holding the plan,
// which page was used, the visitor's country and the host of the page that sent them. Never the IP address.
// Cloud plans (Solo, Team, Agency) are bought the same way: /buy/solo is yearly billing, /buy/solo-monthly is monthly.
// Secrets: CHECKOUT_SOLO and CHECKOUT_SOLO_MONTHLY (plus _LAUNCH versions in launch week). When a Cloud plan has no
// checkout page, CLOUD_SIGNUP_URL (the Cloud app's sign-up, which starts the 14-day trial) is used, with ?plan= and
// ?billing= added. With neither, the visitor goes to the waitlist, so nothing breaks before the secrets are set.
// ?from=<place> on the link (check, cli, pricing, home, badge) says which button sold it. It is counted, never stored with a person.
// /buy/review is the automated deep review, a one-time purchase (CHECKOUT_REVIEW, and _LAUNCH in launch week) that the
// Cloud app's Deep review screen links to. With no checkout page set it goes to the pricing page, never the waitlist.
// The Solo Founder welcome offer: while FOUNDER_OFFER is "1" and seats are left, /buy/solo-monthly uses the secret
// CHECKOUT_SOLO_MONTHLY_FOUNDER, the checkout page with the founder price already applied, before the launch and plain pages.
// It replaces the launch discount there; the two never stack. Like every checkout page it is used only from the app
// (?from=app) or when there is no CLOUD_SIGNUP_URL; visitors from the site still start with the trial. Counted as page "founder".
const BUY_PLANS = new Set(['pro', 'business', 'review', 'solo', 'team', 'agency', 'solo-monthly', 'team-monthly', 'agency-monthly']);
const CLOUD_PLANS = new Set(['solo', 'team', 'agency']);
const FROM = /^[a-z0-9-]{1,20}$/;
const refHost = (request) => {
  try { return new URL(request?.headers?.get('referer') || '').host.slice(0, 100); } catch { return ''; }
};
const signup = (base, plan, billing) => {
  try { const u = new URL(base); u.searchParams.set('plan', plan); u.searchParams.set('billing', billing); return u.toString(); } catch { return ''; }
};
export function buy(pathname, env = {}, { now = Date.now, request, search = '', seats = cachedSeats(env) } = {}) {
  const slug = pathname.slice('/buy/'.length).replace(/\/$/, '').toLowerCase();
  if (!BUY_PLANS.has(slug)) return new Response('No such plan.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const [plan, monthly] = slug.split('-');
  const billing = monthly ? 'monthly' : 'yearly';
  const key = slug.toUpperCase().replace('-', '_');
  const place = new URLSearchParams(search).get('from') || '';
  const src = FROM.test(place) ? place : '';
  const launch = now() < LAUNCH_UNTIL ? env[`CHECKOUT_${key}_LAUNCH`] || '' : '';
  const plain = env[`CHECKOUT_${key}`] || '';
  // The founder page, while the offer is on and the last count known here is not 0. An unknown count does not stop it:
  // the founder discount itself ends at the last seat.
  const founder = slug === 'solo-monthly' && founderOn(env) && seats?.left !== 0 ? env.CHECKOUT_SOLO_MONTHLY_FOUNDER : '';
  const cloud = CLOUD_PLANS.has(plan) && env.CLOUD_SIGNUP_URL ? signup(env.CLOUD_SIGNUP_URL, plan, billing) : '';
  // A Cloud plan starts with the 14-day trial in the app (no card) whenever CLOUD_SIGNUP_URL is set. From inside the
  // app (?from=app, its "Choose a plan" link), the person already has an account, so it goes straight to checkout.
  const pay = founder || launch || plain;
  const target = (src === 'app' ? pay || cloud : cloud || pay) || (plan === 'review' ? '/pricing/' : `/waitlist/?plan=${plan}`);
  const page = target === cloud ? 'signup' : founder && target === founder ? 'founder' : target === launch ? 'launch' : target === plain ? 'plain' : 'waitlist';
  const country = String(request?.cf?.country || '').slice(0, 2);
  const from = refHost(request);
  try { env.BUY_CLICKS?.writeDataPoint({ indexes: [plan], blobs: [slug, page, country, from, src], doubles: [1] }); } catch {}
  if (request) console.log(JSON.stringify({ event: 'buy_click', plan: slug, page, country, from, src }));
  return new Response(null, { status: 302, headers: { location: target, 'cache-control': 'no-store' } });
}

// Feedback from the thumbs on /check/, the Feedback button on every page, the CLI and the dashboard.
// One tap is enough: a rating (up or down) with no words and no email is kept. Words and an email are optional.
// Kept as a row through WAITLIST_URL (plan "feedback") and counted in FEEDBACK (Workers Analytics Engine) when bound.
// A comment with an email also goes to the support inbox, so a person can answer it.
const RATINGS = new Set(['up', 'down', 'idea']);
export async function feedback(request, env, { fetch = globalThis.fetch, now = Date.now } = {}) {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  let data;
  try { ({ data } = await readForm(request)); } catch { return json({ error: 'Send it again.' }, 400); }
  if (clean(data.website, 200)) return json({ ok: true });
  const rating = clean(data.rating, 10).toLowerCase();
  if (!RATINGS.has(rating)) return json({ error: 'Pick a rating.' }, 400);
  const message = typeof data.message === 'string' ? data.message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 2000) : '';
  const raw = clean(data.email, 254).toLowerCase();
  const email = EMAIL.test(raw) ? raw : '';
  const source = SOURCES.has(clean(data.source, 10)) ? clean(data.source, 10) : 'site';
  const page = clean(data.page, 200);
  const verdictText = clean(data.verdict, 10);
  const country = clean(request.headers.get('cf-ipcountry') ?? '', 4);
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (env.SUPPORT_LIMIT && ip) {
    try { if (!(await env.SUPPORT_LIMIT.limit({ key: ip })).success) return json({ error: 'Thanks, we have it. Wait a minute before sending more.' }, 429); } catch {}
  }
  try { env.FEEDBACK?.writeDataPoint({ indexes: [rating], blobs: [rating, source, page.slice(0, 100), verdictText, country], doubles: [1] }); } catch {}
  console.log(JSON.stringify({ event: 'feedback', rating, source, page: page.slice(0, 100), verdict: verdictText, words: message.length > 0 }));
  let kept = Boolean(env.FEEDBACK);
  if (env.WAITLIST_URL) {
    const row = { email: cell(email), name: '', plan: 'feedback', tool: '', building: cell(`${rating}${verdictText ? ` (${verdictText})` : ''}: ${message}`.slice(0, 1000)), link: cell(page), country, at: new Date(now()).toISOString() };
    if (await store(row, env, fetch)) kept = true;
  }
  if (message && email && env.SUPPORT_MAIL && env.SUPPORT_INBOX) {
    try {
      const { EmailMessage } = await import('cloudflare:email');
      const from = env.SUPPORT_SENDER || 'desk@sigship.dev';
      const subject = `[feedback ${rating}] ${message.replace(/\s+/g, ' ').slice(0, 60)}`;
      const text = `Feedback: ${rating}\nFrom ${email}\nPage ${page}\nVerdict ${verdictText || '-'}\n\n${message}`;
      await env.SUPPORT_MAIL.send(new EmailMessage(from, env.SUPPORT_INBOX, mime({ from, fromName: 'SIGSHIP feedback', to: env.SUPPORT_INBOX, replyTo: email, subject, text, html: layout({ title: subject, preheader: message.slice(0, 80), eyebrow: 'Feedback', heading: rating === 'up' ? 'Someone liked it' : rating === 'down' ? 'Something to fix' : 'An idea', body: `${paragraphs(message)}${details([['From', email], ['Page', page], ['Verdict', verdictText], ['Country', country]])}`, footerNote: 'Sent from the SIGSHIP feedback button.' }), messageId: `fb-${now()}` })));
      kept = true;
    } catch {}
  }
  return kept ? json({ ok: true }) : json({ error: 'We could not save that just now. Email support@sigship.dev.' }, 502);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/buy/')) {
      // The founder page depends on the seats left, so the count is freshened first, where a checkout page is used.
      if (/^\/buy\/solo-monthly\/?$/i.test(url.pathname) && founderOn(env) && (url.searchParams.get('from') === 'app' || !env.CLOUD_SIGNUP_URL)) await seatCount(env);
      return buy(url.pathname, env, { request, search: url.search });
    }
    if (url.pathname === '/api/founder-seats' || url.pathname === '/api/founders') {
      if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Use GET.' }, 405);
      return url.pathname === '/api/founders' ? founders(env) : founderSeats(env);
    }
    if (url.pathname === '/api/feedback') return feedback(request, env);
    if (url.pathname === '/api/waitlist') return waitlist(request, env);
    if (url.pathname === '/api/support') return support(request, env);
    if (url.pathname === '/api/lookout') return lookout(request, env);
    if (url.pathname.startsWith('/b/')) return badge(url.pathname, env);
    const ph = url.pathname.match(/^\/ph\/(featured|follow|review)-(light|dark)\.svg$/);
    if (ph) return productHuntBadge(ph[2], env, { kind: ph[1] });
    if (url.pathname === '/pp/badge.png') return peerPushBadge(env);
    return env.ASSETS.fetch(request);
  },
};
