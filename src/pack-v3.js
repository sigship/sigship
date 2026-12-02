// Pack format 3: what a Pro pack check can ask for beyond one pattern at a time. Still data only: every part here is a
// general reader (a model of the SQL migrations, the Firebase rules, the request values in a file, where a file runs)
// and the pack supplies the patterns and the words. Nothing in a pack is run as code.
//
// A check that needs format 3 says "engine": 3. Older copies of SIGSHIP never receive it: they tell the server which
// format they read (from 0.7.0) or are treated as format 2.
import {
  CODE, NOT_SHIPPED, USE_SERVER, REQ_OBJ, balanced, codeOf, depsFinder, findAll, importedFiles, isBrowserFile, isEdgeFunction,
  isServerFile, requestNames, stripComments, tableName,
} from './rules.js';

export const PACK_LEVEL = 3;

const lineAt = (text, index) => text.slice(0, index).split('\n').length;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const shipped = (f) => !NOT_SHIPPED.test(f.path);
const once = (cache, key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

// ---------- Where a file runs ----------
export const FILE_CLASSES = ['server', 'browser', 'edge', 'serverAction'];
const finders = new WeakMap();
export function inClass(cls, f, ctx) {
  if (!CODE.test(f.path) || !shipped(f)) return false;
  const depsOf = once(finders, ctx.files, () => depsFinder(ctx.files, ctx.deps ?? {}));
  if (cls === 'server') return isServerFile(f, depsOf(f.path));
  if (cls === 'browser') return isBrowserFile(f, depsOf(f.path));
  if (cls === 'edge') return isEdgeFunction(f.path);
  if (cls === 'serverAction') return USE_SERVER.test(f.text);
  return false;
}

// ---------- Patterns with holes ----------
// A pack pattern may hold {REQ} (a value the caller sent: req.body.x, searchParams.get('q'), or a name that holds
// one), {BODY} (the whole request body, as one object) and {NAME} (a name found by the check's bind pattern).
const REQ_DIRECT = String.raw`${REQ_OBJ}\.(?:body|query|params|json\(|formData\()|\w*[sS]earchParams\.get\(`;
const reqCache = new WeakMap();
function reqHole(f) {
  return once(reqCache, f, () => {
    const names = [...requestNames(codeOf(f))].map(escape);
    const named = names.length ? `|(?<![\\w$.])(?:${names.join('|')})\\b` : '';
    return String.raw`(?:(?:String|decodeURIComponent)\(\s*)?(?:\.\.\.)?(?:${REQ_DIRECT}${named})`;
  });
}
const bodyCache = new WeakMap();
function bodyHole(f) {
  return once(bodyCache, f, () => {
    const whole = new Set();
    const assign = new RegExp(String.raw`(?:const|let|var)\s+(\w+)\s*(?::\s*[\w<>[\]|, ]+)?=\s*(?:await\s+)?(?:${REQ_OBJ}\.(?:json\(\s*\)|body\b(?![.\[]))|Object\.fromEntries\(\s*(?:await\s+)?\w*[fF]ormData)`, 'g');
    for (const m of codeOf(f).matchAll(assign)) whole.add(m[1]);
    const alts = [...whole].map((n) => String.raw`(?<![\w$.])${escape(n)}\b(?![.\[])`);
    return `(?:${[...alts, String.raw`req\.body\b(?![.\[])`, String.raw`await\s+(?:req|request)\.json\(\s*\)`].join('|')})`;
  });
}
const HOLES = /\{(REQ|BODY|NAME)\}/g;

// A compiled pack pattern: test(f, vars) and all(f, text, vars) fill the holes for the file at hand.
export function holed(source, field, id, max) {
  if (source === undefined) return null;
  if (typeof source !== 'string' || source.length > max) throw new Error(`Pro pack check ${id} has a bad ${field}.`);
  // Checked once with every hole filled, so a broken pattern fails when the pack loads, not mid-scan.
  new RegExp(source.replace(HOLES, '(?:x)'), 'i');
  if (!HOLES.test(source)) {
    const re = new RegExp(source, 'i');
    return { plain: re, holes: false, for: () => re };
  }
  HOLES.lastIndex = 0;
  const cache = new Map();
  return {
    holes: true,
    for(f, vars = {}) {
      const filled = source.replace(HOLES, (_, h) => (h === 'REQ' ? reqHole(f) : h === 'BODY' ? bodyHole(f) : escape(vars.name ?? '\u0000')));
      return once(cache, filled, () => new RegExp(filled, 'i'));
    },
  };
}

// Writes {table}, {columns}, {name}, {path}, {bucket}, {command} and {1} into a detail.
export const DETAIL_HOLES = ['table', 'columns', 'name', 'path', 'bucket', 'command', '1'];
export const fill = (detail, vars) => detail.replace(/\{(table|columns|name|path|bucket|command|1)\}/g, (all, k) => (vars[k] === undefined ? all : String(vars[k])));

// { to, subject } becomes { to: to, subject: subject }, so a pattern on "to:" also reads the short form.
// No line breaks are added, so lines stay where they were.
export const expandShorthand = (body) => body.replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*)(?=[,}])/g, '$1$2: $2$3');

