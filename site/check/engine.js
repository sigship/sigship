// Built by scripts/build-check.js from src/rules.js. Do not edit; edit the source and rebuild.
// Runs in a Web Worker on sigship.dev/check/ and in Node for the tests. It never touches the network.

// rules.js decodes a JWT payload with Buffer, which browsers do not have. The same call, done with atob.
const Buffer = globalThis.Buffer || {
  from(s, enc) {
    let b64 = String(s);
    if (enc === 'base64url') b64 = b64.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return { toString: () => new TextDecoder().decode(bytes) };
  },
};

export const VERSION = "0.5.6";

// Every SIGSHIP check lives here. A check is plain data plus one small function.
// Checks only read files. They never call the network and never print a secret.

const CODE = /\.(c|m)?(j|t)sx?$|\.vue$|\.svelte$|\.astro$|\.py$/;
const SERVER_PATH = /(^|\/)(api|server|functions|edge|backend|routes)(\/|$)|route\.(t|j)s$|\.server\.(t|j)sx?$/;
// Tests, samples and docs are not what ships, so the code checks skip them.
const NOT_SHIPPED = /(\.example|\.sample|\.template|\.dist)$|(^|\/)(examples?|samples?|fixtures?|mocks?|tests?|e2e|spec|__tests__|__mocks__|docs?|demo)(\/|$)|\.(test|spec|stories)\.[a-z]+$/i;

const WEB_FRAMEWORK = /^(react|next|vue|nuxt|svelte|@sveltejs\/kit|express|fastify|hono|@nestjs\/core|astro)$/;
const PUBLIC_PREFIX = /\b(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC)_\w+/;
// An Express, Hono or Fastify entry file outside a server folder still serves requests.
const SERVER_ENTRY = /(^|\/)(server|index|app|main)\.(c|m)?(j|t)s$/;
const STARTS_SERVER = /\bexpress\(\)|new Hono\(|\bfastify\(|createServer\(/;

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

// Finds every match of regex in a file. text defaults to the file's own text; pass codeOf(file) to
// skip comments. Both have the same length, so line numbers are the same either way.
function findAll(file, regex, text = file.text) {
  const flags = regex.flags.includes('g') ? regex.flags : regex.flags + 'g';
  return [...text.matchAll(new RegExp(regex.source, flags))].map((m) => ({
    file: file.path,
    line: lineOf(text, m.index),
    match: m,
  }));
}

// ---------- Comments ----------
// A word in a comment is not code: a TODO that says "rate limiting" adds no rate limit, and a
// commented-out policy is not a policy. stripComments blanks comments with spaces, keeping every
// newline, so positions and line numbers do not move. Strings, template strings and regex
// literals are left alone, so a URL such as https://api.openai.com is never cut.

const blank = (chars, from, to) => {
  for (let i = from; i < to; i++) if (chars[i] !== '\n') chars[i] = ' ';
};

function stripJs(text) {
  const out = text.split('');
  const n = text.length;
  let prev = '';
  let i = 0;
  while (i < n) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      let j = i;
      while (j < n && text[j] !== '\n') j++;
      blank(out, i, j);
      i = j;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const j = end < 0 ? n : end + 2;
      blank(out, i, j);
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n && text[j] !== ch && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      i = j + 1;
      prev = ch;
      continue;
    }
    if (ch === '`') {
      let j = i + 1;
      while (j < n && text[j] !== '`') j += text[j] === '\\' ? 2 : 1;
      i = j + 1;
      prev = ch;
      continue;
    }
    // A slash after an operator or an opening bracket starts a regex literal, not a division.
    if (ch === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev))) {
      let j = i + 1;
      let inClass = false;
      while (j < n && text[j] !== '\n') {
        const d = text[j];
        if (d === '\\') {
          j += 2;
          continue;
        }
        if (d === '[') inClass = true;
        else if (d === ']') inClass = false;
        else if (d === '/' && !inClass) break;
        j++;
      }
      if (text[j] === '/') {
        j++;
        while (j < n && /[a-z]/i.test(text[j])) j++;
        i = j;
        prev = '/';
        continue;
      }
    }
    if (!/\s/.test(ch)) prev = ch;
    i++;
  }
  return out.join('');
}

function stripPython(text) {
  const out = text.split('');
  const n = text.length;
  let i = 0;
  while (i < n) {
    const ch = text[i];
    if (ch === '#') {
      let j = i;
      while (j < n && text[j] !== '\n') j++;
      blank(out, i, j);
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const triple = text.startsWith(ch.repeat(3), i);
      const close = triple ? ch.repeat(3) : ch;
      let j = i + close.length;
      while (j < n && !text.startsWith(close, j) && (triple || text[j] !== '\n')) j += text[j] === '\\' ? 2 : 1;
      i = j + close.length;
      continue;
    }
    i++;
  }
  return out.join('');
}

function stripSql(text) {
  const out = text.split('');
  const n = text.length;
  let i = 0;
  while (i < n) {
    const ch = text[i];
    if (ch === '-' && text[i + 1] === '-') {
      let j = i;
      while (j < n && text[j] !== '\n') j++;
      blank(out, i, j);
      i = j;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const j = end < 0 ? n : end + 2;
      blank(out, i, j);
      i = j;
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      while (j < n && text[j] !== "'") j++;
      i = j + 1;
      continue;
    }
    i++;
  }
  return out.join('');
}

// Vue, Svelte, Astro and HTML files: blank <!-- --> comments, then treat each <script> block as JavaScript.
function stripMarkup(text) {
  const out = text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  return out.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, body, close) => open + stripJs(body) + close);
}

function stripComments(text, path = '') {
  if (/\.py$/i.test(path)) return stripPython(text);
  if (/\.sql$/i.test(path)) return stripSql(text);
  if (/\.(vue|svelte|astro|html?)$/i.test(path)) return stripMarkup(text);
  if (/\.(c|m)?(j|t)sx?$/i.test(path)) return stripJs(text);
  return text;
}

const stripped = new WeakMap();
// The file's text with comments blanked out, worked out once per file.
function codeOf(file) {
  if (!stripped.has(file)) stripped.set(file, stripComments(file.text, file.path));
  return stripped.get(file);
}

// ---------- Imports ----------
// Follows relative, @/ and ~/ imports one level, so a check can see a helper the file uses.
function resolve(dir, spec) {
  const parts = dir ? dir.split('/') : [];
  for (const s of spec.split('/')) {
    if (s === '.' || s === '') continue;
    if (s === '..') parts.pop();
    else parts.push(s);
  }
  return parts.join('/');
}

const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js'];

