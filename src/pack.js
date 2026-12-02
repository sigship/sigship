// Turns a Pro pack into checks. A pack is data only: patterns and messages.
// Nothing in a pack is ever run as code, so a bad or hostile pack can't do more than match text.
//
// Pack format v2. Every check has id, severity, title, forecast, fix and detail, plus one of:
//   match         a pattern, one finding per hit, in files selected by paths (default: code files).
//                 fileHas / fileLacks narrow to files that do or don't contain a pattern.
//   projectLacks  a pattern that must match somewhere in the selected files. One finding at
//                 package.json:1 (or the first selected file) when it matches nowhere.
//   policyFor / policyWhere   a "create policy" block in .sql files whose command is policyFor
//                 (select, insert, update, delete or all) and whose using / with check expression
//                 matches policyWhere. One finding per policy.
//   depMatch      a pattern on dependency names, with optional depBelow, a version: one finding per
//                 dependency that matches and, with depBelow, is installed below that version.
// Common to all: paths, depsLack (skip the check when a dependency matches), server, includeTests.
// sameAs (optional) names a free check that finds the same problem. When that free check is in this
// version of SIGSHIP and has a finding in a file, the pack check's findings in that file are dropped,
// so one problem is reported once. Older versions ignore the field.
//
// Pack format 3 (a check with "engine": 3; older copies of SIGSHIP never receive one):
//   fileClass     where the file runs: server, browser, edge (a Supabase edge function) or serverAction ('use server'),
//                 or a list of them. code: true matches on the code with comments blanked.
//   fileHas / fileLacks may be lists (all must match / none may). importsLack: fileLacks also covers the files a
//                 file imports. first: one finding per file. bind: a pattern with one group; each name it finds fills
//                 {NAME} in match and fileLacks, and {name} in the detail.
//   Patterns may hold {REQ} (a value the caller sent) and {BODY} (the whole request body).
//   block + inBlock  inBlock is looked for inside the braces that follow each block match ({ to } reads as { to: to }).
//   sql           'policy', 'table', 'function' or 'view', a question to the model of the SQL migrations:
//                   policy:   policyCommands, policyTable, policyRoles, policyRolesLack, policyExpr (on what the policy
//                             says for its command), policyAny (on using and with check), policyStrip, bucketPrivate,
//                             tableColumns, tableColumnsIfKnown
//                   table:    tableRls, tableColumns, ownerPolicy: columns users can still change through a policy
//                   function: fnHeader, fnHeaderLacks, fnBody, fnBodyLacks, fnCallable
//                   view:     viewBody, viewReadsRls (views with security_invoker on are left alone)
//   firebase: true   an allow statement in Firestore or Storage rules: firebasePath, firebasePathLacks, firebaseAllow,
//                 firebaseIf, firebaseIfLacks.
//   depFixed      with depMatch: { "15.3": "15.3.6", … }, the fixed version for each release line.
//   pathsHave     the check runs only when some path in the project matches.
//   A detail may name {table}, {columns}, {name}, {path}, {bucket}, {command} and {1} (the first group of fnBody or
//   inBlock).
import { CODE, NOT_SHIPPED, SERVER_PATH, RULES_BY_ID, balanced, codeOf, findAll, importedFiles } from './rules.js';
import {
  FILE_CLASSES, PACK_LEVEL, expandShorthand, fill, firebaseAllows, holed, inClass, policyBucket, policyExpr, sqlModel, unguardedColumns,
} from './pack-v3.js';

export { PACK_LEVEL };

const TEXT_FIELDS = ['id', 'title', 'forecast', 'fix', 'detail'];
const PATTERN_FIELDS = ['paths', 'depsLack', 'projectLacks', 'policyWhere', 'depMatch'];
// Format 3 patterns that are plain, one per field.
const V3_PATTERNS = ['pathsHave', 'block', 'policyTable', 'policyRoles', 'policyRolesLack', 'policyExpr', 'policyAny', 'tableColumns', 'ownerPolicy',
  'fnHeader', 'fnHeaderLacks', 'fnBody', 'fnBodyLacks', 'viewBody', 'firebasePath', 'firebasePathLacks', 'firebaseAllow', 'firebaseIf', 'firebaseIfLacks', 'bind'];
