import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import site, { badge, buy, feedback, support, lookout, waitlist, productHuntBadge, safeSvg, peerPushBadge, safePng } from '../worker/site.js';
import { LAUNCH_UNTIL, PH_BADGES } from '../worker/constants.js';
import { OWN_ID, badgeId } from '../scripts/badge-id.js';

const ENV = { WAITLIST_URL: 'https://script.example/exec', WAITLIST_SECRET: 'test-shared-secret' };
const NOW = () => 1_800_000_000_000;
const started = String(NOW() - 10_000);

function store(reply = { status: 200, body: { ok: true } }) {
  const rows = [];
  const fetch = async (url, init) => {
    if (reply === 'down') throw new Error('network');
    rows.push({ url, row: JSON.parse(init.body) });
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { fetch, rows };
}

const post = (body, json = true, path = '/api/waitlist') =>
  new Request(`https://sigship.dev${path}`, {
    method: 'POST',
    headers: json ? { 'content-type': 'application/json', 'cf-ipcountry': 'IN' } : {},
    body: json ? JSON.stringify(body) : new URLSearchParams(body),
  });

const good = { email: 'Maker@Example.com', name: 'Asha', plan: 'team', tool: 'lovable', started, building: 'A booking app for yoga studios', link: 'yogabook.app' };

describe('waitlist', () => {
  it('refuses a link that is not a web address, and keeps an empty one empty', async () => {
    const s = store();
    const res = await waitlist(post({ ...good, link: 'not a link' }), ENV, { fetch: s.fetch, now: NOW });
    assert.equal(res.status, 400);
    assert.equal(s.rows.length, 0);
    const res2 = await waitlist(post({ ...good, link: '' }), ENV, { fetch: s.fetch, now: NOW });
    assert.equal(res2.status, 200);
    assert.equal(s.rows[0].row.link, '');
  });

  it('adds a sign-up to the store with the shared secret', async () => {
    const s = store();
    const res = await waitlist(post(good), ENV, { fetch: s.fetch, now: NOW });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(s.rows.length, 1);
    const { url, row } = s.rows[0];
    assert.equal(url, ENV.WAITLIST_URL);
    assert.equal(row.secret, ENV.WAITLIST_SECRET);
    assert.equal(row.email, 'maker@example.com');
    assert.equal(row.plan, 'team');
    assert.equal(row.tool, 'lovable');
    assert.equal(row.country, 'IN');
    assert.equal(row.building, 'A booking app for yoga studios');
    assert.equal(row.link, 'https://yogabook.app', 'a bare domain gets https://');
  });

  it('never sends the secret or store address back to the visitor', async () => {
    for (const reply of [{ status: 200, body: { ok: true } }, { status: 500, body: {} }, 'down']) {
      const text = await (await waitlist(post(good), ENV, { fetch: store(reply).fetch, now: NOW })).text();
      assert.ok(!text.includes(ENV.WAITLIST_SECRET) && !text.includes(ENV.WAITLIST_URL));
    }
  });

  it('rejects a bad email or plan without calling the store', async () => {
    const s = store();
    assert.equal((await waitlist(post({ ...good, email: 'nope' }), ENV, { fetch: s.fetch, now: NOW })).status, 400);
    assert.equal((await waitlist(post({ ...good, plan: 'free' }), ENV, { fetch: s.fetch, now: NOW })).status, 400);
    assert.equal((await waitlist(post({ ...good, plan: 'business' }), ENV, { fetch: store().fetch, now: NOW })).status, 200);
    assert.equal(s.rows.length, 0);
  });

  it('quietly drops bots that fill the hidden field or post too fast', async () => {
    const s = store();
    const honeypot = await waitlist(post({ ...good, website: 'spam.example' }), ENV, { fetch: s.fetch, now: NOW });
    const fast = await waitlist(post({ ...good, started: String(NOW() - 500) }), ENV, { fetch: s.fetch, now: NOW });
    assert.equal(honeypot.status, 200);
    assert.equal(fast.status, 200);
    assert.equal(s.rows.length, 0);
  });

  it('strips markup and drops unknown tools', async () => {
    const s = store();
    await waitlist(post({ ...good, name: '<script>x</script>Asha', tool: 'evil' }), ENV, { fetch: s.fetch, now: NOW });
    assert.equal(s.rows[0].row.name, 'scriptx/scriptAsha');
    assert.equal(s.rows[0].row.tool, '');
  });

  it('keeps names from running as formulas in the store', async () => {
    const s = store();
    await waitlist(post({ ...good, name: '=HYPERLINK("x")' }), ENV, { fetch: s.fetch, now: NOW });
    assert.equal(s.rows[0].row.name, `'=HYPERLINK("x")`);
  });

  it('works with only the store address, sending no secret', async () => {
    const s = store();
    const res = await waitlist(post(good), { WAITLIST_URL: ENV.WAITLIST_URL }, { fetch: s.fetch, now: NOW });
    assert.equal(res.status, 200);
    assert.equal('secret' in s.rows[0].row, false);
  });

  it('says the waitlist is not open when the secrets are missing', async () => {
    const res = await waitlist(post(good), {}, { fetch: store().fetch, now: NOW });
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /support@sigship.dev/);
  });

  it('reports a store problem without losing the visitor', async () => {
    assert.equal((await waitlist(post(good), ENV, { fetch: store('down').fetch, now: NOW })).status, 502);
    assert.equal((await waitlist(post(good), ENV, { fetch: store({ status: 200, body: { ok: false } }).fetch, now: NOW })).status, 502);
  });

  it('works for a plain form post with no JavaScript', async () => {
    const res = await waitlist(post(good, false), ENV, { fetch: store().fetch, now: NOW });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), 'https://sigship.dev/?waitlist=ok#waitlist');
  });

  it('only accepts POST', async () => {
    const res = await waitlist(new Request('https://sigship.dev/api/waitlist'), ENV);
    assert.equal(res.status, 405);
  });

  it('serves every other path from the static site', async () => {
    const env = { ASSETS: { fetch: async (req) => new Response(`asset ${new URL(req.url).pathname}`) } };
    const res = await site.fetch(new Request('https://sigship.dev/brand/'), env);
    assert.equal(await res.text(), 'asset /brand/');
  });
});

