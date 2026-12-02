import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compilePack, compareVersions, lockedVersion, parsePolicies } from '../src/pack.js';
import { scanFiles } from '../src/engine.js';

const base = { severity: 2, title: 'T', forecast: 'F', fix: 'X', detail: 'D' };
const rule = (extra) => compilePack({ rules: [{ id: 'test-rule', ...base, ...extra }] });
const run = (extra, files, more = {}) => scanFiles({ files, extraRules: rule(extra), ...more }).findings.filter((f) => f.id === 'test-rule');

describe('pack v2: projectLacks', () => {
  const files = [
    { path: 'package.json', text: '{"name":"x"}' },
    { path: 'src/api/a.ts', text: 'export const a = 1;\n' },
    { path: 'src/b.ts', text: 'helmet();\n' },
  ];
  it('fires once at package.json:1 when the pattern matches nowhere', () => {
    const hits = run({ projectLacks: 'helmet\\(', server: true }, files);
    assert.deepEqual(hits.map((h) => `${h.file}:${h.line}`), ['package.json:1']);
  });
  it('is quiet when any selected file matches', () => {
    assert.equal(run({ projectLacks: 'helmet\\(' }, files).length, 0);
  });
  it('points at the first selected file when there is no package.json', () => {
    const hits = run({ projectLacks: 'helmet\\(', paths: '\\.py$' }, [{ path: 'app/main.py', text: 'x = 1\n' }]);
    assert.deepEqual(hits.map((h) => `${h.file}:${h.line}`), ['app/main.py:1']);
  });
  it('is quiet when no file is selected', () => {
    assert.equal(run({ projectLacks: 'helmet\\(', paths: '\\.rb$' }, files).length, 0);
  });
  it('is skipped when depsLack names an installed package', () => {
    const withDep = [{ path: 'package.json', text: '{"dependencies":{"helmet":"7.0.0"}}' }, files[1]];
    assert.equal(run({ projectLacks: 'helmet\\(', depsLack: '^helmet$' }, withDep).length, 0);
  });
});

describe('pack v2: policy', () => {
  const sql = `create table public.t (id uuid);
create policy "open write" on public.t for update using (true) with check (true);
create policy "open read" on public.t for select using (true);
create policy "own" on public.t for delete using (auth.uid() = user_id);
create policy "all" on public.t using (is_admin());
`;
  const files = [{ path: 'supabase/migrations/1.sql', text: sql }];

  it('parses command and expressions', () => {
    const p = parsePolicies(files[0]);
    assert.deepEqual(p.map((x) => [x.command, x.using, x.check]), [
      ['update', 'true', 'true'],
      ['select', 'true', ''],
      ['delete', 'auth.uid() = user_id', ''],
      ['all', 'is_admin()', ''],
    ]);
    assert.equal(p[0].line, 2);
  });
  it('matches by command and expression', () => {
    assert.deepEqual(run({ policyFor: 'update', policyWhere: '^true$' }, files).map((h) => h.line), [2]);
    assert.deepEqual(run({ policyFor: 'select', policyWhere: '^true$' }, files).map((h) => h.line), [3]);
  });
  it('a policy for all counts for every command', () => {
    assert.deepEqual(run({ policyFor: 'delete', policyWhere: 'is_admin|auth\\.uid' }, files).map((h) => h.line), [4, 5]);
  });
  it('policyFor alone matches every policy of that command, including those for all', () => {
    assert.deepEqual(run({ policyFor: 'select' }, files).map((h) => h.line), [3, 5]);
  });
  it('skips test fixtures', () => {
    assert.equal(run({ policyFor: 'update', policyWhere: 'true' }, [{ path: 'test/fixture.sql', text: sql }]).length, 0);
  });
});

