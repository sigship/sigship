// Builds the Product Hunt gallery: five 1270x760 slides in the site's night-harbour look.
// The terminal text is real output from the CLI on the home page's demo app, and the check titles and
// forecasts come from src/rules.js, so the slides can't drift from what the tool says.
// Run with: node scripts/build-ph-gallery.js   (first time only: npx playwright install chromium)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { mark } from './marks.js';
import { writeDemo } from './demo.js';
import { RULES } from '../src/rules.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'brand', 'product-hunt');
const cli = join(root, 'bin/sigship.js');
mkdirSync(out, { recursive: true });

const font = (file) => `data:font/woff2;base64,${readFileSync(join(root, 'site', 'fonts', file)).toString('base64')}`;
const FLAGS = [...readFileSync(join(root, 'scripts/home/page.html'), 'utf8').matchAll(/<symbol id="flag-[a-z]"[\s\S]*?<\/symbol>/g)].map((m) => m[0]).join('');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function run(args, cwd) {
  let text;
  try {
    text = execFileSync('node', [cli, ...args], { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', SIGSHIP_NO_REPORT: '1' } });
  } catch (error) {
    text = error.stdout; // NO-GO exits 1 by design.
  }
  return text.replace(/ in \d+ ms,/, ' in 22 ms,');
}

const bad = writeDemo('bad');
const good = writeDemo('fixed');
const noGoText = run(['.'], bad);
const promptText = run(['--prompt'], bad);
const goText = run(['.'], good);
rmSync(bad, { recursive: true, force: true });
rmSync(good, { recursive: true, force: true });

const paint = (text) =>
  esc(text)
    .replace(/^SEV-1/gm, '<span class="s1">SEV-1</span>')
    .replace(/^SEV-2/gm, '<span class="s2">SEV-2</span>')
    .replace(/^SEV-3/gm, '<span class="s3">SEV-3</span>')
    .replace(/^NO-GO/gm, '<span class="s1 strong">NO-GO</span>')
    .replace(/^GO\b/gm, '<span class="ok strong">GO</span>');

// The first findings of the NO-GO run, each as its SEV line and the file:line it points at.
const blocks = noGoText.split(/\n(?=SEV-\d)/).slice(1).map((b) => {
  const [title, where] = b.split('\n').filter((l) => l.trim());
  return `${title}\n       ${(where ?? '').trim().split(/\s{2,}/)[0]}`;
});
const firstLine = (text) => text.split('\n').find((l) => l.trim()) ?? '';
const verdictLine = (text) => text.split('\n').find((l) => /^(NO-GO|GO)\b/.test(l)) ?? '';
const noGoShort = `<b class="cmd">$ npx sigship</b>\n\n<span class="dim">${esc(firstLine(noGoText))}</span>\n\n${blocks.slice(0, 4).map(paint).join('\n\n')}\n\n${paint(verdictLine(noGoText))}`;
const goShort = `<b class="cmd">$ npx sigship</b>\n\n<span class="dim">${esc(firstLine(goText))}</span>\n\n${paint(verdictLine(goText))}`;
const promptShort = `<b class="cmd">$ npx sigship --prompt</b>\n\n${esc(promptText.replace(/^\n+/, '').split('\n').slice(0, 11).join('\n'))}`;

const rule = (id) => RULES.find((r) => r.id === id);
const flags = (word) => `<div class="hoist">${[...word].map((f, i) => `<svg viewBox="0 0 90 60" style="--i:${i}"><use href="#flag-${f}"/></svg>`).join('')}</div>`;
const lockup = `<div class="lk">${mark({ blue: '#1f4fd1', paper: '#ffffff', ink: '#f3f5f8' }, ' class="m"')}<span>SIGSHIP</span><code>npx sigship</code></div>`;
const win = (title, body, verdict = '', cls = '') =>
  `<div class="win ${cls}"><div class="bar"><span class="lights"><i></i><i></i><i></i></span><span class="path">${title}</span>${verdict ? `<b class="vb ${verdict === 'GO' ? 'go' : 'no'}">${verdict}</b>` : ''}</div><pre>${body}</pre></div>`;
const foot = (right) => `<footer>${lockup}<span class="tags">${right}</span></footer>`;

const CSS = `
@font-face { font-family: Inter; src: url('${font('inter.woff2')}') format('woff2'); font-weight: 100 900; }
@font-face { font-family: Mono; src: url('${font('jetbrains-mono.woff2')}') format('woff2'); font-weight: 100 900; }
:root { --night: #0b1324; --card: #141d31; --line: #26304a; --ink: #f3f5f8; --slate: #9aa3b5; --blue: #1f4fd1; --link: #7fa2f7;
  --red: #f87171; --flag-red: #d92d20; --yellow: #f5c518; --green: #4ade80; --white: #fff;
  --flag-white: #ffffff; --flag-yellow: #f5c518; --flag-blue: #1f4fd1; --flag-black: #0b1324; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 1270px; height: 760px; overflow: hidden; font-family: Inter, sans-serif; color: var(--ink); background: var(--night); }
.slide { position: relative; width: 1270px; height: 760px; padding: 92px 64px 0; overflow: hidden;
  background:
    radial-gradient(900px 520px at 85% -10%, rgba(31,79,209,.45), transparent 60%),
    radial-gradient(700px 420px at -10% 110%, rgba(245,197,24,.12), transparent 60%),
    linear-gradient(180deg, #0d1730 0%, #0b1324 100%); }
.slide::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .5;
  background-image: linear-gradient(rgba(127,162,247,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(127,162,247,.06) 1px, transparent 1px);
  background-size: 40px 40px; mask-image: radial-gradient(ellipse at 60% 30%, #000 30%, transparent 75%); }
.hoist { position: absolute; top: 0; left: 64px; right: 64px; height: 64px; display: flex; gap: 14px; justify-content: flex-end; }
.hoist::before { content: ''; position: absolute; top: 18px; left: -64px; right: -64px; height: 2px; background: rgba(243,245,248,.25); }
.hoist svg { position: relative; width: 54px; height: 36px; margin-top: 24px; filter: drop-shadow(0 6px 14px rgba(0,0,0,.45)); transform: rotate(calc((var(--i) - 3) * 1.2deg)); }
.eyebrow { font: 600 15px Mono, monospace; letter-spacing: .14em; text-transform: uppercase; color: var(--yellow); display: flex; align-items: center; gap: 10px; }
.eyebrow::before { content: ''; width: 22px; height: 2px; background: var(--yellow); }
h1 { margin-top: 16px; font-size: 62px; line-height: 1.02; font-weight: 800; letter-spacing: -.035em; }
h1 em { font-style: normal; color: var(--yellow); }
h1 .no { color: var(--red); } h1 .go { color: var(--green); }
.sub { margin-top: 18px; font-size: 22px; line-height: 1.4; color: var(--slate); max-width: 560px; }
.sub b { color: var(--ink); font-weight: 600; }
.pill { display: inline-flex; align-items: center; gap: 12px; margin-top: 28px; padding: 14px 22px; border-radius: 14px; font: 600 22px Mono, monospace;
  background: rgba(20,29,49,.9); border: 1px solid var(--line); box-shadow: 0 0 0 4px rgba(31,79,209,.18), 0 20px 40px rgba(0,0,0,.35); }
.pill i { font-style: normal; color: var(--green); }
.win { border-radius: 16px; overflow: hidden; background: #0f182b; border: 1px solid var(--line);
  box-shadow: 0 40px 80px rgba(0,0,0,.55), 0 0 0 1px rgba(127,162,247,.08), 0 0 60px rgba(31,79,209,.25); }
.bar { display: flex; align-items: center; gap: 14px; height: 46px; padding: 0 16px; background: #18223a; border-bottom: 1px solid var(--line); }
.lights { display: flex; gap: 7px; } .lights i { width: 12px; height: 12px; border-radius: 50%; background: #e5484d; }
.lights i:nth-child(2) { background: #f5c518; } .lights i:nth-child(3) { background: #30a46c; }
.path { font: 500 14px Mono, monospace; color: var(--slate); }
.vb { margin-left: auto; padding: 4px 12px; border-radius: 7px; font: 800 16px Inter, sans-serif; letter-spacing: .02em; }
.vb.no { background: var(--flag-red); color: #fff; } .vb.go { background: #15803d; color: #fff; }
pre { padding: 20px 22px; font: 400 14.5px/1.55 Mono, monospace; color: #d7dce6; white-space: pre-wrap; }
pre .cmd { color: #fff; font-weight: 700; } pre .dim { color: var(--slate); }
.s1 { color: #ff8a80; font-weight: 700; } .s2 { color: var(--yellow); font-weight: 700; } .s3 { color: var(--link); font-weight: 700; }
.ok { color: var(--green); } .strong { font-weight: 800; }
footer { position: absolute; left: 64px; right: 64px; bottom: 34px; display: flex; align-items: center; justify-content: space-between; }
.lk { display: flex; align-items: center; gap: 12px; } .lk .m { width: 44px; height: auto; }
.lk span { font-weight: 800; font-size: 22px; letter-spacing: -.01em; } .lk code { margin-left: 8px; font: 500 16px Mono, monospace; color: var(--slate); }
.tags { font: 500 15px Mono, monospace; color: var(--slate); letter-spacing: .02em; }
.tags b { color: var(--ink); font-weight: 600; }
/* slide layouts */
.hero { display: grid; grid-template-columns: 500px 1fr; gap: 44px; align-items: start; }
.hero .win { margin-top: 6px; transform: perspective(1600px) rotateY(-6deg) rotateX(2deg); transform-origin: left center; }
.stamp { position: absolute; right: 70px; bottom: 120px; padding: 10px 18px; border-radius: 12px; font: 800 30px Inter; letter-spacing: .02em;
  color: #fff; background: #15803d; transform: rotate(-7deg); box-shadow: 0 16px 40px rgba(21,128,61,.45), 0 0 0 4px rgba(74,222,128,.25); }
.stamp small { display: block; font: 500 13px Mono, monospace; letter-spacing: 0; opacity: .9; }
.grid6 { margin-top: 34px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
.card { position: relative; padding: 22px 22px 20px; border-radius: 16px; background: linear-gradient(180deg, rgba(24,34,58,.95), rgba(17,25,43,.95));
  border: 1px solid var(--line); box-shadow: 0 18px 40px rgba(0,0,0,.35); min-height: 196px; }
.card .sev { display: inline-block; padding: 3px 9px; border-radius: 6px; font: 700 12px Mono, monospace; letter-spacing: .06em; }
.card .sev.s-1 { background: rgba(217,45,32,.18); color: #ff8a80; border: 1px solid rgba(255,138,128,.35); }
.card .sev.s-2 { background: rgba(245,197,24,.14); color: var(--yellow); border: 1px solid rgba(245,197,24,.35); }
.card h3 { margin-top: 14px; font-size: 21px; line-height: 1.2; font-weight: 700; letter-spacing: -.01em; }
.card p { margin-top: 10px; font-size: 15.5px; line-height: 1.45; color: var(--slate); }
.more { margin-top: 18px; font: 500 16px Mono, monospace; color: var(--slate); } .more b { color: var(--yellow); }
.two { display: grid; grid-template-columns: 1.05fr .95fr; gap: 34px; margin-top: 30px; align-items: start; }
.chat { display: grid; gap: 14px; }
.msg { padding: 16px 18px; border-radius: 16px; font-size: 17px; line-height: 1.45; border: 1px solid var(--line); background: rgba(20,29,49,.95); box-shadow: 0 16px 36px rgba(0,0,0,.35); }
.msg .who { display: block; margin-bottom: 6px; font: 600 12px Mono, monospace; letter-spacing: .1em; text-transform: uppercase; color: var(--slate); }
.msg.you { margin-left: 70px; border-color: rgba(127,162,247,.4); background: rgba(31,79,209,.18); }
.msg.ai .who { color: var(--green); }
.msg code { font: 500 15px Mono, monospace; color: var(--yellow); }
.arrow { font: 700 15px Mono, monospace; color: var(--slate); text-align: center; letter-spacing: .1em; }
.win.small pre { font-size: 14px; }
.fade pre { max-height: 372px; overflow: hidden; -webkit-mask-image: linear-gradient(#000 72%, transparent); mask-image: linear-gradient(#000 72%, transparent); }
.caption { margin-top: 4px; font-size: 20px; color: var(--slate); text-align: center; } .caption b { color: var(--green); }
.cfg pre { font-size: 15px; }
.k { color: var(--link); } .str { color: var(--yellow); }
.tiles { margin-top: 40px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
.tile { padding: 26px 22px; border-radius: 18px; border: 1px solid var(--line); background: linear-gradient(180deg, rgba(24,34,58,.95), rgba(15,22,38,.95)); box-shadow: 0 18px 40px rgba(0,0,0,.35); }
.tile b { display: block; font-size: 58px; line-height: 1; font-weight: 800; letter-spacing: -.04em; }
.tile b.y { color: var(--yellow); } .tile b.g { color: var(--green); } .tile b.l { color: var(--link); }
.tile span { display: block; margin-top: 12px; font-size: 17px; line-height: 1.35; color: var(--slate); }
.note { margin-top: 30px; display: flex; gap: 18px; align-items: center; }
.note .box { flex: 1; padding: 16px 20px; border-radius: 14px; border: 1px dashed rgba(243,245,248,.25); font-size: 17px; line-height: 1.45; color: var(--slate); }
.note .box b { color: var(--ink); }
`;

const HOIST = flags('sigship');
const slide = (inner) => `<!doctype html><html><head><style>${CSS}</style></head><body><svg width="0" height="0" style="position:absolute"><defs>${FLAGS}</defs></svg><div class="slide">${HOIST}${inner}</div></body></html>`;

const card = (id) => {
  const r = rule(id);
  return `<div class="card"><span class="sev s-${r.severity}">SEV-${r.severity}</span><h3>${esc(r.title)}</h3><p>${esc(r.forecast)}</p></div>`;
};

const SLIDES = [
  ['1-verdict', slide(`<div class="hero"><div>
      <div class="eyebrow">Free launch check · AI-built apps</div>
      <h1>Ship it,<br>or <em>don’t.</em></h1>
      <p class="sub">One command reads your repo and gives a plain verdict: <b>GO</b> or <b>NO-GO</b>, with every problem worst first.</p>
      <div class="pill"><i>$</i> npx sigship</div>
    </div>
    ${win('demo-app', noGoShort, 'NO-GO')}</div>
    <div class="stamp">GO<small>after the fixes</small></div>
    ${foot('<b>17 checks</b> · runs on your machine · free, MIT')}`)],
  ['2-catches', slide(`<div class="eyebrow">What it catches</div>
    <h1>The mistakes AI tools <em>ship</em> most.</h1>
    <div class="grid6">${['stripe-webhook-unverified', 'rls-open-write', 'secret-in-code', 'ai-route-no-rate-limit', 'role-in-local-storage', 'unsanitized-html'].map(card).join('')}</div>
    <p class="more">+ <b>11 more checks</b>: committed .env, open CORS, secrets in logs, no tests, no error tracking…</p>`)],
  ['3-fix-prompt', slide(`<div class="eyebrow">Fix it with your own AI</div>
    <h1>Every finding becomes <em>one prompt.</em></h1>
    <div class="two">${win('demo-app', promptShort, '', 'small fade')}
      <div class="chat">
        <div class="msg you"><span class="who">You, in Lovable, Cursor or Claude Code</span>Paste the prompt. Your AI fixes the code it wrote.</div>
        <div class="arrow">↓ run it again ↓</div>
        ${win('demo-app', goShort, 'GO', 'small')}
        <p class="caption"><b>Exit 0</b> is the signal to ship.</p>
      </div></div>
    ${foot('works with <b>Lovable</b> · <b>Cursor</b> · <b>Bolt</b> · <b>Claude Code</b> · <b>Replit</b>')}`)],
  ['4-agents', slide(`<div class="eyebrow">For coding agents · MCP</div>
    <h1>Your agent’s definition of <em>done.</em></h1>
    <div class="two"><div>
        <div class="win cfg"><div class="bar"><span class="lights"><i></i><i></i><i></i></span><span class="path">terminal</span></div><pre><b class="cmd">$ claude mcp add sigship -- npx -y sigship mcp</b>

<span class="dim"># or in any MCP client's config:</span>
{ <span class="k">"mcpServers"</span>: { <span class="k">"sigship"</span>: {
    <span class="k">"command"</span>: <span class="str">"npx"</span>,
    <span class="k">"args"</span>: [<span class="str">"-y"</span>, <span class="str">"sigship"</span>, <span class="str">"mcp"</span>] } } }</pre></div>
        <p class="sub" style="margin-top:22px">Tools: <b>sigship_check</b>, <b>sigship_explain</b>, <b>sigship_badge</b>. It exits 0 only on a GO, so CI can use it too.</p>
      </div>
      <div class="chat">
        <div class="msg ai"><span class="who">Agent</span>Running <code>sigship_check</code>… <b class="s1">NO-GO</b>: 2 SEV-1 left. Fixing the webhook signature and the open table.</div>
        <div class="msg ai"><span class="who">Agent</span>Checked again: <b class="ok">GO</b>. Now it’s done.</div>
      </div></div>
    ${foot('<b>MCP</b> · Claude Code · Cursor · any MCP client')}`)],
  ['5-private', slide(`<div class="eyebrow">Private by design</div>
    <h1>Your code never <em>leaves your machine.</em></h1>
    <div class="tiles">
      <div class="tile"><b class="y">17</b><span>checks for the mistakes AI tools make most</span></div>
      <div class="tile"><b class="g">0</b><span>runtime dependencies</span></div>
      <div class="tile"><b class="l">0</b><span>signups needed. No account, no key</span></div>
      <div class="tile"><b>MIT</b><span>open source. Read every check</span></div>
    </div>
    <div class="note"><div class="box"><b>No terminal?</b> The same checks run in your browser at <b>sigship.dev/check</b>, inside a Web Worker. Nothing is uploaded.</div>
      <div class="box">A <b>GO</b> means these checks found nothing blocking launch, not that the app is safe.</div></div>
    ${foot('<b>sigship.dev</b> · github.com/sigship/sigship')}`)],
];

const browser = await chromium.launch();
for (const [name, html] of SLIDES) {
  const page = await browser.newPage({ viewport: { width: 1270, height: 760 }, deviceScaleFactor: 2 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(join(out, `sigship-ph-${name}.png`), await page.screenshot());
  await page.close();
}
await browser.close();
console.log(`Built ${SLIDES.length} Product Hunt slides in ${out}`);