describe('lookout sign-up', () => {
  const LOOKOUT_API = 'https://app.sigship.dev/api/v1/lookout/subscribe';
  const entry = { email: 'reader@example.com', started };
  const lp = (body, json = true) => post(body, json, '/api/lookout');

  it('forwards to LOOKOUT_API when it is set, and never to the waitlist store', async () => {
    const calls = [];
    const fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('{"ok":true}', { status: 200 }); };
    const res = await lookout(lp(entry), { ...ENV, LOOKOUT_API }, { fetch, now: NOW });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, LOOKOUT_API);
    assert.deepEqual(calls[0].body, { email: 'reader@example.com', source: 'sigship.dev', country: 'IN' });
  });

  it('falls back to the store as plan "lookout" when LOOKOUT_API is not set', async () => {
    const s = store();
    const res = await lookout(lp(entry), ENV, { fetch: s.fetch, now: NOW });
    assert.equal(res.status, 200);
    assert.equal(s.rows.length, 1);
    assert.equal(s.rows[0].url, ENV.WAITLIST_URL);
    assert.equal(s.rows[0].row.plan, 'lookout');
    assert.equal(s.rows[0].row.email, 'reader@example.com');
    assert.equal(s.rows[0].row.secret, ENV.WAITLIST_SECRET);
  });

  it('rejects a bad email, drops bots, and reports an API problem', async () => {
    const calls = [];
    const fetch = async () => { calls.push(1); return new Response('', { status: 500 }); };
    assert.equal((await lookout(lp({ ...entry, email: 'nope' }), { LOOKOUT_API }, { fetch, now: NOW })).status, 400);
    assert.equal((await lookout(lp({ ...entry, website: 'spam' }), { LOOKOUT_API }, { fetch, now: NOW })).status, 200);
    assert.equal(calls.length, 0);
    assert.equal((await lookout(lp(entry), { LOOKOUT_API }, { fetch, now: NOW })).status, 502);
    assert.equal((await lookout(lp(entry), { LOOKOUT_API }, { fetch: async () => { throw new Error('down'); }, now: NOW })).status, 502);
    assert.equal((await lookout(lp(entry), {}, { fetch, now: NOW })).status, 503);
  });

  it('sends a plain form post back to the Lookout page', async () => {
    const res = await lookout(lp(entry, false), ENV, { fetch: store().fetch, now: NOW });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), 'https://sigship.dev/lookout/?lookout=ok#lookout');
  });

  it('is routed at /api/lookout', async () => {
    // No list configured, so the Worker answers 503 before touching the network.
    const env = { ASSETS: { fetch: async () => new Response('asset') } };
    const res = await site.fetch(lp({ email: entry.email }), env);
    assert.equal(res.status, 503);
    assert.match((await res.json()).error, /support@sigship.dev/);
  });
});