describe('pack v2: dep', () => {
  const pkg = { path: 'package.json', text: '{\n  "dependencies": {\n    "next": "^13.4.0",\n    "react": "^18.0.0"\n  }\n}' };
  it('fires for a matching dependency below the version, at its line in package.json', () => {
    const hits = run({ depMatch: '^next$', depBelow: '14.2.25' }, [pkg]);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].line, 3);
    assert.match(hits[0].detail, /next 13\.4\.0/);
  });
  it('prefers the lockfile version over the package.json range', () => {
    const lock = { path: 'package-lock.json', text: JSON.stringify({ packages: { 'node_modules/next': { version: '14.2.30' } } }) };
    assert.equal(run({ depMatch: '^next$', depBelow: '14.2.25' }, [pkg, lock]).length, 0);
    const yarn = { path: 'yarn.lock', text: '"next@^13.4.0":\n  version "13.5.1"\n  resolved "x"\n' };
    assert.equal(lockedVersion([yarn], 'next'), '13.5.1');
    const pnpm = { path: 'pnpm-lock.yaml', text: "packages:\n  /next@13.4.9:\n    resolution: {}\n" };
    assert.equal(lockedVersion([pnpm], 'next'), '13.4.9');
  });
  it('without depBelow, any matching dependency is a finding', () => {
    assert.equal(run({ depMatch: '^(next|react)$' }, [pkg]).length, 2);
  });
  it('compares versions numerically', () => {
    assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
    assert.ok(compareVersions('^2.0.0-beta.1', '2.0.0') === 0);
    assert.ok(compareVersions('0.9', '1') < 0);
    assert.equal(compareVersions('latest', '1.0.0'), null);
  });
});

describe('pack v2: validation', () => {
  const bad = (extra) => () => rule(extra);
  it('needs exactly one kind', () => {
    assert.throws(bad({}), /exactly one of/);
    assert.throws(bad({ match: 'a', projectLacks: 'b' }), /exactly one of/);
  });
  it('rejects a bad policyFor', () => assert.throws(bad({ policyFor: 'drop' }), /bad policyFor/));
  it('rejects depBelow without depMatch', () => assert.throws(bad({ match: 'a', depBelow: '1.0.0' }), /depBelow without depMatch/));
  it('rejects a depBelow that is not a version', () => assert.throws(bad({ depMatch: 'a', depBelow: 'soon' }), /bad depBelow/));
  it('rejects a bad projectLacks pattern', () => assert.throws(bad({ projectLacks: '(' }), /Invalid regular expression/));
  it('still accepts a v1 pack', () => assert.equal(rule({ match: 'TODO', paths: '\\.ts$', fileHas: 'x', fileLacks: 'y', depsLack: 'z', server: true, includeTests: true }).length, 1));
});

describe('pack v2: sameAs', () => {
  // The free Firebase check fires on this file; the pack check matches the same rule line.
  const open = { path: 'firestore.rules', text: 'service cloud.firestore {\n  match /{doc=**} { allow read, write: if true; }\n}\n' };
  const firebase = { match: 'allow\\s+read', paths: 'firestore\\.rules$', includeTests: true };
  const ids = (extra, files) => scanFiles({ files, extraRules: rule(extra) }).findings.map((f) => f.id);

  it('drops the pack finding in a file where the free check it names already reported', () => {
    const found = ids({ ...firebase, sameAs: 'firebase-open-rules' }, [open]);
    assert.ok(found.includes('firebase-open-rules'));
    assert.ok(!found.includes('test-rule'));
  });
  it('keeps the pack finding in a file the free check did not flag', () => {
    const other = { path: 'src/admin.ts', text: "const cfg = { serviceRoleKey: process.env.KEY };\n" };
    const found = ids({ match: 'serviceRoleKey\\s*:', sameAs: 'supabase-admin-in-browser' }, [other]);
    assert.deepEqual(found.filter((id) => id === 'test-rule'), ['test-rule']);
  });
  it('keeps every pack finding without sameAs, as before', () => {
    assert.ok(ids(firebase, [open]).includes('test-rule'));
  });
  it('keeps the pack check whole when this version has no free check by that name', () => {
    assert.equal(rule({ ...firebase, sameAs: 'a-check-from-the-future' })[0].sameAs, undefined);
    assert.ok(ids({ ...firebase, sameAs: 'a-check-from-the-future' }, [open]).includes('test-rule'));
  });
  it('rejects a sameAs that is not a check id', () => assert.throws(() => rule({ ...firebase, sameAs: 'Not An Id!' }), /bad sameAs/));
});