const SQL_KINDS = ['policy', 'table', 'function', 'view'];
const MAX_LIST = 8;
const POLICY_COMMANDS = ['select', 'insert', 'update', 'delete', 'all'];
const MAX_RULES = 200;
const MAX_PATTERN = 500;

function pattern(value, field, id) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.length > MAX_PATTERN) throw new Error(`Pro pack check ${id} has a bad ${field}.`);
  return new RegExp(value, 'i');
}

// A version as numbers, ignoring a range operator and any prerelease tag: "^1.2.3-beta" is [1, 2, 3].
export function parseVersion(value) {
  const m = String(value ?? '').match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  return m ? [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] : null;
}

// Negative when a is lower than b, zero when equal, positive when higher. Null when either is not a version.
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

// The version a lockfile pins for a package, from package-lock.json, pnpm-lock.yaml or yarn.lock.
export function lockedVersion(files, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const f of files) {
    if (/(^|\/)package-lock\.json$/.test(f.path)) {
      try {
        const lock = JSON.parse(f.text);
        const v = lock.packages?.[`node_modules/${name}`]?.version ?? lock.dependencies?.[name]?.version;
        if (v) return v;
      } catch {
        // An unreadable lockfile pins nothing.
      }
    } else if (/(^|\/)pnpm-lock\.yaml$/.test(f.path)) {
      const m = f.text.match(new RegExp(`^\\s+/?${escaped}@(\\d+\\.\\d+\\.\\d+)`, 'm')) ?? f.text.match(new RegExp(`^\\s+'?${escaped}'?:\\n\\s+(?:specifier: .*\\n\\s+)?version: (\\d+\\.\\d+\\.\\d+)`, 'm'));
      if (m) return m[1];
    } else if (/(^|\/)yarn\.lock$/.test(f.path)) {
      const m = f.text.match(new RegExp(`^"?${escaped}@[^\\n]*:\\n(?:\\s+[^\\n]*\\n)*?\\s+version:? "?(\\d+\\.\\d+\\.\\d+)`, 'm'));
      if (m) return m[1];
    }
  }
  return null;
}

const lineOfKey = (text, name) => {
  const index = text.search(new RegExp(`"${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*:`));
  return index < 0 ? 1 : text.slice(0, index).split('\n').length;
};

// The text inside the balanced parentheses that follow a keyword, or an empty string.
function groupAfter(stmt, keyword) {
  const m = stmt.match(keyword);
  if (!m) return '';
  let i = stmt.indexOf('(', m.index + m[0].length);
  if (i < 0) return '';
  let depth = 0;
  const start = i + 1;
  for (; i < stmt.length; i += 1) {
    if (stmt[i] === '(') depth += 1;
    else if (stmt[i] === ')' && (depth -= 1) === 0) return stmt.slice(start, i).trim();
  }
  return stmt.slice(start).trim();
}

// Every "create policy" statement in a .sql file: its command and the expressions it tests.
export function parsePolicies(file) {
  return findAll(file, /create\s+policy[\s\S]*?;/i).map((hit) => {
    const stmt = hit.match[0];
    const command = (stmt.match(/\bfor\s+(select|insert|update|delete|all)\b/i)?.[1] ?? 'all').toLowerCase();
    const name = stmt.match(/create\s+policy\s+("[^"]*"|\S+)/i)?.[1]?.replace(/"/g, '') ?? '';
    return { file: hit.file, line: hit.line, name, command, using: groupAfter(stmt, /\busing\b/i), check: groupAfter(stmt, /\bwith\s+check\b/i) };
  });
}