// ---------- Firebase rules ----------
// Every allow statement in a Firestore or Storage rules file, with the path of the match blocks around it (the
// /databases/{db}/documents and /b/{bucket}/o prefixes left out), its permissions and its condition.
const fbCache = new WeakMap();
export function firebaseAllows(f) {
  return once(fbCache, f, () => {
    if (!/\.rules$/i.test(f.path) || !/service\s+(?:cloud\.firestore|firebase\.storage)/.test(f.text)) return [];
    const text = stripComments(f.text, 'firestore.rules.js');
    const stack = [];
    const out = [];
    for (const m of text.matchAll(/match\s+(\/(?:[^\s{]|\{[^}\s]*\})*)\s*\{|\{|\}|allow\s+([a-z,\s]+?)\s*(?::\s*if\s+([^;]*))?;/gi)) {
      if (m[1] !== undefined) stack.push(m[1]);
      else if (m[0] === '{') stack.push(null);
      else if (m[0] === '}') stack.pop();
      else if (m[2]) {
        const full = stack.filter(Boolean).join('');
        const path = full.replace(/^\/databases\/\{\w+\}\/documents|^\/b\/\{\w+\}\/o/, '') || '/';
        out.push({ line: lineAt(text, m.index), path, allow: m[2].split(/[\s,]+/).filter(Boolean).join(','), cond: (m[3] ?? 'true').trim() });
      }
    }
    return out;
  });
}

// ---------- The SQL model ----------
// Tables (columns, row level security), policies, grants, triggers, functions, views and storage buckets, read from
// the .sql files in path order, so a later migration that drops or changes something wins.
const sqlCache = new WeakMap();
const tbl = (raw) => tableName(raw);
function columnsOf(body) {
  const cols = new Set();
  let depth = 0;
  let cur = '';
  const add = () => {
    const word = cur.trim().split(/\s+/)[0]?.replace(/"/g, '').toLowerCase();
    // Table constraints are not columns.
    if (word && !/^(constraint|primary|unique|foreign|check|exclude)$/.test(word)) cols.add(word);
    cur = '';
  };
  for (const ch of body) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) add();
    else cur += ch;
  }
  if (cur.trim()) add();
  return cols;
}