describe('badge pictures', () => {
  const RECORDS = {};
  const api = (opts = {}) => {
    const calls = [];
    const fetch = async (url) => {
      calls.push(url);
      if (opts.down) throw new Error('network');
      const id = url.split('/').pop();
      const rec = RECORDS[`${url.includes('api.sigship.dev') ? 'licence:' : ''}${id}`];
      return rec ? new Response(JSON.stringify(rec), { status: 200, headers: { 'content-type': 'application/json' } }) : new Response('{"error":"not found"}', { status: 404 });
    };
    return { fetch, calls };
  };
  const NOW_DATE = Date.UTC(2026, 10, 10); // 10 Nov 2026

  it('draws a self-checked badge from the formula, without any lookup', async () => {
    const id = badgeId('S', 'myapp.com');
    const a = api();
    const res = await badge(`/b/${id}.svg`, {}, { fetch: a.fetch, now: () => NOW_DATE });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /svg/);
    const svg = await res.text();
    assert.match(svg, new RegExp(id));
    assert.match(svg, /Self-checked/);
    assert.equal(a.calls.length, 0);
  });

  it('draws issued levels from the badge record, cached for five minutes', async () => {
    const id = badgeId('L', 'plantpal.app');
    RECORDS[id] = { id, level: 'live', state: 'live', site: 'plantpal.app', lastPass: '2026-11-10T02:00:00Z', streakSince: '2026-09-29T00:00:00Z' };
    const a = api();
    const res = await badge(`/b/${id}.svg`, {}, { fetch: a.fetch, now: () => NOW_DATE });
    const svg = await res.text();
    assert.deepEqual(a.calls, [`https://app.sigship.dev/api/v1/badges/${id}`]);
    assert.match(svg, /42 days clean/);
    assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
    const daily = badgeId('C', 'invoicely.io');
    RECORDS[daily] = { id: daily, level: 'daily', state: 'live', site: 'invoicely.io', lastPass: '2026-11-09T02:00:00Z' };
    assert.match(await (await badge(`/b/${daily}.svg`, {}, { fetch: api().fetch, now: () => NOW_DATE })).text(), /Checked daily · 9 Nov/);
  });

  it('draws a grey badge when the record is missing, paused or revoked', async () => {
    const missing = badgeId('C', 'nobody.example');
    assert.match(await (await badge(`/b/${missing}.svg`, {}, { fetch: api().fetch })).text(), /Not issued/);
    assert.match(await (await badge(`/b/${missing}.svg`, {}, { fetch: api({ down: true }).fetch })).text(), /Not issued/);
    const paused = badgeId('L', 'paused.example');
    RECORDS[paused] = { id: paused, level: 'live', state: 'paused', site: 'paused.example' };
    assert.match(await (await badge(`/b/${paused}.svg`, {}, { fetch: api().fetch })).text(), /paused/);
    const revoked = badgeId('X', 'revoked.example');
    RECORDS[revoked] = { id: revoked, level: 'expert', state: 'revoked', site: 'revoked.example' };
    assert.match(await (await badge(`/b/${revoked}.svg`, {}, { fetch: api().fetch })).text(), /Revoked/);
    // A record whose level disagrees with the ID's letter is not trusted.
    const wrong = badgeId('T', 'wrong.example');
    RECORDS[wrong] = { id: wrong, level: 'self', state: 'live', site: 'wrong.example' };
    assert.match(await (await badge(`/b/${wrong}.svg`, {}, { fetch: api().fetch })).text(), /Not issued/);
  });

  it('asks the second record source for a Deep self-check record when the first has none', async () => {
    const id = badgeId('D', 'studio.example');
    RECORDS[`licence:${id}`] = { id, level: 'deep', state: 'live', site: 'studio.example' };
    const a = api();
    const svg = await (await badge(`/b/${id}.svg`, {}, { fetch: a.fetch })).text();
    assert.deepEqual(a.calls, [`https://app.sigship.dev/api/v1/badges/${id}`, `https://api.sigship.dev/v1/badge/${id}`]);
    assert.match(svg, /Deep self-check/);
    // Anyone cannot get a Deep self-check badge just by asking.
    assert.match(await (await badge(`/b/${badgeId('D', 'anyone.example')}.svg`, {}, { fetch: api().fetch })).text(), /Not issued/);
  });

  it('draws sigship.dev’s own Live-checked badge even before the record store exists', async () => {
    assert.equal(OWN_ID[3], 'L');
    const svg = await (await badge(`/b/${OWN_ID}.svg`, {}, { fetch: api().fetch })).text();
    assert.match(svg, /Live-checked/);
    assert.doesNotMatch(svg, /Not issued/);
    assert.match(await (await badge(`/b/${badgeId('T', 'other.com')}.svg`, {}, { fetch: api().fetch })).text(), /Not issued/);
  });

  it('refuses anything that is not an ID', async () => {
    assert.equal((await badge('/b/<script>.svg', {}, { fetch: api().fetch })).status, 404);
    assert.equal((await badge('/b/SG-S-AAAAAA.png', {}, { fetch: api().fetch })).status, 404);
  });
});

