// The checks added for how AI app builders fail today, and the fixes to the older checks. Each case is a
// small project in memory; the planted cases in bench/fixtures cover many more shapes.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { runRules, scanFiles } from '../src/engine.js';
import { RULES } from '../src/rules.js';
import { TEXT, scan } from '../src/scan.js';
import { CHECK_EXTRA } from '../scripts/seo.js';
import { CARD, GROUPS } from '../scripts/checks-copy.js';

process.env.SIGSHIP_NO_REPORT = '1';

const f = (path, text) => ({ path, text });
const found = (files, id) => scanFiles({ files }).findings.filter((x) => x.id === id);

// Fake keys, assembled at run time so this file never trips a secret scanner. None was ever issued.
const BODY = 'FAKEq7Zx2Lm9Wd4Rt8Ys1Pk6Vn3Bc0Hj5GaE2Uf';
const ANTHROPIC = ['sk', 'ant', 'api03', BODY].join('-');
const STRIPE_OR_CLERK = ['sk', 'live', BODY].join('_');
const RESTRICTED = ['rk', 'live', BODY].join('_');
const GOOGLE = ['AIza', 'Sy', BODY.slice(0, 33)].join('');
const OPENROUTER = ['sk', 'or', 'v1', '0123456789abcdef'.repeat(4)].join('-');
const GROQ = ['gsk', BODY + BODY.slice(0, 12)].join('_');
const TELEGRAM = ['7412589630', 'AA' + BODY.slice(0, 33)].join(':');
const REAL_LOOKING = ['sk', 'proj', 'pycDzkHnyAFHlb0NOmoVsAYUgp46Dqpy2fRyUQOvAqFe3x3z'].join('-');
const PEM = [['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' '), 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCFAKEKEYq7Zx2Lm9Wd4Rt8Ys1Pk6Vn3Bc0Hj', ['-----END', 'PRIVATE', 'KEY-----'].join(' ')].join('\n');
const DB_URL = ['postgresql://app', ['Fake', '9pw2Kq4x'].join('') + '@db.qwertyuiopasdf.supabase.co:5432/postgres'].join(':');
const VITE = f('package.json', JSON.stringify({ dependencies: { react: '^19.2.0', '@supabase/supabase-js': '^2.81.0' }, devDependencies: { vite: '^7.2.0' } }));
const NEXT = f('package.json', JSON.stringify({ dependencies: { next: '16.0.7', react: '19.2.0' } }));
const SB = f('package.json', JSON.stringify({ dependencies: { '@supabase/supabase-js': '^2.81.0' } }));

describe('secret-in-code key formats', () => {
  it('reports an Anthropic key once, as Anthropic, never also as an OpenAI key', () => {
    const hits = found([f('server/claude.ts', `export const key = '${ANTHROPIC}';\n`)], 'secret-in-code');
    assert.equal(hits.length, 1);
    assert.match(hits[0].detail, /Anthropic/);
  });

  it('labels sk_live_ as Stripe or Clerk, and rk_live_ as a Stripe restricted key', () => {
    const [clerk] = found([f('server/clerk.ts', `export const key = '${STRIPE_OR_CLERK}';\n`)], 'secret-in-code');
    assert.match(clerk.detail, /Stripe or Clerk/);
    const [restricted] = found([f('server/stripe.ts', `export const key = '${RESTRICTED}';\n`)], 'secret-in-code');
    assert.match(restricted.detail, /restricted/);
  });

  it('finds the newer formats with their own names', () => {
    const files = [f('server/a.ts', `export const a = '${OPENROUTER}';\n`), f('server/b.ts', `export const b = '${GROQ}';\n`), f('bot/c.js', `const c = '${TELEGRAM}';\n`)];
    const details = found(files, 'secret-in-code').map((x) => x.detail).join(' | ');
    assert.match(details, /OpenRouter/);
    assert.match(details, /Groq/);
    assert.match(details, /Telegram/);
    assert.doesNotMatch(details, /OpenAI/);
  });

  it('reports a Google key in browser code that uses Gemini, and not in a maps component', () => {
    assert.equal(found([VITE, f('src/lib/gemini.ts', `import { GoogleGenAI } from '@google/genai';\nexport const ai = new GoogleGenAI({ apiKey: '${GOOGLE}' });\n`)], 'secret-in-code').length, 1);
    assert.equal(found([VITE, f('src/Map.tsx', `export const Map = () => <APIProvider apiKey="${GOOGLE}" />;\n`)], 'secret-in-code').length, 0);
  });

  it('reports a real-looking key in .env.example or a README at SEV-3, and leaves placeholders alone', () => {
    const [template] = found([f('.env.example', `OPENAI_API_KEY=${REAL_LOOKING}\n`)], 'secret-in-code');
    assert.equal(template.severity, 3);
    assert.equal(template.title, 'A real-looking key is in a template file');
    assert.match(template.detail, /^A real-looking key in a template file\./);
    assert.match(template.fix, /placeholder/);
    assert.equal(found([f('README.md', `Set OPENAI_API_KEY=${REAL_LOOKING}\n`)], 'secret-in-code')[0].severity, 3);
    const placeholders = [f('.env.example', `OPENAI_API_KEY=${['sk', 'proj', '1234567890abcdefghijklmnopqrstuvwxyzAB'].join('-')}\n`), f('README.md', `ANTHROPIC_API_KEY=${['sk', 'ant', 'api03', 'your-key-here-your-key-here-your-key'].join('-')}\n`)];
    assert.deepEqual(found(placeholders, 'secret-in-code'), []);
    // The same key in code is the full SEV-1.
    assert.equal(found([f('server/ai.ts', `export const key = '${REAL_LOOKING}';\n`)], 'secret-in-code')[0].severity, 1);
  });
});

describe('files the scanner reads', () => {
  it('reads every .env variant, private key files, _headers, .replit and Dockerfile', () => {
    for (const p of ['.env.production.local', 'app/.env.development.local', 'keys/server.pem', 'AuthKey_7QX2.p8', 'certs/tls.key', 'site/_headers', '.replit', 'Dockerfile', 'prisma/schema.prisma']) assert.ok(TEXT.test(p), p);
    assert.ok(!TEXT.test('logo.png'));
  });

  it('finds what those files hold, on disk', () => {
    const root = mkdtempSync(join(tmpdir(), 'sigship-rules-'));
    const files = {
      'package.json': '{"name":"x"}',
      '.env.production.local': `STRIPE_SECRET_KEY=${STRIPE_OR_CLERK}\n`,
      'keys/server.pem': `${PEM}\n`,
      Dockerfile: `FROM node:22\nENV DATABASE_URL=${DB_URL.replace('db.qwertyuiopasdf.supabase.co', 'containers-us-west-91.railway.app')}\n`,
    };
    try {
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
      }
      const ids = new Set(scan(root).findings.map((x) => `${x.id} ${x.file}`));
      assert.ok(ids.has('env-file-committed .env.production.local'));
      assert.ok(ids.has('private-key-in-code keys/server.pem'));
      assert.ok(ids.has('db-password-in-code Dockerfile'));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('rls-missing follows the migrations in order', () => {
  const run = (...sql) => found([SB, ...sql.map((text, i) => f(`supabase/migrations/00${i + 1}.sql`, text))], 'rls-missing');
  it('forgets a table that a later migration drops', () => {
    assert.deepEqual(run('create table public.drafts (id uuid);\n', 'drop table if exists public.drafts cascade;\n'), []);
  });
  it('follows a rename, both for the lock and for the name it reports', () => {
    assert.deepEqual(run('create table public.notes (id uuid);\n', 'alter table public.notes rename to entries;\nalter table public.entries enable row level security;\n'), []);
    const [hit] = run('create table public.notes (id uuid);\n', 'alter table public.notes rename to entries;\n');
    assert.match(hit.detail, /entries/);
  });
});

describe('rls-open-write on a form table', () => {
  it('reports a waitlist anyone can add to at SEV-3, with the adding-only forecast', () => {
    const [hit] = found([SB, f('supabase/migrations/1.sql', 'create policy "Anyone can join the waitlist" on public.waitlist for insert to anon with check (true);\n')], 'rls-open-write');
    assert.equal(hit.severity, 3);
    assert.match(hit.forecast, /Anyone can add rows here/);
    assert.match(hit.detail, /waitlist/);
  });
  it('keeps SEV-1 for any other table, and for more than adding', () => {
    assert.equal(found([SB, f('supabase/migrations/1.sql', 'create policy "on the waitlist" on public.posts for insert with check (true);\n')], 'rls-open-write')[0].severity, 1);
    assert.equal(found([SB, f('supabase/migrations/1.sql', 'create policy "x" on public.waitlist for update using (true);\n')], 'rls-open-write')[0].severity, 1);
  });
});

describe('unsanitized-html with escapers', () => {
  it('stays quiet when every value in the template goes through an escaper', () => {
    const files = [f('src/card.ts', "import { esc } from './ui';\nexport const card = (el, u) => { el.innerHTML = `<h2>${esc(u.name)}</h2>\n<p>${esc(u.bio)}</p>`; };\n"), f('src/ui.ts', 'export const esc = (s) => s;\n')];
    assert.deepEqual(found(files, 'unsanitized-html'), []);
  });
  it('reports a template with one raw value', () => {
    assert.equal(found([f('src/card.ts', "import { esc } from './ui';\nexport const card = (el, u) => { el.innerHTML = `<h2>${esc(u.name)}</h2><p>${u.bio}</p>`; };\n")], 'unsanitized-html').length, 1);
  });
});

describe('ai-route-no-rate-limit', () => {
  const gateway = "Deno.serve(async (req) => {\n  const r = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', { method: 'POST', body: await req.text() });\n  if (r.status === 429) {\n    return new Response(JSON.stringify({ error: 'Rate limits exceeded, please try again later.' }), { status: 429 });\n  }\n  return new Response(r.body);\n});\n";
  it('reports the Lovable AI gateway even when the code passes on its 429', () => {
    assert.equal(found([SB, f('supabase/functions/chat/index.ts', gateway)], 'ai-route-no-rate-limit').length, 1);
  });
  it("counts a 'use server' file as a route, and new Hono<…>() as a server", () => {
    assert.equal(found([NEXT, f('app/chat/actions.ts', "'use server';\nimport { generateText } from 'ai';\nexport const ask = (q) => generateText({ model, prompt: q });\n")], 'ai-route-no-rate-limit').length, 1);
    assert.equal(found([f('src/index.ts', "import { Hono } from 'hono';\nconst app = new Hono<{ Bindings: Env }>();\napp.post('/chat', (c) => client.messages.create({ model: 'x', messages: [] }));\n")], 'ai-route-no-rate-limit').length, 1);
  });
  it("trusts a limiter in Next.js 16's proxy.ts", () => {
    const proxy = f('proxy.ts', "import { NextResponse } from 'next/server';\nimport { Ratelimit } from '@upstash/ratelimit';\nexport async function proxy(req) { return NextResponse.next(); }\n");
    assert.deepEqual(found([NEXT, proxy, f('app/api/chat/route.ts', "export const POST = () => streamText({ model, messages: [] });\n")], 'ai-route-no-rate-limit'), []);
  });
});

// One mistake and one look-alike for each new check.
const PAIRS = {
  'private-key-in-code': [[f('serviceAccountKey.json', `{"type":"service_account","private_key":"${PEM.split('\n').join('\\n')}"}\n`)], [f('server/keys.ts', 'export const pub = process.env.PUBLIC_KEY;\n')]],
  'db-password-in-code': [[f('server/db.ts', `export const url = '${DB_URL}';\n`)], [f('docker-compose.yml', 'services:\n  api:\n    environment:\n      DATABASE_URL: postgres://postgres:postgres@db:5432/app\n')]],
  'bundle-config-secret': [[f('vite.config.ts', "import { defineConfig, loadEnv } from 'vite';\nexport default defineConfig(({ mode }) => { const env = loadEnv(mode, process.cwd(), ''); return { define: { 'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY) } }; });\n")], [f('vite.config.ts', "export default { define: { __APP_VERSION__: JSON.stringify('1.0.0'), 'process.env.SUPABASE_ANON_KEY': JSON.stringify(process.env.SUPABASE_ANON_KEY) } };\n")]],
  'supabase-admin-in-browser': [[VITE, f('src/lib/admin.ts', "import { createClient } from '@supabase/supabase-js';\nexport const admin = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY);\n")], [VITE, f('supabase/functions/admin/index.ts', "import { createClient } from 'npm:@supabase/supabase-js@2';\nconst admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);\n")]],
  'signing-secret-fallback': [[f('server/jwt.ts', "export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';\n")], [f('server/jwt.ts', "const JWT_SECRET = process.env.JWT_SECRET;\nif (!JWT_SECRET) throw new Error('JWT_SECRET is missing');\nexport const PORT = process.env.PORT || '3000';\n")]],
  'firebase-open-rules': [[f('firestore.rules', "service cloud.firestore {\n  match /databases/{database}/documents {\n    match /{document=**} {\n      allow read, write: if request.time < timestamp.date(2026, 12, 31);\n    }\n  }\n}\n")], [f('firestore.rules', "service cloud.firestore {\n  match /databases/{database}/documents {\n    match /products/{id} {\n      allow read: if true;\n    }\n  }\n}\n")]],
  'shell-command-from-request': [[f('server/convert.ts', "import { exec } from 'node:child_process';\nexport const convert = (req, res) => { const { fileId } = req.body; exec(`ffmpeg -i uploads/${fileId} out.mp4`, () => res.end()); };\n")], [f('server/convert.ts', "import { execFile } from 'node:child_process';\nexport const convert = (req, res) => { const { fileId } = req.body; execFile('ffmpeg', ['-i', `uploads/${fileId}`, 'out.mp4'], () => res.end()); };\n")]],
  'debug-mode-public': [[f('main.py', "from flask import Flask\napp = Flask(__name__)\napp.run(host='0.0.0.0', port=8080, debug=True)\n")], [f('main.py', "import os\nfrom flask import Flask\napp = Flask(__name__)\napp.run(host='0.0.0.0', debug=os.environ.get('FLASK_DEBUG') == '1')\n")]],
  'browser-grants-paid-access': [[VITE, f('src/pages/Success.tsx', "import { supabase } from '@/lib/supabase';\nexport const up = (id) => supabase.from('profiles').update({ is_premium: true }).eq('id', id);\n")], [VITE, f('src/pages/Settings.tsx', "import { supabase } from '@/lib/supabase';\nexport const save = (id, name) => supabase.from('profiles').update({ display_name: name }).eq('id', id);\n")]],
  'api-input-unchecked': [[NEXT, f('app/api/feedback/route.ts', "export async function POST(req) {\n  const { message } = await req.json();\n  await supabase.from('feedback').insert({ message });\n  return Response.json({ ok: true });\n}\n")], [NEXT, f('app/api/feedback/route.ts', "import { z } from 'zod';\nexport async function POST(req) {\n  const { message } = z.object({ message: z.string().max(2000) }).parse(await req.json());\n  await supabase.from('feedback').insert({ message });\n  return Response.json({ ok: true });\n}\n")]],
  'no-privacy-policy': [[VITE, f('src/pages/Auth.tsx', "export const join = (email, password) => supabase.auth.signUp({ email, password });\n")], [VITE, f('src/pages/Auth.tsx', "export const join = (email, password) => supabase.auth.signUp({ email, password });\n"), f('src/pages/Privacy.tsx', 'export default () => <h1>Privacy</h1>;\n')]],
  'placeholder-metadata': [[f('index.html', '<html><head><title>Vite + React + TS</title></head></html>\n')], [f('index.html', '<html><head><title>TaskNest: plan your week</title></head></html>\n')]],
  'build-ignores-errors': [[f('next.config.mjs', 'export default { typescript: { ignoreBuildErrors: true } };\n')], [f('next.config.mjs', 'export default { eslint: { ignoreDuringBuilds: true } };\n')]],
};

describe('new checks: a mistake and a look-alike', () => {
  for (const [id, [mistake, lookAlike]] of Object.entries(PAIRS)) {
    it(id, () => {
      assert.ok(found(mistake, id).length > 0, `${id} should fire`);
      assert.deepEqual(found(lookAlike, id), [], `${id} should stay quiet`);
    });
  }

  it('reads a fallback quoted inside a string as text, not code', () => {
    const help = f('server/help.ts', 'export const HELP = \'Never write process.env.JWT_SECRET || "dev-secret" in your code.\';\n');
    assert.deepEqual(found([help], 'signing-secret-fallback'), []);
    const generated = f('server/tokens.js', "import { randomBytes } from 'node:crypto';\nexport const make = () => { const secret = `sg_${randomBytes(24).toString('hex')}`; return secret; };\nexport const cookie = (id) => `session=${id}`;\n");
    assert.deepEqual(found([generated], 'signing-secret-fallback'), []);
  });

  it('never prints the value of a key, password or private key it found', () => {
    const all = JSON.stringify(scanFiles({ files: [...PAIRS['private-key-in-code'][0], ...PAIRS['db-password-in-code'][0], f('server/claude.ts', `export const key = '${ANTHROPIC}';\n`)] }));
    for (const secret of [ANTHROPIC, 'FAKEKEYq7Zx2Lm9Wd4Rt8Ys1', ['Fake', '9pw2Kq4x'].join('')]) assert.ok(!all.includes(secret));
  });
});

describe('engine', () => {
  it('lets one finding carry its own severity, title, forecast and fix', () => {
    const rule = { id: 'x', severity: 1, title: 'T', forecast: 'F', fix: 'X', run: () => [{ file: 'a', line: 1, detail: 'd' }, { file: 'b', line: 1, detail: 'd', severity: 3, title: 't', forecast: 'f', fix: 'x' }] };
    const [strong, mild] = runRules([rule], {});
    assert.deepEqual([strong.severity, strong.title, strong.forecast, strong.fix], [1, 'T', 'F', 'X']);
    assert.deepEqual([mild.severity, mild.title, mild.forecast, mild.fix], [3, 't', 'f', 'x']);
  });
});

describe('check pages', () => {
  it('every check has a plain explanation, two or three questions, and card lines', () => {
    for (const r of RULES) {
      const x = CHECK_EXTRA[r.id];
      assert.ok(x?.seoTitle && x.plain, `${r.id} has no plain explanation in scripts/seo.js`);
      assert.ok(x.faq.length >= 2 && x.faq.length <= 3, `${r.id} needs two or three questions`);
      assert.ok(CARD[r.id] && GROUPS[CARD[r.id][0]], `${r.id} has no card lines in scripts/checks-copy.js`);
    }
  });

  it('no check promises what a pattern check cannot', () => {
    for (const r of RULES) {
      const text = [r.title, r.forecast, r.fix, CHECK_EXTRA[r.id].plain, ...CHECK_EXTRA[r.id].faq.flat(), ...CARD[r.id]].join(' ');
      assert.doesNotMatch(text, /\b(?:secure|certified|audited)\b/i, r.id);
    }
  });
});

describe('firebase-open-rules reports one line once', () => {
  const lines = (files) => found(files, 'firebase-open-rules').map((x) => [x.line, x.detail]);
  it('joins an open read and an open write on one line of database.rules.json', () => {
    assert.deepEqual(lines([f('database.rules.json', '{"rules": {".read": true, ".write": true}}\n')]), [
      [1, 'Anyone, signed in or not, can write here. Anyone can read the whole database.'],
    ]);
  });
  it('keeps them apart when they are on different lines', () => {
    assert.deepEqual(lines([f('database.rules.json', '{\n  "rules": {\n    ".read": true,\n    ".write": true\n  }\n}\n')]).map(([line]) => line), [3, 4]);
  });
  it('joins two allow statements on one line of firestore.rules, with the path said once', () => {
    const rules = 'service cloud.firestore {\n  match /databases/{db}/documents {\n    match /{document=**} { allow read; allow write; }\n  }\n}\n';
    assert.deepEqual(lines([f('firestore.rules', rules)]), [
      [3, '/{document=**}: anyone can read every document. Anyone, signed in or not, can change or delete documents here.'],
    ]);
  });
  it('keeps the more serious case when a form rule shares the line', () => {
    const rules = 'service cloud.firestore {\n  match /databases/{db}/documents {\n    match /waitlist/{id} { allow create; } match /{document=**} { allow write; }\n  }\n}\n';
    const hits = found([f('firestore.rules', rules)], 'firebase-open-rules');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].severity, 1);
  });
});