// The project file a relative, @/ or ~/ import points at, or null for a package or a file not in the project.
function resolveImport(file, spec, byPath) {
  if (!/^(?:\.{1,2}|@|~)\//.test(spec)) return null;
  const dir = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
  const bases = /^[@~]\//.test(spec) ? [spec.slice(2), `src/${spec.slice(2)}`] : [resolve(dir, spec)];
  for (const base of bases) {
    const hit = EXTENSIONS.map((ext) => byPath.get(base + ext)).find(Boolean);
    if (hit) return hit;
  }
  return null;
}

function importedFiles(file, byPath) {
  const found = [];
  for (const m of codeOf(file).matchAll(/(?:\bfrom\s*|\brequire\(\s*|\bimport\(\s*)['"]((?:\.{1,2}|@|~)\/[^'"]+)['"]/g)) {
    const hit = resolveImport(file, m[1], byPath);
    if (hit) found.push(hit);
  }
  return found;
}

const indexByPath = (files) => new Map(files.map((f) => [f.path, f]));

// Every shipped package.json in a sub-folder, parsed, with its folder: frontend/, apps/web/, packages/api/.
// The root package.json comes from the context instead. Examples, docs and test folders are left out.
function subPackages(files) {
  const out = [];
  for (const f of files) {
    if (!/\/package\.json$/.test(f.path) || NOT_SHIPPED.test(f.path) || /(^|\/)node_modules\//.test(f.path) || f.path.split('/').length > 4) continue;
    try {
      out.push({ dir: f.path.slice(0, -'/package.json'.length), path: f.path, json: JSON.parse(f.text) });
    } catch {
      // A package.json that does not parse is not an app we can judge.
    }
  }
  return out;
}
const inDir = (dir, path) => !dir || path.startsWith(`${dir}/`);
const depNames = (json) => Object.keys({ ...json?.dependencies, ...json?.devDependencies });

// ---------- Secrets ----------

function isServiceRoleKey(token) {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    // supabase-demo marks the public default key that every local Supabase install shares.
    return claims.role === 'service_role' && claims.iss !== 'supabase-demo';
  } catch {
    return false;
  }
}

const SECRET_PATTERNS = [
  ['an Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{32,}/],
  ['an OpenAI API key', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/],
  ['a live Stripe secret key', /\b[sr]k_live_[0-9A-Za-z]{20,}/],
  ['a Stripe webhook signing secret', /\bwhsec_[A-Za-z0-9]{24,}/],
  ['an AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}/],
  ['a Slack token', /\bxox[baprs]-(?:[0-9A-Za-z]+-){2,}[0-9A-Za-z-]+/],
  ['a Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{20,}/],
  // A Google key in browser code is often a Maps key restricted by referrer, so only server code counts.
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/, { serverOnly: true }],
];
const KEY_PREFIX = /^(?:sk-ant-|sk-(?:proj-|svcacct-)?|[sr]k_live_|whsec_|AKIA|gh[pousr]_|xox[baprs]-|sb_secret_|AIza)/;
// Placeholders and documented example keys, such as sk-xxxx… and AWS's AKIAIOSFODNN7EXAMPLE.
const fakeKey = (value) => {
  const body = value.replace(KEY_PREFIX, '');
  return /^(.)\1+$/.test(body) || /^(?:your|changeme|replace)/i.test(body) || /EXAMPLE$/.test(value);
};

const tableName = (raw) => raw.replace(/"/g, '').replace(/^public\./i, '').toLowerCase();

// ---------- Small helpers shared by checks ----------

const firstLine = (file, regex, text) => findAll(file, regex, text)[0]?.line ?? 1;

const RULES = [
  {
    id: 'secret-in-code',
    severity: 1,
    title: 'A live secret is sitting in your code',
    forecast: 'Someone reads it from your repo or your JavaScript bundle, and the bill or the data breach arrives before you do.',
    fix: 'Rotate this key now, because it is already exposed. Move it to a server-side environment variable, read it only from server code, and remove it from the code.',
    run({ files }) {
      const out = [];
      for (const f of files) {
        if (NOT_SHIPPED.test(f.path) || /\.md$/i.test(f.path)) continue;
        for (const [label, regex, opts = {}] of SECRET_PATTERNS) {
          if (opts.serverOnly && !SERVER_PATH.test(f.path)) continue;
          for (const hit of findAll(f, regex)) {
            if (fakeKey(hit.match[0])) continue;
            out.push({ file: hit.file, line: hit.line, detail: `Looks like ${label}. Value hidden.` });
          }
        }
        for (const hit of findAll(f, /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/)) {
          if (isServiceRoleKey(hit.match[0])) {
            out.push({ file: hit.file, line: hit.line, detail: 'A Supabase service_role key. It bypasses row level security. Value hidden.' });
          }
        }
      }
      return out;
    },
  },
  {
    id: 'env-file-committed',
    severity: 1,
    title: 'Your .env file is committed',
    forecast: 'Every secret in that file is now in your git history, including every fork and clone of it.',
    fix: 'Add .env to .gitignore, run git rm --cached on the file, and rotate every value it contained. Deleting the file later does not remove it from history.',
    run({ tracked, files }) {
      // [ \t] and not \s around "=", so an empty value never borrows the next line as its value.
      const assignment = /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*['"]?([^\s'"#]*)/gm;
      const secretName = /SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE|API_?KEY|SERVICE_ROLE|DATABASE_URL/i;
      const publicName = /^(?:NEXT_PUBLIC_|VITE_|REACT_APP_|EXPO_PUBLIC_)/;
      // Settings that only describe a secret, such as SESSION_TOKEN_TTL or API_KEY_HEADER.
      const settingName = /_(?:TTL|HEADER|NAME|URL_PATH|PATH|MIN_LENGTH|LENGTH|EXPIRY|TIMEOUT|LIMIT)$/i;
      const placeholder = /^(?:your|change|replace|xxx|placeholder|example|<|\$\{|\$[A-Z_]+$|file:)|localhost|127\.0\.0\.1/i;
      // A connection string carrying user:password@, whatever the variable is called.
      const credsUrl = /^[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:[^\s@]{4,}@/i;
      const dummy = /test|dummy|fake|example|placeholder/i;
      const out = [];
      for (const f of files) {
        if (!tracked.includes(f.path) || !/(^|\/)\.env(\.[a-z]+)?$/i.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const values = [];
        for (const m of f.text.matchAll(assignment)) {
          const [, name, value] = m;
          if (!value || publicName.test(name) || placeholder.test(value)) continue;
          const named = secretName.test(name) && !settingName.test(name) && value.length >= 8 && !/^\d+$/.test(value);
          if (named || credsUrl.test(value)) values.push({ value, line: lineOf(f.text, m.index) });
        }
        // A .env.test or .env.ci holding only dummy values is a template for CI, not a leak.
        if (/(^|\/)\.env\.(test|ci)$/i.test(f.path) && values.every((v) => dummy.test(v.value))) continue;
        if (values.length) out.push({ file: f.path, line: values[0].line, detail: 'This file is tracked by git and holds a secret.' });
      }
      return out;
    },
  },
  {
    id: 'public-env-secret',
    severity: 1,
    title: 'A server secret has a browser-visible name',
    forecast: 'Your build tool copies it into the JavaScript every visitor downloads, where anyone can read it.',
    fix: 'Rename this variable without the public prefix, and move the call that needs it into a server route or edge function.',
    run({ files }) {
      const providers = 'OPENAI|ANTHROPIC|GEMINI|GOOGLE_AI|GROQ|MISTRAL|COHERE|RESEND|SENDGRID|TWILIO|STRIPE_SECRET|REPLICATE|PERPLEXITY|DEEPSEEK|ELEVENLABS|TOGETHER|FIREWORKS';
      const regex = new RegExp(`\\b(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC)_[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|(?:${providers})[A-Z0-9_]*(?:KEY|TOKEN))[A-Z0-9_]*\\b`);
      // Names that hold a setting about a secret, not the secret: lengths, limits, URLs, flags.
      const setting = /_(?:LENGTH|LIMIT|URL|PATH|BETA|ENABLED|MODE|FLAG|MIN|MAX|COUNT|TTL)$/;
      return files
        .filter((f) => !NOT_SHIPPED.test(f.path) && (CODE.test(f.path) || /(^|\/)\.env/.test(f.path)))
        .flatMap((f) => findAll(f, regex, CODE.test(f.path) ? codeOf(f) : f.text))
        .filter((h) => !setting.test(h.match[0]))
        .map((h) => ({ file: h.file, line: h.line, detail: `${h.match[0]} is exposed to the browser.` }));
    },
  },
  {
    id: 'ai-key-in-browser',
    severity: 1,
    title: 'Your AI key runs in the browser',
    forecast: 'A stranger copies your key from the network tab and spends your credit on their own project.',
    fix: 'Remove dangerouslyAllowBrowser. Create a server route that holds the key, checks who is asking, and calls the AI provider for the browser.',
    run({ files }) {
      const out = [];
      for (const f of files) {
        if (!(CODE.test(f.path) || /\.html?$/i.test(f.path)) || NOT_SHIPPED.test(f.path)) continue;
        const text = codeOf(f);
        // A bring-your-own-key page: the visitor types their own key into a field, and the file holds no key of yours
        // (no environment variable, no literal key, no imported key constant). It spends the visitor's credit, not yours.
        // A key read from localStorage alone does not count: nothing shows who put it there.
        const visitorKey =
          /(?:getElementById|querySelector)\(\s*['"`][^'"`]*key[^'"`]*['"`]\s*\)|\bprompt\([^)]*key|\[\s*\w*[Kk]ey\s*,\s*set\w*\s*\]\s*=\s*useState\(|\b\w*[Kk]ey\s*=\s*ref\(/i.test(text);
        const ownKey =
          /\b(?:process\.env|import\.meta\.env|Deno\.env)\b/.test(text) ||
          PUBLIC_PREFIX.test(text) ||
          /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/.test(f.text) ||
          /import\s*\{[^}]*\b\w*(?:KEY|[Kk]ey)\b[^}]*\}\s*from/.test(text);
        if (visitorKey && !ownKey) continue;
        // Any value but false turns it on: true, a window check, or a constant that is not set to false.
        for (const hit of findAll(f, /dangerouslyAllowBrowser\s*:\s*(?!false\b)([A-Za-z_$][\w$]*|[^\s,}])/, text)) {
          const name = hit.match[1];
          if (/^[A-Za-z_$][\w$]*$/.test(name) && name !== 'true' && new RegExp(`\\b${name}\\s*=\\s*false\\b`).test(text)) continue;
          out.push({ file: hit.file, line: hit.line, detail: 'The SDK is told to run in the browser with your key.' });
        }
        if (SERVER_PATH.test(f.path)) continue;
        // The header name as a quoted header key, the way a request sends it.
        const direct = findAll(f, /['"`]anthropic-dangerous-direct-browser-access['"`]/, text)[0];
        const rawCall = findAll(f, /api\.(?:openai|anthropic)\.com/, text)[0];
        if (direct) out.push({ file: f.path, line: direct.line, detail: 'Calls the AI API straight from the browser.' });
        else if (rawCall && PUBLIC_PREFIX.test(text)) out.push({ file: f.path, line: rawCall.line, detail: 'Calls the AI API from browser code with a key from a public variable.' });
      }
      return out;
    },
  },
  {
    id: 'rls-missing',
    severity: 1,
    title: 'A database table has no row level security',
    forecast: 'Anyone with your public Supabase key can read this table. That key ships in your JavaScript.',
    fix: 'Add "alter table <name> enable row level security;" in a new migration, then write a policy that limits each row to its owner.',
    run({ sql: allSql, usesSupabase }) {
      if (!usesSupabase) return [];
      const out = [];
      const sql = allSql.filter((f) => !NOT_SHIPPED.test(f.path)).sort((a, b) => a.path.localeCompare(b.path));
      // The last enable or disable for a table wins, in migration order.
      const enabled = new Map();
      for (const f of sql) {
        for (const m of codeOf(f).matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+(enable|disable)\s+row\s+level\s+security/gi)) {
          enabled.set(tableName(m[1]), m[2].toLowerCase() === 'enable');
        }
      }
      for (const f of sql) {
        for (const hit of findAll(f, /create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i, codeOf(f))) {
          const raw = hit.match[1].replace(/"/g, '').toLowerCase();
          if (raw.includes('.') && !raw.startsWith('public.')) continue;
          const name = tableName(hit.match[1]);
          if (!enabled.get(name)) out.push({ file: hit.file, line: hit.line, detail: `Table ${name} is created without row level security.` });
        }
      }
      return out;
    },
  },
  {
    id: 'rls-open-write',
    severity: 1,
    title: 'A database policy lets anyone write',
    forecast: 'Row level security is on, but this policy says yes to everyone, so a stranger can edit or delete your data.',
    fix: 'Replace true with a real condition, such as auth.uid() = user_id, on both the using and with check clauses.',
    run({ sql, files, usesSupabase }) {
      if (!usesSupabase) return [];
      const out = [];
      // Policies live in .sql migrations, and sometimes in sql`…` strings inside a TypeScript migration.
      const sources = [...sql, ...files.filter((f) => /\.(c|m)?(j|t)s$/.test(f.path) && /create\s+policy/i.test(f.text))];
      for (const f of sources.filter((file) => !NOT_SHIPPED.test(file.path))) {
        for (const hit of findAll(f, /create\s+policy[\s\S]*?;/i, codeOf(f))) {
          const stmt = hit.match[0];
          const isRead = /\bfor\s+select\b/i.test(stmt);
          const open = /(using|with\s+check)\s*\(+\s*(?:true|1\s*=\s*1)\s*\)+/i.test(stmt);
          // service_role and supabase_admin skip row level security anyway. A dump quotes the name: TO "service_role".
          const staffOnly = /\bto\s+"?(?:service_role|supabase_admin)"?(?![\w"])/i.test(stmt);
          if (open && !isRead && !staffOnly) out.push({ file: hit.file, line: hit.line, detail: 'This write policy has a condition that is always true.' });
        }
      }
      return out;
    },
  },
  {
    id: 'stripe-webhook-unverified',
    severity: 1,
    title: 'Your Stripe webhook accepts anything',
    forecast: 'Someone posts a fake "payment succeeded" event to your endpoint and gets your paid plan for free.',
    fix: "Verify every event with stripe.webhooks.constructEvent, using the raw request body and your webhook signing secret, before you act on it.",
    run({ files, deps }) {
      const events = /['"`](?:checkout\.session\.(?:completed|async_payment_\w+|expired)|customer\.subscription\.\w+|invoice\.\w+|payment_intent\.\w+|charge\.\w+)['"`]/;
      const verifies = /constructEvent(?:Async)?\s*\(|verify_webhook|Webhook\.construct_event|construct_event\(/;
      // Only a file that reads a request body can be a webhook endpoint.
      const readsBody = /\breq\.(?:json|text|body|rawBody)\b|\brequest\.(?:json|text|body|data|get_data)\b|\bc\.req\.(?:json|text|raw)\b|@Body\(|getRawBody|\bbuffer\(\s*req|JSON\.parse\(/;
      // A verification whose failure falls back to parsing the raw body anyway.
      const swallowed = /catch\s*(?:\([^)]*\))?\s*\{[^}]*JSON\.parse\(/;
      const notEndpoint = /(^|\/)(scripts|types|components)\/|\.d\.ts$|\.(j|t)sx$|(^|\/)pages\/(?!api\/)/;
      if (Object.keys(deps).some((d) => /^(@golevelup\/nestjs-stripe|stripe-event-types)$/.test(d))) return [];
      const byPath = indexByPath(files);
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path) || notEndpoint.test(f.path)) continue;
        const text = codeOf(f);
        if (!events.test(text) || !readsBody.test(text)) continue;
        const verifiedHere = verifies.test(text) && !swallowed.test(text);
        const verifiedByHelper = !verifies.test(text) && importedFiles(f, byPath).some((g) => verifies.test(codeOf(g)));
        if (verifiedHere || verifiedByHelper) continue;
        out.push({
          file: f.path,
          line: firstLine(f, events, text),
          detail: verifies.test(text) ? 'A failed signature check falls back to the unverified body.' : 'Handles Stripe events with no signature check in this file.',
        });
      }
      return out;
    },
  },
  {
    id: 'sql-string-concat',
    severity: 1,
    title: 'User input may be pasted into a SQL query',
    forecast: 'Someone types a crafted value into a form and your database runs it as a command.',
    fix: 'Use a parameterised query. Pass values as parameters and never build SQL with template strings.',
    run({ files }) {
      const query = /\.(?:query|execute|raw|unsafe|\$queryRawUnsafe|\$executeRawUnsafe)\s*\(\s*`([^`]*)`/;
      const direct = /^\s*(?:req|request|ctx\.request|params|body|searchParams|formData|input|args)\b/;
      // Set by auth middleware, not typed by the user.
      const trusted = /^\s*(?:req|request)\.(?:user|auth|session)\b|^\s*ctx\.state\.user\b/;
      const concat = /\.(?:query|execute|raw)\s*\(\s*['"][^'"]*['"]\s*\+\s*(?:req|request|params|body)\b/;
      const pyFormat = /\.execute\(\s*(?:f"[^"\n]*\{|f'[^'\n]*\{|"[^"\n]*"\s*%|'[^'\n]*'\s*%)/;
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const text = codeOf(f);
        // Names taken from the request earlier in the file: const { id } = req.params, const q = req.query.q.
        const fromRequest = new Set();
        for (const m of text.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(?:await\s+)?(?:req|request)\.(?:params|query|body)\b/g)) {
          for (const part of m[1].split(',')) {
            const name = part.split(':').pop().split('=')[0].trim();
            if (/^\w+$/.test(name)) fromRequest.add(name);
          }
        }
        for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:await\s+)?(?:(?:req|request)\.(?:params|query|body)\b|\w*searchParams\.get\(|\w*formData\.get\()/g)) fromRequest.add(m[1]);
        for (const hit of findAll(f, query, text)) {
          const tpl = hit.match[1];
          const exprs = [...tpl.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
          const quoted = /'%?\$\{/.test(tpl);
          const userValue = exprs.some((e) => (direct.test(e) && !trusted.test(e)) || fromRequest.has(e.trim().split(/[.[\s]/)[0]));
          if (quoted || userValue) out.push({ file: hit.file, line: hit.line, detail: 'User input is placed directly inside a query.' });
        }
        for (const hit of [...findAll(f, concat, text), ...findAll(f, pyFormat, text)]) {
          out.push({ file: hit.file, line: hit.line, detail: 'User input is placed directly inside a query.' });
        }
      }
      return out;
    },
  },
  {
    id: 'ai-route-no-rate-limit',
    severity: 2,
    title: 'Your AI route has no spending brake',
    forecast: 'One script loops on this endpoint overnight and you wake up to the invoice.',
    fix: 'Add a per-user and per-IP rate limit in front of this route, plus a monthly spending cap in your AI provider dashboard.',
    run({ files }) {
      // A limiter counts only when code uses it. An installed package that nothing imports limits nothing,
      // and a TODO that says "rate limiting" is a comment, which codeOf leaves out.
      const limiter = /rate.?limit|ratelimit|slowapi|arcjet|tokenBucket|\bquota\b|\b429\b|Too Many Requests|@nestjs\/throttler|Throttler(?:Module|Guard)|@Throttle\(/i;
      const isServer = (f) => !NOT_SHIPPED.test(f.path) && CODE.test(f.path) && (SERVER_PATH.test(f.path) || (SERVER_ENTRY.test(f.path) && STARTS_SERVER.test(f.text)));
      // Supabase never deploys a functions folder whose name starts with _, such as _shared: it is a helper, not a route.
      const server = files.filter((f) => isServer(f) && !/(^|\/)supabase\/functions\/_[^/]+\//.test(f.path));
      // A 429 the code compares against is an upstream limit it handles, not a limit on its own callers.
      const limited = (g) => limiter.test(codeOf(g).replace(/[=!]==?\s*429\b/g, ''));
      const shipped = files.filter((g) => CODE.test(g.path) && !NOT_SHIPPED.test(g.path));
      // Middleware and server entry files limit every route; anywhere else, only the route's own files count.
      // So do files that register middleware (app.use) or a global guard (NestJS ThrottlerModule, APP_GUARD).
      const global = shipped.filter(
        (g) =>
          /(^|\/)middleware\.(c|m)?(j|t)s$/.test(g.path) ||
          (SERVER_ENTRY.test(g.path) && STARTS_SERVER.test(g.text)) ||
          /\bapp\.use\(|ThrottlerModule|APP_GUARD/.test(codeOf(g)),
      );
      if (global.some(limited)) return [];
      const calls = /chat\.completions\.create|messages\.create\(|responses\.create\(|api\.openai\.com|api\.anthropic\.com|generateContent\(|\b(?:streamText|generateText|generateObject|streamObject)\s*\(/;
      const byPath = indexByPath(files);
      const importers = new Map();
      for (const g of shipped) for (const h of importedFiles(g, byPath)) importers.set(h.path, [...(importers.get(h.path) ?? []), g]);
      const out = [];
      for (const f of server) {
        const text = codeOf(f);
        // The route, the files it imports, and the files that import it (a router mounted behind app.use(limiter)).
        if ([f, ...importedFiles(f, byPath), ...(importers.get(f.path) ?? [])].some(limited)) continue;
        if (calls.test(text)) {
          out.push({ file: f.path, line: firstLine(f, calls, text), detail: 'This route calls a paid AI API and the project has no rate limiter.' });
          continue;
        }
        // The call sits in a helper the route imports, such as lib/ai.ts.
        const helper = importedFiles(f, byPath).find((g) => calls.test(codeOf(g)));
        if (helper) out.push({ file: f.path, line: 1, detail: `This route calls a paid AI API through ${helper.path} and the project has no rate limiter.` });
      }
      return out;
    },
  },
  {
    id: 'role-in-local-storage',
    severity: 2,
    title: 'Admin access is decided in the browser',
    forecast: 'Someone opens dev tools, changes one value, and becomes an admin.',
    fix: 'Store roles in the database and check them on the server for every protected action. Treat anything in the browser as user input.',
    run({ files }) {
      const roleKey = `['"\`](?:isAdmin|is_admin|admin|role|roles|userRole|user_role|permissions|isSuperuser|is_superuser)['"\`]`;
      // adminToken, admin_auth, isAdminLoggedIn, admin-session: an admin login state, not a preference.
      const ADMIN_KEY = `['"\`][\\w-]*admin[\\w-]*(?:token|auth|logged|login|session|access)[\\w-]*['"\`]`;
      const patterns = [
        new RegExp(`(?:localStorage|sessionStorage)(?:\\.(?:get|set)Item\\(\\s*|\\[\\s*)${roleKey}`),
        /(?:localStorage|sessionStorage)\.getItem\([^)]*\)[^;\n]*\)\s*(?:\?\.|\.)(?:role|roles|isAdmin|is_admin|permissions)\b/,
        /Cookies\.get\(\s*['"](?:role|isAdmin|is_admin|admin|permissions)['"]/,
        // An admin session flag the browser sets to a constant: setItem('adminToken', 'admin-authenticated').
        // A real token from the server (setItem('adminToken', data.token)) is not a constant and is left alone.
        new RegExp(`(?:localStorage|sessionStorage)\\.setItem\\(\\s*${ADMIN_KEY}\\s*,\\s*(?:['"\`][^'"\`$]*['"\`]|true|1)\\s*\\)`, 'i'),
        new RegExp(`(?:localStorage|sessionStorage)\\.getItem\\(\\s*${ADMIN_KEY}\\s*\\)\\s*[!=]==?\\s*(?:['"\`]|true\\b)`, 'i'),
      ];
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const text = codeOf(f);
        for (const regex of patterns) {
          for (const hit of findAll(f, regex, text)) out.push({ file: hit.file, line: hit.line, detail: 'A role is read from or saved to browser storage.' });
        }
        // const token = localStorage.getItem('adminToken'), and later token === 'admin-authenticated'.
        for (const m of text.matchAll(new RegExp(`(?:const|let|var)\\s+(\\w+)\\s*=\\s*(?:localStorage|sessionStorage)\\.getItem\\(\\s*${ADMIN_KEY}\\s*\\)`, 'gi'))) {
          const use = findAll(f, new RegExp(`\\b${m[1]}\\s*[!=]==?\\s*(?:['"\`]|true\\b)`), text)[0];
          if (use) out.push({ file: use.file, line: use.line, detail: 'Admin access is decided by a flag kept in browser storage.' });
        }
        // const user = JSON.parse(localStorage.getItem('user')), and later user.role.
        for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*JSON\.parse\(\s*(?:localStorage|sessionStorage)\.getItem\(/g)) {
          const use = findAll(f, new RegExp(`\\b${m[1]}\\s*(?:\\?\\.|\\.)(?:role|roles|isAdmin|is_admin|permissions)\\b`), text)[0];
          if (use) out.push({ file: use.file, line: use.line, detail: 'A role is read from a user object kept in browser storage.' });
        }
      }
      return out;
    },
  },
  {
    id: 'unsanitized-html',
    severity: 2,
    title: 'Raw HTML goes straight onto the page',
    forecast: 'A comment or profile field carries a script, and it runs in the browser of every visitor who sees it.',
    fix: 'Sanitise the value with DOMPurify before rendering it, or render it as plain text.',
    run({ files }) {
      const sanitiserImport = /(?:from\s*|require\(\s*)['"](?:dompurify|isomorphic-dompurify|sanitize-html|xss|rehype-sanitize|[^'"]*\/sanitize[^'"]*)['"]/;
      // Values that are not user content: constants, literals, JSON, highlighted code, rendered components.
      const literal = /^\s*(?:[A-Z][A-Z0-9_]*\b(?![a-z])|`[^`$]*`|'[^']*'|"[^"]*"|JSON\.stringify\()/;
      // highlighted is the usual name for syntax-highlighter output; Algolia's _highlightResult is user text.
      const cleaned = /DOMPurify|sanitize|purify|xss\(|clean\(|escape\(|codeToHtml|renderToString\(|^\s*highlighted\w*\s*$/i;
      // An SVG drawing (an icon, a map) is the app's own markup.
      const svgName = /^\s*[A-Za-z_$][\w$]*(?:svg|Svg|SVG)[\w$]*\s*$|^\s*(?:svg|SVG)[\w$]*\s*$/;
      const safeValue = { test: (v) => literal.test(v) || cleaned.test(v) || svgName.test(v) };
      const byPath = indexByPath(files);
      // A function imported from a project file that escapes < itself, such as a small markdown renderer.
      const escapingImport = (f, text, fn) => {
        const m = new RegExp(`import\\s+(?:\\{[^}]*\\b${fn}\\b[^}]*\\}|${fn})[^;\\n]*from\\s*['"]([^'"]+)['"]`).exec(text);
        const src = m && resolveImport(f, m[1], byPath);
        return Boolean(src && /&lt;/.test(src.text));
      };
      const safeSource = /sanitize|purify|clean|html|\.svg|\.css|\?raw|(^|\/)styles?(\/|$)/i;
      const sinks = [
        /dangerouslySetInnerHTML=\{\{\s*__html:\s*([^}]*)\}\}/,
        /\bv-html="(?!['"])([^"]*)"/,
        /\{@html\s+(?![`'"])([^}]*)\}/,
        // A plain string or a template with no ${…} is fixed HTML; a template that fills in a value is not.
        /\.innerHTML\s*=\s*([^;\n]*)/,
        /insertAdjacentHTML\([^,]+,\s*([^)\n]*)\)/,
      ];
      const domSinks = new Set([sinks[3], sinks[4]]);
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const text = codeOf(f);
        if (sanitiserImport.test(text)) continue;
        // Plain DOM code that turns < into &lt; has its own escaper, and builds its HTML with it.
        const escapes = /&lt;/.test(f.text);
        for (const regex of sinks) {
          if (escapes && domSinks.has(regex)) continue;
          for (const hit of findAll(f, regex, text)) {
            const value = hit.match[1] ?? '';
            if (safeValue.test(value)) continue;
            // Text inside <style> is CSS, not markup: the chart theme block shadcn/ui adds to many apps.
            if (regex === sinks[0] && /<style\b[^<>]*$/.test(text.slice(Math.max(0, hit.match.index - 300), hit.match.index))) continue;
            const name = value.trim().match(/^[A-Za-z_$][\w$]*/)?.[0];
            if (name) {
              const imported = new RegExp(`import\\s+(?:\\{[^}]*\\b${name}\\b[^}]*\\}|${name})[^;\\n]*from\\s*['"]([^'"]+)['"]`).exec(text);
              if (imported && safeSource.test(imported[1])) continue;
              // Case matters for the name: Post = … is the component, not the post value.
              const assigned = new RegExp(`\\b${name}\\s*=\\s*(?:await\\s+)?[^;\\n]*(?:[Ss]anitize|[Pp]urify|xss\\(|clean\\(|escape\\(|codeToHtml|renderToString\\()`);
              if (assigned.test(text)) continue;
              // The value, or what it is assigned from, calls an imported function that escapes.
              const source = `${value} ${new RegExp(`\\b${name}\\s*=\\s*([^;\\n]*)`).exec(text)?.[1] ?? ''}`;
              const calls = [...source.matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)].map((c) => c[1]);
              // Or a function defined in this file, when the file escapes < itself (an SVG or report builder).
              const localEscaping = (fn) => escapes && new RegExp(`(?:function\\s+${fn}\\b|\\b(?:const|let|var)\\s+${fn}\\s*=)`).test(text);
              if (calls.some((fn) => escapingImport(f, text, fn) || localEscaping(fn))) continue;
            }
            out.push({ file: hit.file, line: hit.line, detail: 'HTML from a variable is put on the page with no sanitiser.' });
          }
        }
      }
      return out;
    },
  },
  {
    id: 'cors-wildcard',
    severity: 3,
    title: 'Any website can call your API',
    forecast: 'Another site calls your endpoints from its own pages, and you never see it in your logs as a problem.',
    fix: 'Replace the wildcard with the exact origins of your app.',
    run({ files }) {
      const patterns = [
        [/Access-Control-Allow-Origin['"\]]*\s*[:,=]\s*['"]\*['"]/, 'The allowed origin is *.'],
        [/key\s*:\s*['"]Access-Control-Allow-Origin['"]\s*,\s*value\s*:\s*['"]\*['"]/, 'The allowed origin is *.'],
        [/"key"\s*:\s*"Access-Control-Allow-Origin"\s*,\s*"value"\s*:\s*"\*"/, 'The allowed origin is *.'],
        [/cors\(\s*\{[^}]*origin\s*:\s*['"]\*['"]/, 'The allowed origin is *.'],
        [/(?:\buse\(\s*|=\s*|,\s*)cors\(\s*\)/, 'cors() with no options allows every origin.'],
        [/cors\(\s*\{[^}]*origin\s*:\s*true\b/, 'origin: true echoes back any origin.'],
        [/Access-Control-Allow-Origin['"]?\s*[:,]\s*(?:req|request|c\.req)\.headers/, 'The request origin is echoed back, so every origin is allowed.'],
        [/allow_origins\s*=\s*\[\s*['"]\*['"]/, 'The allowed origin is *.'],
      ];
      const config = /(^|\/)(vercel\.json|netlify\.toml|_headers)$/;
      // A browser never attaches a bearer token to another site's request, so * on an API that expects
      // Authorization exposes nothing a direct request could not reach. Supabase's edge-function template is
      // the common case. It still counts when the file also leans on something the browser adds by itself:
      // cookies, a session, credentials, or the visitor's network (a localhost or intranet address it relays).
      const tokenAuth = /Access-Control-Allow-Headers['"\]]*\s*[:,=]\s*['"`][^'"`]*\bauthorization\b|allow(?:ed)?_?[Hh]eaders\s*[:=]\s*\[[^\]]*['"`]authorization['"`]/i;
      const ambient = /Access-Control-Allow-Credentials['"\]]*\s*[:,=]\s*['"`]?true|\bcredentials\s*[:=]\s*true|\bcookies?\b|Set-Cookie|getServerSession|express-session|\bsession\s*\(/i;
      const privateNet = /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d)|\.internal\b/i;
      const out = [];
      for (const f of files) {
        if (NOT_SHIPPED.test(f.path) || !(CODE.test(f.path) || config.test(f.path))) continue;
        const text = CODE.test(f.path) ? codeOf(f) : f.text;
        const bearerOnly = tokenAuth.test(text) && !ambient.test(text) && !privateNet.test(text);
        for (const [regex, detail] of patterns) {
          if (bearerOnly && detail === 'The allowed origin is *.') continue;
          for (const hit of findAll(f, regex, text)) {
            // The header set on a browser fetch request does nothing, so it is not a server setting.
            const before = text.slice(Math.max(0, hit.match.index - 240), hit.match.index);
            if (/\bfetch\(/.test(before) && !/new Response\(|NextResponse|res\.(?:set|setHeader|header)\(/.test(before)) continue;
            // Echoing the origin back is fine after it was checked against an allowlist.
            const lineText = text.slice(text.lastIndexOf('\n', hit.match.index) + 1, text.indexOf('\n', hit.match.index) >>> 0);
            if (/echoed/.test(detail) && /\.includes\(|\.has\(|indexOf\(|allow(?:ed|list)|whitelist/i.test(lineText + before.slice(-120))) continue;
            out.push({ file: hit.file, line: hit.line, detail });
          }
        }
      }
      return out;
    },
  },
  {
    id: 'secret-in-logs',
    severity: 3,
    title: 'A secret may be going to your logs',
    forecast: 'Passwords or tokens end up in a log service that more people can read than your database.',
    fix: 'Remove this log line, or log only that the action happened.',
    run({ files }) {
      // A name holds a secret when it ends in one: password, accessToken, OPENAI_API_KEY, stripeSecretKey.
      // tokenCount, secretSanta and hasPassword do not: the last word is not the secret, or it is a yes/no.
      const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().trim().split(/\s+/);
      const isSecretName = (name) => {
        const w = words(name);
        const last = w[w.length - 1];
        const pair = w.slice(-2).join(' ');
        if (/^(?:has|is|should|can|show|needs|min|max)$/.test(w[0]) && w.length > 1) return false;
        if (/^(?:push|fcm|apns|device|expo|registration) token$/.test(w.slice(-2).join(' '))) return false;
        return /^(?:password|passwd|token|secret|credentials?|apikey)$/.test(last) || /^(?:api key|private key|secret key|access key)$/.test(pair);
      };
      const sensitive = { test: (code) => [...code.matchAll(/[A-Za-z_$][\w$]*/g)].some((m) => isSecretName(m[0])) };
      // Uses that do not print the value: its length, a slice, a yes/no, or a masked form.
      const harmless = /(?:password|passwd|token|secret|key|credentials?)\s*(?:\.length|\.slice\(|\.substring\(|\?|!==|===|!=|==)|(?:mask|redact|hash)\w*\(|Boolean\(|!!/i;
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const text = codeOf(f);
        const calls = /\.py$/.test(f.path) ? /\bprint\(([^\n]*)\)/ : /\b(?:console|logger|log)\.(?:log|info|debug|warn|error)\(([^\n]*)\)/;
        for (const hit of findAll(f, calls, text)) {
          const arg = hit.match[1];
          // Keep only code: drop quoted strings, and template text outside ${…}.
          const code = arg.replace(/'[^']*'|"[^"]*"/g, '').replace(/`([^`]*)`/g, (m, body) => [...body.matchAll(/\$\{([^}]*)\}/g)].map((x) => x[1]).join(' '));
          const leaksEnv = /\bprocess\.env\s*[,)]|\bprocess\.env\s*$/.test(code.trim());
          const leaksBody = /\b(?:req|request)\.body\b/.test(code) && /password/i.test(text);
          // A push or device token addresses a phone for notifications; it is not a credential.
          const names = [...code.matchAll(/[A-Za-z_$][\w$]*/g)].map((m) => m[0]).filter(isSecretName);
          const pushOnly = names.length > 0 && names.every((n) => /^token$/i.test(n)) && /\b(?:push|fcm|apns|device|registration)\b/i.test(arg);
          if (leaksEnv || leaksBody || (sensitive.test(code) && !harmless.test(code) && !pushOnly)) {
            out.push({ file: hit.file, line: hit.line, detail: 'A sensitive value appears in a log statement.' });
          }
        }
      }
      return out;
    },
  },
  {
    id: 'no-error-boundary',
    severity: 3,
    title: 'One crash takes down the whole screen',
    forecast: 'A single bad record gives your users a white page, and nobody tells you.',
    fix: 'Add a React error boundary around your routes, or error.tsx in a Next.js app, with a friendly message and a retry.',
    run({ files, pkg, paths }) {
      const usesReact = (json) => Boolean(json?.dependencies?.react || json?.devDependencies?.react);
      // A component library lists React as a peer and only installs it to develop; it is not an app.
      const isApp = (json) => usesReact(json) && !(!json?.dependencies?.react && json?.peerDependencies?.react);
      const errorPage = /(^|\/)(src\/)?app\/(.*\/)?(global-)?error\.(t|j)sx$|(^|\/)pages\/_error\.(t|j)sx$/;
      const boundary = /ErrorBoundary|componentDidCatch|getDerivedStateFromError|errorElement|errorComponent|ErrorComponent/;
      const hasIn = (dir) =>
        paths.some((p) => inDir(dir, p) && errorPage.test(p)) ||
        files.some((f) => inDir(dir, f.path) && CODE.test(f.path) && !NOT_SHIPPED.test(f.path) && boundary.test(codeOf(f)));
      if (usesReact(pkg)) {
        if (!isApp(pkg)) return [];
        return hasIn('') ? [] : [{ file: 'package.json', line: 1, detail: 'No error boundary was found.' }];
      }
      // No React app at the root: each React app in a sub-folder (frontend/, apps/web/) is checked on its own.
      return subPackages(files)
        .filter((p) => isApp(p.json) && !hasIn(p.dir))
        .map((p) => ({ file: p.path, line: 1, detail: `No error boundary was found in ${p.dir}/.` }));
    },
  },
  {
    id: 'no-error-tracking',
    severity: 3,
    title: 'You will hear about errors from your users',
    forecast: 'Your app fails for a week before someone is annoyed enough to email you.',
    fix: 'Add an error tracker such as Sentry on both the client and the server.',
    run({ deps, files, paths }) {
      // The root and every app in a sub-folder count together: a tracker in apps/web covers the project.
      const subs = subPackages(files);
      const names = [...Object.keys(deps), ...subs.flatMap((p) => depNames(p.json))];
      if (!names.some((d) => WEB_FRAMEWORK.test(d))) return [];
      const trackers = /sentry|bugsnag|rollbar|highlight|logrocket|datadog|posthog|newrelic|honeybadger|appsignal|elastic-apm|applicationinsights|toucan|raygun|faro|openreplay/i;
      const cdnScript = files.some((f) => /\.html$/i.test(f.path) && /sentry-cdn\.com|browser\.sentry|js\.sentry/.test(f.text));
      const has = names.some((d) => trackers.test(d)) || cdnScript;
      if (has) return [];
      const where = paths.includes('package.json') || !subs.length ? 'package.json' : (subs.find((p) => depNames(p.json).some((d) => WEB_FRAMEWORK.test(d))) ?? subs[0]).path;
      return [{ file: where, line: 1, detail: 'No error tracking package was found.' }];
    },
  },
  {
    id: 'no-tests',
    severity: 3,
    title: 'Nothing checks that a change did not break login',
    forecast: 'A small fix goes live on Friday and signup is broken until Monday.',
    fix: 'Add one test for each money path: sign up, log in, and pay. Run them on every pull request.',
    run({ paths, pkg, files }) {
      // With no package.json at the root, the apps in sub-folders (apps/api/, frontend/) stand in for it.
      const root = paths.includes('package.json');
      const subs = root ? [] : subPackages(files);
      if (!root && !subs.length) return [];
      const where = root ? 'package.json' : subs[0].path;
      // Test files, not folders: a tests/ folder holding only a README, or e2e/ holding only a config, tests nothing.
      const named = /\.(test|spec|tests|cy)\.[a-z]+$|_test\.(py|ts|js|go|rs)$|(^|\/)test_[^/]*\.py$|(^|\/)tests?\.(c|m)?(j|t)s$/i;
      const inTestDir = /(^|\/)(tests?|e2e|__tests__|cypress)\/(?:.*\/)?[^/]+\.((c|m)?(j|t)sx?|py|rs|go)$/i;
      const tests = paths.filter((p) => !/(^|\/)node_modules\//.test(p) && !/\.config\.[a-z]+$/i.test(p) && (named.test(p) || inTestDir.test(p)));
      // "echo ok", "exit 0", "true" or a lint step pass without testing anything.
      const isNoop = (s) => !s || /no test specified|^(?:echo\b|exit\s+0\b|true$|:$)|^(?:npm|pnpm|yarn|bun)(?:\s+run)?\s+lint\b|^eslint\b/.test(s);
      const live = (root ? [pkg?.scripts?.test] : subs.map((p) => p.json?.scripts?.test)).map((s) => (s ?? '').trim()).filter((s) => !isNoop(s));
      const noop = live.length === 0;
      // vitest and jest find test files by name, so with none they test nothing.
      const needsFiles = !noop && live.every((s) => /\b(?:vitest|jest)\b/.test(s));
      if (!tests.length) {
        if (!noop && !needsFiles) return [];
        return [{ file: where, line: 1, detail: noop ? 'No test files or test script were found.' : 'The test script runs a test runner, but there are no test files.' }];
      }
      // Every test skipped or left as a todo is the same as no test. Only JavaScript tests are read for this.
      if (tests.some((p) => !/\.(c|m)?(j|t)sx?$/.test(p))) return [];
      const loaded = files.filter((f) => tests.includes(f.path));
      // expect(true).toBe(true) is the placeholder some app builders add; it tests nothing.
      const trivial = /expect\(\s*(?:true|false|1|0)\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual|toBeTruthy|toBeFalsy)\(\s*(?:true|false|1|0)?\s*\)/;
      // Only a file whose sole assertions are trivial counts as a placeholder; a test with no assertion at all is left alone.
      const placeholder = (t) => trivial.test(t) && !/\bexpect\s*\(|\bassert\b|\.should\b|\brender\(|\bmount\(|\bpage\.|\brequest\(|\bfetch\(/.test(t.replace(new RegExp(trivial.source, 'g'), ''));
      const active = (t) => {
        const live = t.replace(/\b(?:it|test|describe)\.(?:skip|todo)\s*\(/g, '');
        return /\b(?:it|test)\s*\(/.test(live) && !placeholder(live);
      };
      if (loaded.length === tests.length && loaded.every((f) => !active(f.text))) {
        return [{ file: loaded[0].path, line: 1, detail: 'Every test is skipped, marked todo, or only checks that true is true.' }];
      }
      return [];
    },
  },
  {
    id: 'no-lockfile',
    severity: 3,
    title: 'Your deploys are not repeatable',
    forecast: 'A dependency updates itself on the next deploy and production breaks with no code change.',
    fix: 'Commit your lockfile: package-lock.json, pnpm-lock.yaml, yarn.lock or bun.lockb.',
    run({ paths, pkg }) {
      if (!paths.includes('package.json')) return [];
      const lockfile = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|deno\.lock)$/;
      // A root package.json with its own dependencies needs its own lockfile, not just one in a subfolder.
      const rootDeps = Object.keys(pkg?.dependencies ?? {}).length > 0;
      const has = rootDeps ? paths.some((p) => !p.includes('/') && lockfile.test(p)) : paths.some((p) => lockfile.test(p));
      return has ? [] : [{ file: 'package.json', line: 1, detail: 'No lockfile was found.' }];
    },
  },
];

const RULES_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r]));


export { RULES, RULES_BY_ID, CODE, SERVER_PATH, NOT_SHIPPED, findAll };

// Same rules as src/scan.js: which folders are skipped, which files are read, and how big a file may be.
export const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.output', '.vercel', '.turbo', 'coverage', 'vendor', '.venv', '__pycache__', '.cache']);
export const TEXT = /\.(c|m)?(j|t)sx?$|\.vue$|\.svelte$|\.astro$|\.py$|\.sql$|\.json$|\.ya?ml$|\.toml$|\.html$|\.md$|\.txt$|\.sh$|\.rules$|\.tf$|(^|\/)\.env(\.[a-z]+)?$/i;
export const MAX_BYTES = 1_000_000;

export const skipped = (path) => path.split('/').some((part) => SKIP_DIRS.has(part));
export const wantsText = (path, size) => TEXT.test(path) && !(size > MAX_BYTES);

// Outside a git repo, a .env file counts as committed unless .gitignore covers it. Same test as the CLI.
export const ignoresEnv = (gitignore) => String(gitignore || '').split('\n').some((l) => /^\s*\/?\.env\*?\s*$|^\s*\*\.env\s*$/.test(l));

// Builds the context every check reads from.
// entries: [{ path, size, text() }] where text() returns the file's text (a string or a promise of one).
// Paths are posix, relative to the project root. Files in skipped folders are dropped, binary and oversized files are listed but not read.
export async function contextFromEntries(entries) {
  const kept = entries.filter((e) => !skipped(e.path));
  const paths = kept.map((e) => e.path);
  const files = [];
  for (const e of kept) {
    if (!wantsText(e.path, e.size)) continue;
    try {
      const text = await e.text();
      if (typeof text === 'string') files.push({ path: e.path, text });
    } catch {
      // A file that cannot be read is not a finding.
    }
  }
  const gitignore = kept.find((e) => e.path === '.gitignore');
  let ignore = false;
  if (gitignore) {
    try { ignore = ignoresEnv(await gitignore.text()); } catch { ignore = false; }
  }
  const tracked = ignore ? paths.filter((p) => !/(^|\/)\.env/.test(p)) : paths;
  return { paths, tracked, files };
}

// The pure engine: the same signature as src/engine.js. Everything after files, tracked and paths is derived when missing.
export function scanFiles({ files, tracked, paths, deps, pkg, sql, usesSupabase, extraRules = [] }) {
  const started = performance.now();
  paths = paths || files.map((f) => f.path);
  tracked = tracked || paths;
  if (pkg === undefined) {
    pkg = null;
    const pkgFile = files.find((f) => f.path === 'package.json');
    if (pkgFile) {
      try { pkg = JSON.parse(pkgFile.text); } catch { pkg = null; }
    }
  }
  deps = deps || { ...pkg?.dependencies, ...pkg?.devDependencies };
  sql = sql || files.filter((f) => /\.sql$/i.test(f.path));
  if (usesSupabase === undefined) {
    usesSupabase = Object.keys(deps).some((d) => d.startsWith('@supabase/')) || paths.some((p) => /(^|\/)supabase\/(migrations|config\.toml)/.test(p));
  }
  const ctx = { paths, tracked, files, sql, pkg, deps, usesSupabase };
  const rules = [...RULES, ...extraRules];
  const findings = rules.flatMap((rule) =>
    rule.run(ctx).map((hit) => ({
      id: rule.id,
      severity: rule.severity,
      title: rule.title,
      forecast: rule.forecast,
      fix: rule.fix,
      file: hit.file,
      line: hit.line,
      detail: hit.detail,
    })),
  ).sort((a, b) => a.severity - b.severity || a.file.localeCompare(b.file) || a.line - b.line);
  const counts = { sev1: 0, sev2: 0, sev3: 0 };
  for (const f of findings) counts[`sev${f.severity}`] += 1;
  return { filesRead: files.length, checksRun: rules.length, ms: Math.round(performance.now() - started), counts, findings };
}

export function verdict(result, { strict = false } = {}) {
  const { sev1, sev2, sev3 } = result.counts;
  const blocked = sev1 + sev2 + (strict ? sev3 : 0) > 0;
  return { go: !blocked, label: blocked ? 'NO-GO' : 'GO', exitCode: blocked ? 1 : 0 };
}

// The same text as `npx sigship --prompt` (toPrompt in src/report.js).
export function toPrompt(result, { strict = false } = {}) {
  const blocking = result.findings.filter((f) => f.severity <= (strict ? 3 : 2));
  if (!blocking.length) return 'SIGSHIP found nothing blocking. Nothing to fix.';
  const items = blocking.map((f, i) => `${i + 1}. [SEV-${f.severity}] ${f.title}\n   Where: ${f.file}:${f.line}\n   Fix: ${f.fix}`);
  return [
    'Fix these production problems in order. Change only what each fix needs.',
    'After the fixes, run `npx sigship` again and keep going until it exits 0.',
    'If a fix needs a key rotated or a dashboard changed, stop and tell me what to do.',
    '',
    ...items,
  ].join('\n');
}