describe('Product Hunt badge', () => {
  const live = '<?xml version="1.0" encoding="UTF-8"?>\n<svg width="250" height="54" xmlns="http://www.w3.org/2000/svg"><text>142</text></svg>';
  const saved = '<svg width="250" height="54" xmlns="http://www.w3.org/2000/svg"><text>Product Hunt</text></svg>';
  const ASSETS = { fetch: async (req) => (new URL(req.url).pathname === '/media/product-hunt-dark.svg' ? new Response(saved) : new Response('', { status: 404 })) };

  it('serves Product Hunt\'s live badge from our own address, with a short cache', async () => {
    let asked = '';
    const res = await productHuntBadge('dark', { ASSETS }, { fetch: async (url) => { asked = url; return new Response(live); } });
    assert.equal(res.status, 200);
    assert.match(asked, /featured\.svg\?post_id=1308610&theme=dark$/);
    assert.equal(await res.text(), live);
    assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
    assert.match(res.headers.get('cache-control'), /max-age=300/);
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  });

  it('falls back to the saved badge without a count when Product Hunt fails or sends something unsafe', async () => {
    for (const reply of [async () => { throw new Error('down'); }, async () => new Response('', { status: 503 }), async () => new Response('<svg><script>alert(1)</script></svg>')]) {
      const res = await productHuntBadge('dark', { ASSETS }, { fetch: reply });
      assert.equal(res.status, 200);
      assert.equal(await res.text(), saved);
    }
  });

  it('accepts only plain SVG and only the two themes', async () => {
    assert.ok(safeSvg(live));
    for (const bad of ['<html></html>', '<svg onload="x()"></svg>', '<svg><image href="https://evil.example/a.png"/></svg>', '<svg><foreignObject/></svg>', '<svg style="background:url(https://x.example/a)"></svg>']) assert.ok(!safeSvg(bad), bad);
    assert.equal((await productHuntBadge('pink', { ASSETS }, { fetch: async () => new Response(live) })).status, 404);
  });

  it('is routed at /ph/featured-<theme>.svg', async () => {
    const res = await site.fetch(new Request('https://sigship.dev/ph/featured-blue.svg'), { ASSETS });
    assert.equal(res.status, 404);
  });

  it('serves the Follow and Review badges from the product page, each with its own saved copy', async () => {
    const files = { '/media/product-hunt-follow-light.svg': '<svg><text>FOLLOW US ON</text></svg>', '/media/product-hunt-review-dark.svg': '<svg><text>LEAVE A REVIEW ON</text></svg>' };
    const assets = { fetch: async (req) => { const body = files[new URL(req.url).pathname]; return body ? new Response(body) : new Response('', { status: 404 }); } };
    let asked = '';
    const follow = await productHuntBadge('light', { ASSETS: assets }, { kind: 'follow', fetch: async (url) => { asked = url; return new Response(live); } });
    assert.equal(follow.status, 200);
    assert.equal(asked, 'https://api.producthunt.com/widgets/embed-image/v1/follow.svg?product_id=1370783&theme=light');
    assert.equal(await follow.text(), live);
    await productHuntBadge('dark', { ASSETS: assets }, { kind: 'review', fetch: async (url) => { asked = url; return new Response(live); } });
    assert.equal(asked, 'https://api.producthunt.com/widgets/embed-image/v1/product_review.svg?product_id=1370783&theme=dark');
    // Product Hunt down: each badge falls back to its own saved copy, never to another badge's.
    const down = async () => { throw new Error('down'); };
    assert.equal(await (await productHuntBadge('light', { ASSETS: assets }, { kind: 'follow', fetch: down })).text(), files['/media/product-hunt-follow-light.svg']);
    assert.equal(await (await productHuntBadge('dark', { ASSETS: assets }, { kind: 'review', fetch: down })).text(), files['/media/product-hunt-review-dark.svg']);
    assert.equal((await productHuntBadge('light', { ASSETS: assets }, { kind: 'nope', fetch: async () => new Response(live) })).status, 404);
  });

  it('routes /ph/follow-<theme>.svg and /ph/review-<theme>.svg, and nothing else under /ph/', async () => {
    const original = globalThis.fetch;
    const asked = [];
    globalThis.fetch = async (url) => { asked.push(String(url)); return new Response(live); };
    try {
      for (const [path, want] of [['/ph/follow-dark.svg', 'follow.svg?product_id=1370783&theme=dark'], ['/ph/review-light.svg', 'product_review.svg?product_id=1370783&theme=light'], ['/ph/featured-light.svg', 'featured.svg?post_id=1308610&theme=light']]) {
        const res = await site.fetch(new Request(`https://sigship.dev${path}`), { ASSETS });
        assert.equal(res.status, 200, path);
        assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
        assert.ok(asked.at(-1).endsWith(want), `${path} asked ${asked.at(-1)}`);
      }
      const before = asked.length;
      assert.equal((await site.fetch(new Request('https://sigship.dev/ph/upvote-dark.svg'), { ASSETS })).status, 404);
      assert.equal(asked.length, before, 'an unknown badge never reaches Product Hunt');
    } finally { globalThis.fetch = original; }
  });

  it('has a safe saved copy in site/media for every badge and theme', () => {
    for (const kind of Object.keys(PH_BADGES)) {
      for (const theme of ['light', 'dark']) {
        const file = PH_BADGES[kind].saved(theme);
        const text = readFileSync(new URL(`../site${file}`, import.meta.url), 'utf8');
        assert.ok(safeSvg(text), `${file} is a plain SVG`);
        assert.match(text, /width="250" height="54"/, `${file} keeps the badge size`);
      }
    }
  });

  it('puts Follow and Review next to Featured in the hero and the footer, linked to the product page', () => {
    const home = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    const hero = home.match(/<div class="hero-ph">([\s\S]*?)<\/div>/)[1];
    const foot = home.match(/<div class="foot-launch">([\s\S]*?)<\/div>/)[1];
    for (const block of [hero, foot]) {
      const order = ['/ph/featured-dark.svg', '/ph/follow-dark.svg', '/ph/review-dark.svg'].map((src) => block.indexOf(src));
      assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], 'Featured, then Follow, then Review');
      assert.ok(block.includes('href="https://www.producthunt.com/products/sigship?embed=true&amp;utm_source=badge-follow&amp;utm_medium=badge&amp;utm_campaign=badge-sigship"'));
      assert.ok(block.includes('href="https://www.producthunt.com/products/sigship/reviews/new?utm_source=badge-product_review&amp;utm_medium=badge&amp;utm_campaign=badge-sigship"'));
      for (const theme of ['light', 'dark']) assert.ok(block.includes(`/ph/review-${theme}.svg`) && block.includes(`/ph/follow-${theme}.svg`));
    }
    // Every page has the footer row.
    assert.ok(readFileSync(new URL('../site/pricing/index.html', import.meta.url), 'utf8').includes('/ph/follow-light.svg'));
  });
});