describe('pack v3: format 3', () => {
  const v3 = (extra) => compilePack({ rules: [{ id: 'test-rule', engine: 3, ...base, ...extra }] });
  const hits = (extra, files, more = {}) => scanFiles({ files, extraRules: v3(extra), ...more }).findings.filter((f) => f.id === 'test-rule');
  const at = (list) => list.map((h) => `${h.file}:${h.line}`);
  const NEXT = { path: 'package.json', text: '{"dependencies":{"next":"15.3.1","react":"19.0.0"}}' };
  const VITE = { path: 'package.json', text: '{"dependencies":{"react":"19.0.0"},"devDependencies":{"vite":"7.0.0"}}' };

  it('leaves out a check for a later format, and refuses a bad engine', () => {
    assert.equal(compilePack({ rules: [{ id: 'test-rule', engine: 4, ...base, someFutureKind: 'x' }] }).length, 0);
    assert.equal(compilePack({ rules: [{ id: 'test-rule', engine: 3, ...base, match: 'a' }] }, { level: 2 }).length, 0);
    assert.equal(v3({ match: 'a' }).length, 1);
    assert.throws(() => v3({ match: 'a', engine: 'three' }), /bad engine/);
    assert.throws(() => v3({ match: 'a', engine: 1 }), /bad engine/);
  });

  it('refuses bad format 3 fields', () => {
    assert.throws(() => v3({ match: 'a', fileClass: 'database' }), /bad fileClass/);
    assert.throws(() => v3({ match: 'a', first: 'yes' }), /bad first/);
    assert.throws(() => v3({ match: 'a', fileHas: [] }), /bad fileHas/);
    assert.throws(() => v3({ match: 'a', fileHas: Array(9).fill('x') }), /bad fileHas/);
    assert.throws(() => v3({ match: '({REQ}' }), /Invalid regular expression/);
    assert.throws(() => v3({ block: 'x\\(' }), /block without inBlock/);
    assert.throws(() => v3({ match: 'a', bind: 'no group' }), /bind without a group/);
    assert.throws(() => v3({ sql: 'index' }), /bad sql/);
    assert.throws(() => v3({ sql: 'table', tableColumns: 'a' }), /needs tableColumns and ownerPolicy/);
    assert.throws(() => v3({ sql: 'policy', policyCommands: ['drop'] }), /bad policyCommands/);
    assert.throws(() => v3({ firebase: 'yes' }), /bad firebase/);
    assert.throws(() => v3({ depMatch: '^next$', depFixed: { 15: '15.0.5' } }), /bad depFixed/);
    assert.throws(() => v3({ depFixed: { '15.0': '15.0.5' }, match: 'a' }), /bad depFixed/);
  });

  it('picks files by where they run', () => {
    const files = [
      VITE,
      { path: 'src/pages/Home.tsx', text: 'export const x = danger();\n' },
      { path: 'server/index.ts', text: "import express from 'express';\nconst app = express();\ndanger();\n" },
      { path: 'supabase/functions/hello/index.ts', text: 'Deno.serve(() => danger());\n' },
      { path: 'app/actions.ts', text: "'use server';\nexport async function save() { danger(); }\n" },
    ];
    assert.deepEqual(at(hits({ match: 'danger\\(', fileClass: 'browser' }, files)), ['src/pages/Home.tsx:1']);
    assert.deepEqual(at(hits({ match: 'danger\\(', fileClass: 'edge' }, files)), ['supabase/functions/hello/index.ts:1']);
    assert.deepEqual(at(hits({ match: 'danger\\(', fileClass: 'serverAction' }, files)), ['app/actions.ts:2']);
    assert.deepEqual(at(hits({ match: 'danger\\(', fileClass: ['edge', 'serverAction'] }, files)).sort(), ['app/actions.ts:2', 'supabase/functions/hello/index.ts:1']);
    assert.ok(at(hits({ match: 'danger\\(', fileClass: 'server' }, files)).includes('server/index.ts:3'));
  });

  it('matches on code without comments, needs every fileHas, and one finding per file with first', () => {
    const files = [{ path: 'api/a.ts', text: '// danger() in a comment\ndanger(); danger();\nexport const a = 1;\n' }];
    assert.deepEqual(at(hits({ match: 'danger\\(', code: true }, files)), ['api/a.ts:2', 'api/a.ts:2']);
    assert.equal(hits({ match: 'danger\\(' }, files).length, 3, 'without code, the comment counts');
    assert.equal(hits({ match: 'danger\\(', code: true, first: true }, files).length, 1);
    assert.equal(hits({ match: 'danger\\(', fileHas: ['export', 'const'] }, files).length, 3);
    assert.equal(hits({ match: 'danger\\(', fileHas: ['export', 'missing'] }, files).length, 0);
    assert.equal(hits({ match: 'danger\\(', fileLacks: ['missing', 'export'] }, files).length, 0);
  });

  it('follows imports for fileLacks with importsLack', () => {
    const files = [
      { path: 'api/a.ts', text: "import { guard } from './guard';\ndanger();\n" },
      { path: 'api/guard.ts', text: 'export const guard = () => checkCaller();\n' },
    ];
    assert.equal(hits({ match: 'danger\\(', fileLacks: 'checkCaller' }, files).length, 1);
    assert.equal(hits({ match: 'danger\\(', fileLacks: 'checkCaller', importsLack: true }, files).length, 0);
  });

  it('fills {REQ} with what the caller sent, and {BODY} with the whole body', () => {
    const route = { path: 'api/fetch.ts', text: "export async function POST(req) {\n  const { url } = await req.json();\n  const fixed = 'https://example.com';\n  await call(fixed);\n  await call(url);\n  await call(req.query.next);\n  await call(other.url);\n}\n" };
    assert.deepEqual(at(hits({ match: 'call\\(\\s*{REQ}', code: true }, [route])), ['api/fetch.ts:5', 'api/fetch.ts:6']);
    const save = { path: 'api/save.ts', text: "export async function POST(req) {\n  const body = await req.json();\n  await db.save(body.name);\n  await db.save(body);\n}\n" };
    assert.deepEqual(at(hits({ match: 'db\\.save\\(\\s*{BODY}\\s*\\)', code: true }, [save])), ['api/save.ts:4']);
  });

  it('binds names and checks each one on its own', () => {
    const files = [{ path: 'app/page.ts', text: "const a = pick('one');\nconst b = pick('two');\nif (b.ok()) {}\nsend(a);\nsend(b);\n" }];
    const rule = { bind: "(?:const)\\s+(\\w+)\\s*=\\s*pick\\(", match: 'send\\(\\s*{NAME}\\s*\\)', fileLacks: '{NAME}\\.ok\\(', detail: '{name} is sent.' };
    const found = hits(rule, files);
    assert.deepEqual(found.map((h) => [h.line, h.detail]), [[4, 'a is sent.']]);
  });

  it('reads inside the braces after a block match, with { to } read as { to: to }, at the right line', () => {
    const file = { path: 'api/mail.ts', text: "export async function POST(req) {\n  const { to, subject } = await req.json();\n  await mail.send({ from: 'me@example.com',\n    subject,\n    to,\n  });\n  await mail.send({ to: 'fixed@example.com' });\n}\n" };
    const found = hits({ block: 'mail\\.send\\(', inBlock: '\\b(to)\\s*:\\s*{REQ}', detail: '{1} comes from the request.' }, [file]);
    assert.deepEqual(found.map((h) => [h.line, h.detail]), [[5, 'to comes from the request.']]);
  });

  describe('the SQL model', () => {
    const sql = `create table public.profiles (id uuid primary key, email text, role text, bio text, constraint x unique (email));
alter table public.profiles enable row level security;
create policy "Own profile" on public.profiles for update using (auth.uid() = id);
create policy "Everyone reads" on public.profiles for select using (true);
create table public.notes (id uuid, body text);
create policy "Everyone reads notes" on public.notes for select using (true);
create table public.secrets (id uuid, role text);
alter table public.secrets enable row level security;
create policy "Own secret" on public.secrets for update using (auth.uid() = id);
revoke update on public.secrets from authenticated;
grant update (id) on public.secrets to authenticated;
create function public.bump(n int) returns void language plpgsql security definer as $$ begin update public.profiles set role = 'x'; end; $$;
create function public.careful() returns void language plpgsql security definer as $$ begin if auth.uid() is null then raise exception 'no'; end if; update public.profiles set bio = ''; end; $$;
create function private.inner() returns void language plpgsql security definer as $$ begin update public.profiles set bio = ''; end; $$;
create view public.directory as select email from public.profiles;
create view public.safe with (security_invoker = true) as select email from public.profiles;
insert into storage.buckets (id, public) values ('docs', false);
create policy "Read docs" on storage.objects for select using (bucket_id = 'docs');
create policy "Own docs" on storage.objects for delete using (bucket_id = 'docs' and auth.uid()::text = owner_id);
`;
    const files = [{ path: 'supabase/migrations/1.sql', text: sql }];

    it('finds policies by command, table, roles, expression and the table\'s columns', () => {
      const found = hits({ sql: 'policy', policyCommands: ['select'], policyExpr: '^\\(*\\s*true\\s*\\)*$', policyRoles: 'public', tableColumns: '^email$', detail: '{table}: {columns} ({command})' }, files);
      assert.deepEqual(found.map((h) => [h.line, h.detail]), [[4, 'profiles: email (select)']]);
      assert.equal(hits({ sql: 'policy', policyCommands: ['select'], policyRolesLack: 'public' }, files).length, 0);
      assert.equal(hits({ sql: 'policy', policyTable: '^notes$' }, files).length, 1);
    });
    it('strips what a storage policy may say, and knows which buckets are private', () => {
      const strip = ["bucket_id\\s*=\\s*'[^']+'", '\\band\\b|[()\\s]'];
      const bare = hits({ sql: 'policy', policyTable: '^storage\\.objects$', policyStrip: strip, policyExpr: '^$', detail: '{command} on {bucket}' }, files);
      assert.deepEqual(bare.map((h) => [h.line, h.detail]), [[18, 'select on docs']]);
      assert.equal(hits({ sql: 'policy', policyTable: '^storage\\.objects$', bucketPrivate: true }, files).length, 2);
    });
    it('finds columns users can still change, unless a revoke and column grants keep them out', () => {
      const found = hits({ sql: 'table', tableRls: true, tableColumns: '^(role|bio)$', ownerPolicy: 'auth\\.uid\\(\\)', detail: '{table}: {columns}' }, files);
      assert.deepEqual(found.map((h) => [h.line, h.detail]), [[3, 'profiles: role, bio']]);
    });
    it('finds callable functions by header and body, with the first group in the detail', () => {
      const found = hits({ sql: 'function', fnCallable: true, fnHeader: 'security\\s+definer', fnBody: 'update\\s+[\\w.]+\\s+set\\s+(\\w+)', fnBodyLacks: 'auth\\.uid', detail: '{name} sets {1}' }, files);
      assert.deepEqual(found.map((h) => h.detail), ['public.bump sets role']);
    });
    it('finds views without security_invoker that read a table with row level security', () => {
      const found = hits({ sql: 'view', viewReadsRls: true, detail: '{name} reads {table}' }, files);
      assert.deepEqual(found.map((h) => [h.line, h.detail]), [[15, 'public.directory reads profiles']]);
    });
    it('reads the migrations in order, so a dropped table is gone', () => {
      const later = { path: 'supabase/migrations/2.sql', text: 'drop table public.profiles;\n' };
      assert.equal(hits({ sql: 'table', tableColumns: '^role$', ownerPolicy: 'auth\\.uid' }, [...files, later]).length, 0);
    });
  });

  it('reads Firebase rules: path, permissions and condition', () => {
    const rules = { path: 'firestore.rules', text: "rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /posts/{id} {\n      allow read: if true;\n      allow write: if request.auth != null;\n    }\n    match /users/{uid} {\n      allow write: if request.auth.uid == uid;\n    }\n  }\n}\n" };
    const found = hits({ firebase: true, firebaseAllow: 'write', firebaseIf: 'request\\.auth\\s*!=\\s*null', detail: '{path}' }, [rules]);
    assert.deepEqual(found.map((h) => [h.line, h.detail]), [[6, '/posts/{id}']]);
    assert.equal(hits({ firebase: true, firebasePath: '/users/', firebaseIfLacks: 'uid' }, [rules]).length, 0);
    assert.equal(hits({ firebase: true, firebasePathLacks: 'users' }, [rules]).length, 2);
  });

  it('knows the fixed version of each release line, and runs only when a path is there', () => {
    const page = { path: 'app/page.tsx', text: 'export default function P() { return null; }\n' };
    const rule = { depMatch: '^next$', depFixed: { '15.3': '15.3.6', '16.0': '16.0.7' }, pathsHave: '(^|/)app/page\\.tsx$' };
    assert.equal(hits(rule, [NEXT, page]).length, 1);
    assert.equal(hits(rule, [NEXT]).length, 0, 'no app/ page');
    const fixed = { path: 'package.json', text: '{"dependencies":{"next":"15.3.6"}}' };
    const other = { path: 'package.json', text: '{"dependencies":{"next":"14.2.0"}}' };
    assert.equal(hits(rule, [fixed, page]).length, 0);
    assert.equal(hits(rule, [other, page]).length, 0, 'a line the map does not name');
  });
});