export function sqlModel(ctx) {
  return once(sqlCache, ctx.sql ?? ctx.files, () => {
    const files = (ctx.sql ?? ctx.files.filter((f) => /\.sql$/i.test(f.path))).filter(shipped).sort((a, b) => a.path.localeCompare(b.path));
    const m = { tables: new Map(), rls: new Map(), policies: [], grants: [], triggers: [], functions: new Map(), views: [], revokedFns: new Set(), buckets: new Map() };
    for (const f of files) {
      const text = codeOf(f);
      for (const x of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)\s*\(/gi)) {
        const b = balanced(text, x.index + x[0].length - 1, '(', ')');
        m.tables.set(tbl(x[1]), { columns: b ? columnsOf(b.body) : new Set(), file: f.path, line: lineAt(text, x.index) });
      }
      for (const x of text.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?("?\w+"?)/gi)) {
        m.tables.get(tbl(x[1]))?.columns.add(x[2].replace(/"/g, '').toLowerCase());
      }
      for (const x of text.matchAll(/drop\s+table\s+(?:if\s+exists\s+)?([\w."]+)/gi)) m.tables.delete(tbl(x[1]));
      for (const x of text.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+(enable|disable)\s+row\s+level\s+security/gi)) m.rls.set(tbl(x[1]), x[2].toLowerCase() === 'enable');
      for (const hit of findAll(f, /create\s+policy[\s\S]*?;/i, text)) {
        const stmt = hit.match[0];
        // The policy's name, in quotes, can hold any words, so it is skipped before reading the rest.
        const rest = stmt.replace(/^create\s+policy\s+(?:"[^"]*"|\S+)/i, '');
        const group = (kw) => {
          const k = rest.search(kw);
          if (k < 0) return '';
          const b = balanced(rest, k, '(', ')');
          return b ? b.body.trim() : '';
        };
        const command = (rest.match(/\bfor\s+(select|insert|update|delete|all)\b/i)?.[1] ?? 'all').toLowerCase();
        const roles = (rest.match(/\bto\s+([\w",\s]+?)(?=\s+(?:using|with)\b|\s*;)/i)?.[1] ?? 'public').replace(/"/g, '').replace(/\s+/g, '').toLowerCase();
        m.policies.push({ file: f.path, line: hit.line, table: tbl(rest.match(/\bon\s+([\w."]+)/i)?.[1] ?? ''), command, roles, using: group(/\busing\b/i), check: group(/\bwith\s+check\b/i) });
      }
      for (const x of text.matchAll(/(revoke|grant)\s+([\w\s,()]+?)\s+on\s+(?:table\s+)?([\w."]+)\s+(?:from|to)\s+([\w",\s]+)/gi)) {
        if (!/update|all/i.test(x[2]) || /^function\b/i.test(x[3])) continue;
        const cols = x[2].match(/update\s*\(([^)]*)\)/i)?.[1]?.split(',').map((c) => c.trim().replace(/"/g, '').toLowerCase()) ?? null;
        m.grants.push({ kind: x[1].toLowerCase(), table: tbl(x[3]), cols, roles: x[4].toLowerCase() });
      }
      for (const x of text.matchAll(/create\s+(?:or\s+replace\s+)?trigger\s+\w+\s+before\s+(?:insert\s+or\s+)?update[\s\S]*?\bon\s+([\w."]+)[\s\S]*?execute\s+(?:function|procedure)\s+([\w."]+)/gi)) m.triggers.push({ table: tbl(x[1]), fn: tbl(x[2]) });
      for (const hit of findAll(f, /create\s+(?:or\s+replace\s+)?function\s+([\w."]+)\s*\(([^)]*)\)([\s\S]*?)(\$\w*\$)([\s\S]*?)\4([^;]*);/i, text)) {
        const [, raw, , header, , body, tail] = hit.match;
        const name = raw.replace(/"/g, '');
        m.functions.set(tbl(raw), { name, schema: name.includes('.') ? name.split('.')[0].toLowerCase() : 'public', header: `${header} ${tail}`, body, file: f.path, line: hit.line });
      }
      for (const x of text.matchAll(/revoke\s+(?:all|execute)\s+on\s+function\s+([\w."]+)[\s\S]*?from\s+([^;]+);/gi)) if (/public|anon|authenticated/i.test(x[2])) m.revokedFns.add(tbl(x[1]));
      for (const hit of findAll(f, /create\s+(?:or\s+replace\s+)?view\s+([\w."]+)(\s+with\s*\(([^)]*)\))?\s+as\s+([\s\S]*?);/i, text)) {
        const name = hit.match[1].replace(/"/g, '');
        m.views.push({ name, schema: name.includes('.') ? name.split('.')[0].toLowerCase() : 'public', opts: hit.match[3] ?? '', body: hit.match[4], file: f.path, line: hit.line });
      }
      for (const x of text.matchAll(/alter\s+view\s+([\w."]+)\s+set\s*\(\s*security_invoker\s*=\s*(?:true|on)/gi)) {
        for (const v of m.views) if (tbl(v.name) === tbl(x[1])) v.opts += ' security_invoker=true';
      }
      for (const x of text.matchAll(/insert\s+into\s+storage\.buckets\s*\(([^)]*)\)\s*values\s*\(([^)]*)\)/gi)) {
        const cols = x[1].split(',').map((c) => c.trim().replace(/"/g, ''));
        const vals = x[2].split(',').map((v) => v.trim().replace(/'/g, ''));
        const at = cols.indexOf('id');
        m.buckets.set(vals[at < 0 ? 0 : at], cols.includes('public') ? /^true$/i.test(vals[cols.indexOf('public')]) : false);
      }
    }
    return m;
  });
}

// What a policy's expression says, for the command it covers: with check for insert, using for select and delete,
// and the with check (else using) for update and all.
export const policyExpr = (p) => (p.command === 'insert' ? p.check : p.command === 'select' || p.command === 'delete' ? p.using : p.check || p.using);
export const policyBucket = (p) => `${p.using} ${p.check}`.match(/bucket_id\s*=\s*'([^']+)'/)?.[1] ?? null;
const SERVICE_ROLES = /service_role|supabase_admin/;

// The columns of a table, matching a pattern, that a user can still change through an update policy matching owner:
// not kept out by a revoke and column grants, by a before-update trigger that names them, or by every such policy.
export function unguardedColumns(m, name, columns, owner) {
  const pols = m.policies.filter((p) => p.table === name && (p.command === 'update' || p.command === 'all') && owner.test(`${p.using} ${p.check}`) && !SERVICE_ROLES.test(p.roles));
  if (!pols.length) return { pols, open: [] };
  const word = (c) => new RegExp(`\\b${escape(c)}\\b`, 'i');
  const revoked = m.grants.some((g) => g.table === name && g.kind === 'revoke' && /authenticated|public/.test(g.roles));
  const allowed = m.grants.filter((g) => g.table === name && g.kind === 'grant' && g.cols).flatMap((g) => g.cols);
  const trigger = (c) => m.triggers.some((t) => t.table === name && word(c).test(m.functions.get(t.fn)?.body ?? ''));
  const open = columns.filter((c) => !(revoked && !allowed.includes(c)) && !trigger(c) && !pols.every((p) => word(c).test(p.check)));
  return { pols, open };
}