describe('Launch-week offer on the pages', () => {
  const page = (path) => readFileSync(new URL(`../site${path}`, import.meta.url), 'utf8');
  const until = new Date(LAUNCH_UNTIL).toISOString().replace('.000Z', 'Z');

  it('names the LAUNCH50 code and the half prices, the same as the launch posts', () => {
    for (const path of ['/pricing/index.html', '/index.html']) {
      const html = page(path);
      assert.match(html, /every plan with code <b>LAUNCH50<\/b> until Sunday 6 December/, `${path} names the code`);
      assert.match(html, /Pro is \$74\.50 and Business \$249\.50, paid once/, `${path} gives the half prices`);
    }
  });

  it('shows the half price on the Pro and Business cards, with the regular price ready for when the offer ends', () => {
    const html = page('/pricing/index.html');
    for (const [sale, price] of [['$74.50', '$149'], ['$249.50', '$499']]) {
      assert.ok(html.includes(`<span class="y" data-until="${until}"><b>${sale}</b><span><s>${price}</s> one-time</span></span><span class="y" data-after="${until}" hidden><b>${price}</b><span>one-time</span></span>`), `${sale} now, ${price} after`);
    }
    assert.equal(html.match(/data-until="[^"]+">50% off<\/span>/g).length, 2, 'a 50% off tag on Pro and Business only');
  });

  it('no longer tells people or AI tools that Pro and Business are on a waitlist', () => {
    assert.doesNotMatch(page('/llms.txt'), /paid plans on the waitlist/);
    assert.match(page('/llms.txt'), /Pro \(\$149\) and Business \(\$499\) on sale now, paid once/);
    assert.doesNotMatch(page('/llms-full.txt'), /Paid plans with extra checks are on the waitlist/);
    for (const path of ['/pricing/index.html', '/index.html']) assert.doesNotMatch(page(path), /when Pro and Cloud open|Join the waitlist by 30 November/);
  });
});

describe('PeerPush badge', () => {
  const png = (...rest) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...rest]).buffer;
  const live = png(1, 2, 3);
  const saved = png(9, 9, 9);
  const bytes = async (res) => [...new Uint8Array(await res.arrayBuffer())];
  const ASSETS = { fetch: async (req) => (new URL(req.url).pathname === '/media/peerpush.png' ? new Response(saved) : new Response('', { status: 404 })) };

  it('serves PeerPush\'s live badge from our own address, with a short cache', async () => {
    let asked = '';
    const res = await peerPushBadge({ ASSETS }, { fetch: async (url) => { asked = url; return new Response(live); } });
    assert.equal(res.status, 200);
    assert.equal(asked, 'https://peerpush.com/p/sigship/badge.png');
    assert.deepEqual(await bytes(res), [...new Uint8Array(live)]);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.match(res.headers.get('cache-control'), /max-age=300/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('falls back to the saved badge when PeerPush fails or sends something that is not a small PNG', async () => {
    const huge = new Uint8Array(200001); huge.set(new Uint8Array(png()));
    for (const reply of [
      async () => { throw new Error('down'); },
      async () => new Response('', { status: 503 }),
      async () => new Response('<html>not a picture</html>'),
      async () => new Response(huge.buffer),
      async () => new Response(live, { headers: { 'content-length': '999999' } }),
    ]) {
      const res = await peerPushBadge({ ASSETS }, { fetch: reply });
      assert.equal(res.status, 200);
      assert.deepEqual(await bytes(res), [...new Uint8Array(saved)]);
      assert.match(res.headers.get('cache-control'), /max-age=60/);
    }
  });

  it('accepts only PNG bytes', () => {
    assert.ok(safePng(live));
    for (const bad of [null, '', new TextEncoder().encode('<svg></svg>').buffer, png()]) assert.ok(!safePng(bad));
  });

  it('is routed at /pp/badge.png', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => new Response(live);
    try {
      const res = await site.fetch(new Request('https://sigship.dev/pp/badge.png'), { ASSETS });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/png');
    } finally { globalThis.fetch = original; }
  });
});

describe('buy buttons', () => {
  const env = { CHECKOUT_PRO: 'https://pay.example/pro', CHECKOUT_PRO_LAUNCH: 'https://pay.example/pro-launch', CHECKOUT_BUSINESS: 'https://pay.example/business' };
  const onLaunchDay = () => LAUNCH_UNTIL - 60_000;
  const afterLaunch = () => LAUNCH_UNTIL + 60_000;

  it('sends the visitor to the launch page on launch day, and to the plain page after it', () => {
    const during = buy('/buy/pro', env, { now: onLaunchDay });
    assert.equal(during.status, 302);
    assert.equal(during.headers.get('location'), 'https://pay.example/pro-launch');
    assert.equal(during.headers.get('cache-control'), 'no-store');
    assert.equal(buy('/buy/pro', env, { now: afterLaunch }).headers.get('location'), 'https://pay.example/pro');
    // No launch page for Business: the plain page, on launch day too.
    assert.equal(buy('/buy/business/', env, { now: onLaunchDay }).headers.get('location'), 'https://pay.example/business');
  });

  it('falls back to the waitlist when no checkout page is set, and refuses unknown plans', () => {
    assert.equal(buy('/buy/pro', {}, { now: onLaunchDay }).headers.get('location'), '/waitlist/?plan=pro');
    assert.equal(buy('/buy/enterprise', env).status, 404);
    assert.equal(buy('/buy/', env).status, 404);
  });

  it('never puts the checkout address in the page: only the Worker knows it', async () => {
    const res = await site.fetch(new Request('https://sigship.dev/buy/business'), env);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), 'https://pay.example/business');
    assert.equal(await res.text(), '');
  });

  it('counts each click with the plan, page, country and referring host, never the IP address', () => {
    const points = [];
    const counted = { ...env, BUY_CLICKS: { writeDataPoint: (p) => points.push(p) } };
    const request = new Request('https://sigship.dev/buy/pro', { headers: { referer: 'https://www.producthunt.com/posts/sigship', 'cf-connecting-ip': '203.0.113.9' } });
    request.cf = { country: 'IN' };
    const log = console.log; const lines = [];
    console.log = (l) => lines.push(l);
    try { buy('/buy/pro', counted, { now: onLaunchDay, request }); } finally { console.log = log; }
    assert.deepEqual(points, [{ indexes: ['pro'], blobs: ['pro', 'launch', 'IN', 'www.producthunt.com', ''], doubles: [1] }]);
    assert.deepEqual(JSON.parse(lines[0]), { event: 'buy_click', plan: 'pro', page: 'launch', country: 'IN', from: 'www.producthunt.com', src: '' });
    assert.ok(!JSON.stringify(points).includes('203.0.113.9') && !lines[0].includes('203.0.113.9'));
    // A broken counter never stops the sale.
    const broken = { ...env, BUY_CLICKS: { writeDataPoint: () => { throw new Error('down'); } } };
    assert.equal(buy('/buy/pro', broken, { now: afterLaunch }).headers.get('location'), 'https://pay.example/pro');
  });
});