function compileRule(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Pro pack has a check that is not an object.');
  for (const field of TEXT_FIELDS) {
    if (typeof raw[field] !== 'string' || !raw[field].trim()) throw new Error(`Pro pack check ${raw.id ?? '?'} is missing ${field}.`);
  }
  if (!/^[a-z0-9-]{3,60}$/.test(raw.id)) throw new Error(`Pro pack check ${raw.id} has a bad id.`);
  if (RULES_BY_ID[raw.id]) throw new Error(`Pro pack check ${raw.id} clashes with a free check.`);
  if (![1, 2, 3].includes(raw.severity)) throw new Error(`Pro pack check ${raw.id} has a bad severity.`);

  const [paths, depsLack, projectLacks, policyWhere, depMatch] = PATTERN_FIELDS.map((f) => pattern(raw[f], f, raw.id));
  const v3 = Object.fromEntries(V3_PATTERNS.map((f) => [f, pattern(raw[f], f, raw.id)]));
  const flag = (f) => {
    if (raw[f] !== undefined && typeof raw[f] !== 'boolean') throw new Error(`Pro pack check ${raw.id} has a bad ${f}.`);
    return raw[f] === true;
  };
  const list = (f) => {
    const v = raw[f];
    if (v === undefined) return [];
    const items = Array.isArray(v) ? v : [v];
    if (!items.length || items.length > MAX_LIST) throw new Error(`Pro pack check ${raw.id} has a bad ${f}.`);
    return items.map((x) => holed(x, f, raw.id, MAX_PATTERN));
  };
  const serverOnly = flag('server');
  const includeTests = flag('includeTests');
  const onCode = flag('code');
  const importsLack = flag('importsLack');
  const firstOnly = flag('first');
  const fileHas = list('fileHas');
  const fileLacks = list('fileLacks');
  const match = holed(raw.match, 'match', raw.id, MAX_PATTERN);
  const inBlock = holed(raw.inBlock, 'inBlock', raw.id, MAX_PATTERN);
  const policyStrip = raw.policyStrip === undefined ? [] : list('policyStrip').map((h) => h.for());
  const classes = raw.fileClass === undefined ? [] : Array.isArray(raw.fileClass) ? raw.fileClass : [raw.fileClass];
  if (classes.some((c) => !FILE_CLASSES.includes(c))) throw new Error(`Pro pack check ${raw.id} has a bad fileClass.`);
  if (v3.bind && !/\((?!\?)/.test(raw.bind)) throw new Error(`Pro pack check ${raw.id} has a bind without a group.`);

  let policyFor = null;
  if (raw.policyFor !== undefined || policyWhere) {
    policyFor = raw.policyFor === undefined ? 'all' : raw.policyFor;
    if (!POLICY_COMMANDS.includes(policyFor)) throw new Error(`Pro pack check ${raw.id} has a bad policyFor.`);
  }
  const policyCommands = raw.policyCommands === undefined ? null : raw.policyCommands;
  if (policyCommands && (!Array.isArray(policyCommands) || !policyCommands.length || policyCommands.some((c) => !POLICY_COMMANDS.includes(c)))) throw new Error(`Pro pack check ${raw.id} has bad policyCommands.`);
  if (raw.sql !== undefined && !SQL_KINDS.includes(raw.sql)) throw new Error(`Pro pack check ${raw.id} has a bad sql.`);
  if (raw.firebase !== undefined && raw.firebase !== true) throw new Error(`Pro pack check ${raw.id} has a bad firebase.`);
  let sameAs = null;
  if (raw.sameAs !== undefined) {
    if (typeof raw.sameAs !== 'string' || !/^[a-z0-9-]{3,60}$/.test(raw.sameAs)) throw new Error(`Pro pack check ${raw.id} has a bad sameAs.`);
    // A free check this version doesn't have can't report the problem, so the pack check stays whole.
    if (RULES_BY_ID[raw.sameAs]) sameAs = raw.sameAs;
  }
  let depBelow = null;
  if (raw.depBelow !== undefined) {
    if (!depMatch) throw new Error(`Pro pack check ${raw.id} has depBelow without depMatch.`);
    if (typeof raw.depBelow !== 'string' || !parseVersion(raw.depBelow)) throw new Error(`Pro pack check ${raw.id} has a bad depBelow.`);
    depBelow = raw.depBelow;
  }
  let depFixed = null;
  if (raw.depFixed !== undefined) {
    const ok = depMatch && raw.depFixed && typeof raw.depFixed === 'object' && !Array.isArray(raw.depFixed)
      && Object.entries(raw.depFixed).every(([k, v]) => /^\d+\.\d+$/.test(k) && typeof v === 'string' && parseVersion(v));
    if (!ok) throw new Error(`Pro pack check ${raw.id} has a bad depFixed.`);
    depFixed = raw.depFixed;
  }
  const blockKind = v3.block && inBlock;
  if (v3.block && !inBlock) throw new Error(`Pro pack check ${raw.id} has a block without inBlock.`);
  const kinds = [match && !blockKind && 'match', blockKind && 'block', projectLacks && 'projectLacks', policyFor && 'policy', depMatch && 'dep', raw.sql && 'sql', raw.firebase && 'firebase'].filter(Boolean);
  if (kinds.length !== 1) throw new Error(`Pro pack check ${raw.id} needs exactly one of match, projectLacks, policyFor and depMatch.`);
  const kind = kinds[0];
  if (kind === 'sql' && raw.sql === 'table' && !(v3.tableColumns && v3.ownerPolicy)) throw new Error(`Pro pack check ${raw.id} needs tableColumns and ownerPolicy.`);

  const textOf = (f) => (onCode ? codeOf(f) : f.text);
  const lacking = (f, text, vars) => fileLacks.some((p) => p.for(f, vars).test(text));
  const selected = (files, ctx) => {
    const byPath = importsLack ? new Map(files.map((f) => [f.path, f])) : null;
    return files
      .filter((f) => (paths ? paths.test(f.path) : kind === 'policy' ? /\.sql$/i.test(f.path) : CODE.test(f.path)))
      .filter((f) => includeTests || !NOT_SHIPPED.test(f.path))
      .filter((f) => !serverOnly || SERVER_PATH.test(f.path))
      .filter((f) => !classes.length || classes.some((c) => inClass(c, f, ctx)))
      .filter((f) => {
        const text = textOf(f);
        if (!fileHas.every((p) => p.for(f).test(text))) return false;
        // With bind, a fileLacks that names {NAME} is checked per name, in run.
        const lacks = fileLacks.filter((p) => !(v3.bind && p.holes));
        if (lacks.some((p) => p.for(f).test(text))) return false;
        if (importsLack && importedFiles(f, byPath).some((g) => lacks.some((p) => p.for(g).test(codeOf(g))))) return false;
        return true;
      });
  };
  const lineIn = (text, start, body, index) => text.slice(0, start).split('\n').length + body.slice(0, index).split('\n').length - 1;
  const at = (hit, vars = {}) => ({ file: hit.file, line: hit.line, detail: fill(raw.detail, vars) });

  const run = {
    match: (ctx) =>
      selected(ctx.files, ctx).flatMap((f) => {
        const text = textOf(f);
        if (!v3.bind) {
          const hits = findAll(f, match.for(f), text).map((h) => at(h));
          return firstOnly ? hits.slice(0, 1) : hits;
        }
        const names = [...new Set([...text.matchAll(new RegExp(v3.bind.source, 'gi'))].map((m) => m[1]).filter(Boolean))];
        const out = [];
        for (const name of names) {
          if (fileLacks.some((p) => p.holes && p.for(f, { name }).test(text))) continue;
          const hit = findAll(f, match.for(f, { name }), text)[0];
          if (hit) out.push(at(hit, { name }));
          if (firstOnly && out.length) break;
        }
        return out;
      }),

    block: (ctx) =>
      selected(ctx.files, ctx).flatMap((f) => {
        const text = codeOf(f);
        const out = [];
        for (const m of text.matchAll(new RegExp(v3.block.source, 'gi'))) {
          const b = balanced(text, m.index + m[0].length - 1);
          if (!b) continue;
          const body = expandShorthand(b.body);
          const hit = body.match(inBlock.for(f));
          if (hit) out.push({ file: f.path, line: lineIn(text, b.start, body, hit.index), detail: fill(raw.detail, { 1: hit[1] }) });
          if (firstOnly && out.length) break;
        }
        return out;
      }),

    projectLacks: (ctx) => {
      const chosen = selected(ctx.files, ctx);
      if (!chosen.length || chosen.some((f) => projectLacks.test(f.text))) return [];
      const where = ctx.files.find((f) => f.path === 'package.json') ?? chosen[0];
      return [{ file: where.path, line: 1, detail: raw.detail }];
    },

    policy: (ctx) =>
      selected(ctx.files, ctx)
        .flatMap(parsePolicies)
        .filter((p) => policyFor === 'all' || p.command === policyFor || p.command === 'all')
        .filter((p) => !policyWhere || policyWhere.test(p.using) || policyWhere.test(p.check))
        .map((p) => ({ file: p.file, line: p.line, detail: raw.detail })),

    dep: ({ files, deps }) => {
      const pkgFile = files.find((f) => f.path === 'package.json');
      return Object.entries(deps)
        .filter(([name]) => depMatch.test(name))
        .map(([name, range]) => ({ name, version: lockedVersion(files, name) ?? range }))
        .filter(({ version }) => !depBelow || compareVersions(version, depBelow) < 0)
        .filter(({ version }) => {
          if (!depFixed) return true;
          const v = parseVersion(version);
          const fixed = v && depFixed[`${v[0]}.${v[1]}`];
          return Boolean(fixed) && compareVersions(version, fixed) < 0;
        })
        .map(({ name, version }) => ({
          file: 'package.json',
          line: pkgFile ? lineOfKey(pkgFile.text, name) : 1,
          detail: `${raw.detail} (${name} ${String(version).replace(/^[\^~>=<\s]+/, '')})`,
        }));
    },

    sql: (ctx) => {
      const m = sqlModel(ctx);
      const columnsOf = (table, re) => [...(m.tables.get(table)?.columns ?? [])].filter((c) => re.test(c));
      if (raw.sql === 'policy') {
        return m.policies.filter((p) => {
          if (!includeTests && NOT_SHIPPED.test(p.file)) return false;
          if (policyCommands && !policyCommands.includes(p.command)) return false;
          if (v3.policyTable && !v3.policyTable.test(p.table)) return false;
          if (v3.policyRoles && !v3.policyRoles.test(p.roles)) return false;
          if (v3.policyRolesLack && v3.policyRolesLack.test(p.roles)) return false;
          if (v3.policyAny && !v3.policyAny.test(`${p.using} ${p.check}`)) return false;
          if (v3.policyExpr) {
            const expr = policyStrip.reduce((e, re) => e.replace(new RegExp(re.source, 'gi'), ''), policyExpr(p).replace(/\s+/g, ' ')).trim();
            if (!v3.policyExpr.test(expr)) return false;
          }
          if (flag('bucketPrivate') && m.buckets.get(policyBucket(p)) !== false) return false;
          if (v3.tableColumns) {
            const known = m.tables.has(p.table);
            if (!known && !flag('tableColumnsIfKnown')) return false;
            if (known && !columnsOf(p.table, v3.tableColumns).length) return false;
          }
          return true;
        }).map((p) => ({ file: p.file, line: p.line, detail: fill(raw.detail, { table: p.table, command: p.command, bucket: policyBucket(p) ?? '', columns: v3.tableColumns ? columnsOf(p.table, v3.tableColumns).join(', ') : '' }) }));
      }
      if (raw.sql === 'table') {
        const out = [];
        for (const [name] of m.tables) {
          if (flag('tableRls') && !m.rls.get(name)) continue;
          const cols = columnsOf(name, v3.tableColumns);
          if (!cols.length) continue;
          const { pols, open } = unguardedColumns(m, name, cols, v3.ownerPolicy);
          if (!open.length || (!includeTests && NOT_SHIPPED.test(pols[0].file))) continue;
          out.push({ file: pols[0].file, line: pols[0].line, detail: fill(raw.detail, { table: name, columns: open.join(', ') }) });
        }
        return out;
      }
      if (raw.sql === 'function') {
        const out = [];
        for (const [key, fn] of m.functions) {
          if (!includeTests && NOT_SHIPPED.test(fn.file)) continue;
          if (flag('fnCallable') && (fn.schema !== 'public' || m.revokedFns.has(key))) continue;
          if (v3.fnHeader && !v3.fnHeader.test(fn.header)) continue;
          if (v3.fnHeaderLacks && v3.fnHeaderLacks.test(fn.header)) continue;
          if (v3.fnBodyLacks && v3.fnBodyLacks.test(fn.body)) continue;
          const hit = v3.fnBody ? fn.body.match(v3.fnBody) : [''];
          if (!hit) continue;
          out.push({ file: fn.file, line: fn.line, detail: fill(raw.detail, { name: fn.name, 1: hit[1] ?? '' }) });
        }
        return out;
      }
      // view
      const out = [];
      for (const v of m.views) {
        if ((!includeTests && NOT_SHIPPED.test(v.file)) || v.schema !== 'public' || /security_invoker\s*=\s*(?:true|on)/i.test(v.opts)) continue;
        if (v3.viewBody && !v3.viewBody.test(v.body)) continue;
        let table = '';
        if (flag('viewReadsRls')) {
          table = [...v.body.matchAll(/\b(?:from|join)\s+([\w."]+)/gi)].map((x) => x[1].replace(/"/g, '').replace(/^public\./i, '').toLowerCase()).find((t) => m.rls.get(t)) ?? '';
          if (!table) continue;
        }
        out.push({ file: v.file, line: v.line, detail: fill(raw.detail, { name: v.name, table }) });
      }
      return out;
    },

    firebase: ({ files }) =>
      files
        .filter((f) => (includeTests || !NOT_SHIPPED.test(f.path)) && fileHas.every((p) => p.for(f).test(f.text)))
        .flatMap((f) => firebaseAllows(f)
          .filter((a) => (!v3.firebasePath || v3.firebasePath.test(a.path)) && (!v3.firebasePathLacks || !v3.firebasePathLacks.test(a.path)))
          .filter((a) => (!v3.firebaseAllow || v3.firebaseAllow.test(a.allow)) && (!v3.firebaseIf || v3.firebaseIf.test(a.cond)) && (!v3.firebaseIfLacks || !v3.firebaseIfLacks.test(a.cond)))
          .map((a) => ({ file: f.path, line: a.line, detail: fill(raw.detail, { path: a.path }) }))),
  }[kind];

  return {
    id: raw.id,
    severity: raw.severity,
    title: raw.title,
    forecast: raw.forecast,
    fix: raw.fix,
    pro: true,
    ...(sameAs ? { sameAs } : {}),
    run(ctx) {
      if (depsLack && Object.keys(ctx.deps).some((d) => depsLack.test(d))) return [];
      if (v3.pathsHave && !(ctx.paths ?? ctx.files.map((f) => f.path)).some((p) => v3.pathsHave.test(p))) return [];
      return run(ctx);
    },
  };
}

// level: the pack format this copy reads. A check that needs a later one is left out, never an error, so a pack
// can carry checks for newer copies of SIGSHIP.
export function compilePack(pack, { level = PACK_LEVEL } = {}) {
  if (!pack || !Array.isArray(pack.rules)) throw new Error('Pro pack has no checks.');
  if (pack.rules.length > MAX_RULES) throw new Error('Pro pack has too many checks.');
  for (const r of pack.rules) {
    if (r && r.engine !== undefined && (!Number.isInteger(r.engine) || r.engine < 2)) throw new Error(`Pro pack check ${r.id ?? '?'} has a bad engine.`);
  }
  const rules = pack.rules.filter((r) => !(r && r.engine > level)).map(compileRule);
  const ids = new Set(rules.map((r) => r.id));
  if (ids.size !== rules.length) throw new Error('Pro pack has two checks with the same id.');
  return rules;
}