describe('Cloud checkout', () => {
  const onLaunchDay = () => LAUNCH_UNTIL - 60_000;
  const afterLaunch = () => LAUNCH_UNTIL + 60_000;
  const quiet = (fn) => { const log = console.log; console.log = () => {}; try { return fn(); } finally { console.log = log; } };

  it('sends Solo, Team and Agency to their yearly and monthly checkout pages, with the launch page in launch week', () => {
    const env = { CHECKOUT_SOLO: 'https://pay.example/solo', CHECKOUT_SOLO_LAUNCH: 'https://pay.example/solo-launch', CHECKOUT_SOLO_MONTHLY: 'https://pay.example/solo-m', CHECKOUT_AGENCY_MONTHLY: 'https://pay.example/agency-m' };
    assert.equal(buy('/buy/solo', env, { now: onLaunchDay }).headers.get('location'), 'https://pay.example/solo-launch');
    assert.equal(buy('/buy/solo', env, { now: afterLaunch }).headers.get('location'), 'https://pay.example/solo');
    assert.equal(buy('/buy/solo-monthly', env, { now: onLaunchDay }).headers.get('location'), 'https://pay.example/solo-m');
    assert.equal(buy('/buy/agency-monthly/', env, { now: afterLaunch }).headers.get('location'), 'https://pay.example/agency-m');
  });

  it('uses the Cloud sign-up (the free trial) when a Cloud plan has no checkout page, then the waitlist', () => {
    const env = { CLOUD_SIGNUP_URL: 'https://app.sigship.dev/signup' };
    assert.equal(buy('/buy/team', env, { now: afterLaunch }).headers.get('location'), 'https://app.sigship.dev/signup?plan=team&billing=yearly');
    assert.equal(buy('/buy/team-monthly', env, { now: afterLaunch }).headers.get('location'), 'https://app.sigship.dev/signup?plan=team&billing=monthly');
    // The sign-up never stands in for a self-hosted plan.
    assert.equal(buy('/buy/pro', env, { now: afterLaunch }).headers.get('location'), '/waitlist/?plan=pro');
    assert.equal(buy('/buy/solo', {}, { now: afterLaunch }).headers.get('location'), '/waitlist/?plan=solo');
    assert.equal(buy('/buy/pro-monthly', env).status, 404);
  });

  it('counts which button sold it from ?from=, and drops anything that is not a short name', () => {
    const points = [];
    const env = { CLOUD_SIGNUP_URL: 'https://app.sigship.dev/signup', BUY_CLICKS: { writeDataPoint: (p) => points.push(p) } };
    quiet(() => buy('/buy/solo', env, { now: afterLaunch, request: new Request('https://sigship.dev/buy/solo?from=check'), search: '?from=check' }));
    quiet(() => buy('/buy/solo', env, { now: afterLaunch, request: new Request('https://sigship.dev/buy/solo'), search: '?from=<script>' }));
    assert.deepEqual(points.map((p) => p.blobs[4]), ['check', '']);
    assert.equal(points[0].blobs[1], 'signup');
  });

  it('starts the free trial from the website, and goes straight to checkout from inside the app', () => {
    const env = { CLOUD_SIGNUP_URL: 'https://app.sigship.dev/signin', CHECKOUT_TEAM: 'https://pay.example/team', CHECKOUT_TEAM_LAUNCH: 'https://pay.example/team-launch', CHECKOUT_TEAM_MONTHLY: 'https://pay.example/team-m' };
    const go = (path, search, now) => quiet(() => buy(path, env, { now, search }).headers.get('location'));
    assert.equal(go('/buy/team', '?from=pricing', onLaunchDay), 'https://app.sigship.dev/signin?plan=team&billing=yearly');
    assert.equal(go('/buy/team', '?from=app', onLaunchDay), 'https://pay.example/team-launch');
    assert.equal(go('/buy/team', '?from=app', afterLaunch), 'https://pay.example/team');
    assert.equal(go('/buy/team-monthly', '?from=app', afterLaunch), 'https://pay.example/team-m');
    // No checkout page yet: the app's link falls back to the sign-up rather than the waitlist.
    assert.equal(go('/buy/solo', '?from=app', afterLaunch), 'https://app.sigship.dev/signin?plan=solo&billing=yearly');
    // Self-hosted plans never go to the Cloud sign-up.
    assert.equal(quiet(() => buy('/buy/pro', { ...env, CHECKOUT_PRO: 'https://pay.example/pro' }, { now: afterLaunch, search: '?from=pricing' }).headers.get('location')), 'https://pay.example/pro');
  });

  it('sells the automated deep review at /buy/review, the launch page in launch week, and never sends it to the waitlist', () => {
    const env = { CLOUD_SIGNUP_URL: 'https://app.sigship.dev/signin', CHECKOUT_REVIEW: 'https://pay.example/review', CHECKOUT_REVIEW_LAUNCH: 'https://pay.example/review-launch' };
    const go = (e, now) => quiet(() => buy('/buy/review', e, { now, search: '?from=app' }).headers.get('location'));
    assert.equal(go(env, onLaunchDay), 'https://pay.example/review-launch');
    assert.equal(go(env, afterLaunch), 'https://pay.example/review');
    // Not a Cloud plan: never the Cloud sign-up. No checkout page yet: the pricing page.
    assert.equal(go({ CLOUD_SIGNUP_URL: 'https://app.sigship.dev/signin' }, afterLaunch), '/pricing/');
    assert.equal(buy('/buy/review-monthly', env).status, 404);
  });

  it('passes ?from= through the Worker route', async () => {
    const res = await site.fetch(new Request('https://sigship.dev/buy/solo?from=cli'), { CHECKOUT_SOLO: 'https://pay.example/solo' });
    assert.equal(res.status, 302);
  });
});

describe('feedback', () => {
  const post = (body, headers = {}) => new Request('https://sigship.dev/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const quietly = async (fn) => { const log = console.log; const lines = []; console.log = (l) => lines.push(l); try { return [await fn(), lines]; } finally { console.log = log; } };

  it('keeps a one-tap rating with no words and no email', async () => {
    const rows = [];
    const fetch = async (_url, init) => { rows.push(JSON.parse(init.body)); return new Response(JSON.stringify({ ok: true })); };
    const [res, lines] = await quietly(() => feedback(post({ rating: 'up', page: '/check/', verdict: 'NO-GO', source: 'site' }, { 'cf-ipcountry': 'US' }), { WAITLIST_URL: 'https://store.example' }, { fetch }));
    assert.equal(res.status, 200);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].plan, 'feedback');
    assert.equal(rows[0].email, '');
    assert.match(rows[0].building, /^up \(NO-GO\)/);
    assert.equal(JSON.parse(lines[0]).event, 'feedback');
  });

  it('counts it in Analytics Engine when bound, even with no store', async () => {
    const points = [];
    const [res] = await quietly(() => feedback(post({ rating: 'down', message: 'Missed my Firebase rules', page: '/check/' }), { FEEDBACK: { writeDataPoint: (p) => points.push(p) } }));
    assert.equal(res.status, 200);
    assert.deepEqual(points[0].indexes, ['down']);
  });

  it('refuses a missing rating and GET, and fakes success for bots', async () => {
    assert.equal((await feedback(post({ message: 'hi' }), {})).status, 400);
    assert.equal((await feedback(new Request('https://sigship.dev/api/feedback'), {})).status, 405);
    assert.equal((await feedback(post({ rating: 'up', website: 'spam.example' }), {})).status, 200);
  });

  it('says so when nothing could keep it', async () => {
    const [res] = await quietly(() => feedback(post({ rating: 'up' }), {}));
    assert.equal(res.status, 502);
  });
});

describe('support reports', () => {
  const form = (body, headers = {}) => new Request('https://sigship.dev/api/support', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.7', ...headers }, body: JSON.stringify({ started: 0, ...body }) });
  const good = { topic: 'licence', name: 'Asha <Rao>', email: 'Asha@Example.com', message: 'I paid for Pro but the key\nnever arrived.', source: 'cli', version: '0.5.6', os: 'darwin arm64', node: 'v22.0.0' };
  class FakeMessage { constructor(from, to, raw) { Object.assign(this, { from, to, raw }); } }
  const rand = () => new Uint8Array([0, 1, 2, 3, 4, 5]);

  it('emails the inbox with Reply-To set to the person, stores a row, and answers with a ticket', async () => {
    const sent = []; const calls = [];
    const env = { SUPPORT_MAIL: { send: async (m) => sent.push(m) }, SUPPORT_INBOX: 'inbox@example.com', WAITLIST_URL: 'https://store.example/x', RESEND_KEY: 'rk' };
    const fetch = async (url, init) => { calls.push([url, JSON.parse(init.body)]); return new Response(JSON.stringify({ ok: true }), { status: 200 }); };
    const res = await support(form(good), env, { fetch, now: () => 10_000, EmailMessage: FakeMessage, random: rand });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, ticket: 'SIG-ABCDEF' });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'inbox@example.com');
    assert.match(sent[0].raw, /^Reply-To: <asha@example.com>$/m);
    assert.match(sent[0].raw, /^Subject: \[SIG-ABCDEF\] Licence key or Pro checks: I paid for Pro/m);
    const html = Buffer.from(sent[0].raw.split('Content-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString();
    assert.match(html, /Asha Rao &lt;asha@example.com&gt;/);
    assert.doesNotMatch(html, /<Rao>/);
    const row = calls.find(([u]) => u === 'https://store.example/x')[1];
    assert.equal(row.plan, 'support');
    assert.match(row.building, /^SIG-ABCDEF licence: I paid/);
    const ack = calls.find(([u]) => u === 'https://api.resend.com/emails')[1];
    assert.deepEqual(ack.to, ['asha@example.com']);
    assert.match(ack.subject, /SIG-ABCDEF/);
    assert.match(ack.html, /Your ticket/);
  });

  it('says so, and points to the email address, when nothing could deliver it', async () => {
    const env = { SUPPORT_MAIL: { send: async () => { throw new Error('not verified'); } }, SUPPORT_INBOX: 'inbox@example.com' };
    const log = console.log; console.log = () => {};
    try {
      const res = await support(form(good), env, { now: () => 10_000, EmailMessage: FakeMessage, random: rand });
      assert.equal(res.status, 502);
      assert.match((await res.json()).error, /support@sigship.dev/);
    } finally { console.log = log; }
  });

  it('asks for more words, refuses a bad email, keeps bots out quietly and honours the rate limit', async () => {
    const env = { SUPPORT_MAIL: { send: async () => { throw new Error('should not send'); } }, SUPPORT_INBOX: 'x@example.com' };
    assert.equal((await support(form({ ...good, message: 'short' }), env, { now: () => 10_000 })).status, 400);
    assert.equal((await support(form({ ...good, email: 'nope' }), env, { now: () => 10_000 })).status, 400);
    assert.equal((await support(form({ ...good, website: 'spam' }), env, { now: () => 10_000 })).status, 200);
    const limited = { ...env, SUPPORT_LIMIT: { limit: async () => ({ success: false }) } };
    assert.equal((await support(form(good), limited, { now: () => 10_000 })).status, 429);
  });

  it('reportUrl fills the topic and context, never anything from the project', async () => {
    const { reportUrl } = await import('../src/support.js');
    const url = new URL(reportUrl({ topic: 'false-positive', version: '0.5.6', os: 'linux x64', node: 'v22' }));
    assert.equal(url.origin + url.pathname, 'https://sigship.dev/support/');
    assert.deepEqual(Object.fromEntries(url.searchParams), { topic: 'result', source: 'cli', version: '0.5.6', os: 'linux x64', node: 'v22' });
    assert.equal(new URL(reportUrl({ topic: 'weird' })).searchParams.get('topic'), 'bug');
  });
});

describe('Cloud open on the pages', () => {
  const page = (path) => readFileSync(new URL(`../site${path}`, import.meta.url), 'utf8');

  it('tells people and AI tools that Cloud is open, not on a waitlist', () => {
    const llms = page('/llms.txt');
    assert.match(llms, /SIGSHIP Cloud \(Solo, Team, Agency\), monthly or yearly, open now/);
    assert.match(llms, /\[SIGSHIP Cloud\]\([^)]+\): nightly checks and a Verified badge, open now/);
    assert.doesNotMatch(llms, /on the waitlist/);
    assert.doesNotMatch(page('/llms-full.txt'), /SIGSHIP Cloud is on the waitlist/);
    const home = page('/index.html');
    assert.ok(home.includes('Email updates') && !home.includes('Cloud: first to know when it opens'), 'the menu offers email updates, not a Cloud waitlist');
  });

  it('turns the waitlist page into one email list for news and Lookout notices', () => {
    const html = page('/waitlist/index.html');
    assert.match(html, /<title>Email updates — SIGSHIP<\/title>/);
    assert.deepEqual([...html.matchAll(/name="plan" value="([a-z]+)"/g)].map((m) => m[1]), ['lookout']);
  });

  it('prices the Cloud buttons as "from" the yearly rate, and says SIGSHIP keeps watch, not a person', () => {
    const check = page('/check/index.html');
    assert.ok(check.includes('Start Cloud Solo · from $19/mo') && check.includes('Get Checked daily · from $19/mo'));
    assert.ok(page('/cloud/index.html').includes('Start Solo · from $19/mo'));
    assert.doesNotMatch(check, /someone keeping watch|Solo · \$19\/mo/);
  });
});
