# Changelog

All notable changes to SIGSHIP are listed here. Versions follow [Semantic Versioning](https://semver.org).

## 0.5.3 — 2026-11-29

Apps in sub-folders, such as `frontend/` and `backend/` or `apps/web` and `apps/api`, now get the three project checks. Found by hand-labelling the real-repository benchmark, where two of the 19 dev repositories were missed this way.

### Changed
- Error boundary: when there is no React app at the root, each React app in a sub-folder is checked on its own and reported at its own `package.json`. A component library with React only as a peer is still skipped.
- Error tracking: the root and every sub-folder `package.json` are read together, so a tracker installed in `apps/web` counts for the project, and a project with no `package.json` at the root is checked too.
- Tests: with no `package.json` at the root, the test scripts of the sub-folder packages decide whether a test script runs anything.

## 0.5.2 — 2026-11-29

Fixes from hand-labelling every finding in the 19 dev repositories of the real-repository benchmark. Details and the labelled precision in `bench/FINDINGS.md`.

### Changed
- Database policies: a write policy granted only to `"service_role"` or `"supabase_admin"`, quoted the way `supabase db dump` writes it, is no longer reported. Before, only the unquoted name was recognised.
- Admin access in the browser: an admin flag the browser sets to a constant, such as `localStorage.setItem('adminToken', 'admin-authenticated')`, or compares with one, is now reported. An admin token from the server kept in localStorage is not.
- AI routes with no rate limit: a limiter counts only where it can limit the route: the route file, the files it imports, the files that import it, middleware, server entry files, and files that register a global guard. Before, the words "rate limit" in an unrelated error message, or a `429` from an upstream service, anywhere in the project switched the check off. A Supabase `_shared` folder is no longer treated as a route.
- Tests: a test file whose only assertion is `expect(true).toBe(true)`, the placeholder some app builders add, no longer counts as a test.
- Unsanitised HTML: HTML from a function defined in the same file counts as escaped when that file escapes `<` itself.
- Secrets in logs: a push notification or device token is not reported as a secret.
- `node bench/real.js --score` also prints precision per finding and for all checks together, and a label can say how many of a check's findings in a repository are right.

## 0.5.1 — 2026-11-29

Fixes from scanning 29 public AI-built repositories with 0.5.0, at the same commits as the 0.3.2 scan. Details in `bench/FINDINGS.md`.

### Changed
- AI key in the browser: a page where each visitor types their own API key into a field (bring your own key) is no longer reported, as long as the file holds no key of yours: no environment variable, no literal key, no imported key constant. A key read only from localStorage is still reported, because nothing shows who put it there.
- Unsanitised HTML: HTML from a function imported from a project file that escapes `<` itself, such as a small markdown renderer, counts as escaped. A variable named for SVG markup counts as the app's own drawing. CSS written into a `<style>` element is not HTML.
- `node bench/real.js --pin` scans each public repository at the commit recorded in the last results, so two versions are compared on the same code.

## 0.5.0 — 2026-11-28

An accuracy pass over all 17 checks, from the misses and false alarms listed in `bench/FINDINGS.md`. On the 704 planted benchmark cases, overall precision goes from 82.5% to 99.4% and recall from 78.8% to 100%. Those cases guided the changes, so expect lower figures on code nobody has looked at; the two false alarms left are explained in `bench/FINDINGS.md`. A project that got GO on 0.4.1 can get NO-GO on 0.5.0 when a check now sees a problem it used to miss.

### Changed
- Comments no longer count. A commented-out table, policy or `v-html`, or the words `rate limiting` or `sanitize` in a TODO, no longer set off a check or switch one off. Strings, URLs and line numbers are kept. Keys are still found in comments.
- Secrets in code: also finds Stripe webhook signing secrets (`whsec_`), Slack tokens, Supabase secret keys (`sb_secret_`) and, in server files, Google API keys. Placeholders such as `sk-xxxx…`, `your-key-here` and AWS's documented `…EXAMPLE` ids are skipped.
- `.env` committed: an empty value followed by another line is no longer read as a key. Skips `${OTHER}` references, `file:` and localhost URLs, numbers and setting names such as `_TTL` or `_HEADER`. Finds passwords in connection strings such as `postgres://user:pass@…`. A `.env.test` or `.env.ci` with only dummy values is skipped. Outside git, `.env.*` in `.gitignore` no longer counts as ignoring `.env`.
- AI key in the browser: finds `dangerouslyAllowBrowser` set to anything but `false`, the `anthropic-dangerous-direct-browser-access` header, and a direct `fetch` to OpenAI or Anthropic with a `VITE_`/`NEXT_PUBLIC_` key, in components and `.html` files.
- Row-level security: the last enable or disable of each table wins, in migration order. Finds `using (1 = 1)` and policies written in JavaScript migrations.
- Stripe webhooks: needs a request body in the file, so types, scripts and components no longer fire. Finds a verification error that is caught and the event parsed anyway. A verifying helper imported from another file counts.
- SQL built from strings: finds `sql.unsafe`, `+` concatenation, `LIKE '%${…}'`, values taken from `req.params`, `req.query` or `req.body`, and Python f-strings and `%` formatting. `req.user` and session values are not user input.
- AI routes with no rate limit: a limiter only counts when it is imported or used in shipped code; a package in `package.json` alone no longer switches the check off. Finds Vercel AI SDK calls (`streamText`, `generateText` and the like), Express, Hono and Fastify entry files such as `src/server.ts`, and a route that imports a helper making the AI call. Next.js middleware, Arcjet, NestJS Throttler, quotas and `429` responses count as limits.
- Role in the browser: finds `sessionStorage`, bracket access, a role inside a stored user object, and `Cookies.get('role')`.
- Unsanitised HTML: finds Vue `v-html`, Svelte `{@html}`, `innerHTML =` and `insertAdjacentHTML`. A sanitiser must be applied to the value or imported, not just named somewhere in the file. Constants, plain strings, `JSON.stringify`, highlighters and server-rendered HTML are skipped.
- Wildcard CORS: finds `cors()` with no options, `origin: true`, a reflected request origin, Flask and FastAPI settings, `next.config.js` headers, and `vercel.json`, `netlify.toml` and `_headers`. The header on a browser `fetch` and an origin checked against an allowlist are skipped.
- Secrets in logs: covers `console.error`, `console.warn`, pino/winston-style loggers and Python `print`. Reads `access_token`, `stripeSecretKey` and similar names. Finds a logged `process.env`, and `req.body` in a file that handles passwords. Skips `token.length`, masked or hashed values, `hasPassword`-style flags and prose in template strings.
- Error boundary: a library with React only as a peer dependency is skipped. Next.js `error.tsx` and `pages/_error`, and React Router `errorElement`, count.
- Error tracking: also accepts New Relic, Honeybadger, AppSignal, Elastic APM, Application Insights, toucan-js, Raygun, Grafana Faro, OpenReplay and a Sentry script tag.
- Tests: a `test` script must run something; `echo`, `exit 0`, `true` and a lint command don't count. Test files are counted instead of folders, including Cypress, Deno, Python, Go and Rust layouts. A project whose JavaScript tests are all `.skip` or `.todo` is reported.
- Lockfile: accepts `npm-shrinkwrap.json` and `deno.lock`. A root `package.json` with dependencies needs a lockfile at the root.

## 0.4.1 — 2026-11-28

### Changed
- Pro licence: with `SIGSHIP_KEY` set, the key is checked on every run, so the Pro checks stop on the first run after a subscription ends. When the SIGSHIP server can't be reached, your last Pro pack download stands in only if it is less than 3 days old; an older one is deleted and the free checks run. Before, a download was reused for up to a day, and for ever while offline.
- SIGSHIP Cloud: when Cloud declines to record a run, the CLI prints one line saying why, either that your sign-in has ended (run `npx sigship login`) or that the run needs a trial or a plan. The check itself is never failed, and the MCP server stays silent.
- `npx sigship ui`: layout fixes. Long titles and paths wrap, the verdict scales with its card, the flags keep one row, and the header fits on a phone.

## 0.4.0 — 2026-11-10

### Added
- MCP 0.4: `path` is optional and defaults to the folder the server was started in. `sigship_check` returns structured content with a schema: the verdict, counts, accepted risks, findings grouped by check with up to 10 places each and a count of the rest, `since` (fixed, left, new compared with the last run of the same folder, kept in a small file in the cache folder), and a fix brief worded for the connected client. New tool `sigship_badge` for the badge code after a GO, and the `launch-check` prompt. `sigship_explain` is unchanged. No tool accepts a risk.
- `npx sigship badge <site>`: prints the Self-checked badge code for a site with no account and no network call. With `SIGSHIP_KEY`, registers the site for the Deep self-check badge.
- `npx sigship login` and `npx sigship logout`: sign in to SIGSHIP Cloud with a short code approved in the browser. The token is saved in the cache folder, readable by you only. While signed in, each check reports its verdict, counts, version, date, a repo fingerprint and the folder's name, never code, after the check and without ever failing it. `SIGSHIP_NO_REPORT=1` turns it off.
- A GO in the terminal, Markdown and MCP outputs now ends with `Show it with: npx sigship badge <site>`.
- `--online`: the one free check that uses the network, and only when you ask. It sends the name and version of every package in `package.json` and your lockfile to OSV (`api.osv.dev/v1/querybatch`), nothing else, and reports a package with a known vulnerability as SEV-2. If OSV can't be reached, the scan runs without it and says so.
- Accepted risks: `sigship-accept.json` in the checked folder, a list of `{ rule, file?, reason, expires }`. A matching finding is listed as an accepted risk and does not count for the verdict, which reads `GO with 1 accepted risk` in the terminal, JSON, Markdown, SARIF and HTML outputs. Expired or malformed entries are ignored with a warning. There is no flag or command that accepts a risk.
- `--sarif`: SARIF 2.1.0 output with one rule per check and a stable fingerprint per result, for GitHub code scanning.
- `--tool lovable|cursor|bolt|claude|replit|windsurf`: words the fix prompt for one tool. Without it the prompt is unchanged.
- `npx sigship history [folder]`: finds secrets committed in the past, even ones a later commit removed, with the commit and file and never the value. Reads up to 5,000 commits or 50 MB of `git log -p`.
- `npx sigship init --hook`: a pre-commit hook (`.git/hooks/pre-commit`, or a line in `.husky/pre-commit`) that runs only the secret checks on the staged files and blocks a commit that adds one. `npx sigship hook` is what it runs.
- `init` adds the definition of done to `CLAUDE.md` too, when that file exists.
- `--report --brand "Name" --logo file.png`: the client report with your name and logo instead of SIGSHIP's. The logo is inlined, so the page still loads nothing from the network.
- Pack format v2 for the Pro pack: `projectLacks` (a pattern that must appear somewhere in the project), `policy` checks (`policyFor`, `policyWhere`) that read `create policy` blocks in SQL, and `dep` checks (`depMatch`, `depBelow`) that compare dependency versions against `package.json` and the lockfile. Every v1 field still works.

### Changed
- The checks now run in `src/engine.js`, which takes files already in memory and imports nothing from the file system or the network. `src/scan.js` only loads a folder from disk and calls it. Output is unchanged.
- The scanner reads `yarn.lock` and `pnpm-lock.yaml` for pinned versions.

## 0.3.2 — 2026-11-09

### Changed
- `npx sigship ui`: the dashboard has the new Night Harbour look, with Plain and Dev wording and a Night and Day switch. It still runs only on your computer and shows findings, never your files.

## 0.3.1 — 2026-11-07

### Changed
- Requires Node.js 22 or later. Node.js 20 reached end of life in April 2026. CI tests Node.js 22 and 24.
- A new README, plus a security policy, contribution guide and issue templates.
- Package details for npm: author, keywords and the changelog in the package.

## 0.3.0 — 2026-11-07

### Added
- `npx sigship ui [folder]`: a local dashboard in the browser with the verdict, every finding, a button to copy the fix prompt, re-run, and a box to check another folder. It listens on `127.0.0.1` only, needs the private link it prints, and serves findings, never file contents.
- `--no-open`, to print the dashboard link without opening a browser.

## 0.2.0 — 2026-11-07

### Added
- Licence key support with `SIGSHIP_KEY`, which adds the Pro pack of extra checks. Without a key, SIGSHIP still makes no network calls.
- `--report`, which writes `sigship-report.html`, a self-contained report to send to a client. Needs a licence key.
- `--markdown`, for pull request comments.
- `npx sigship init --pro`, which adds a pull request check that comments its result and a nightly check with an optional Slack alert.
- The MCP server loads the Pro pack when a key is set.
- The scanner now reads Firebase `.rules` and Terraform `.tf` files.

### Changed
- The Pro pack is data only: patterns and messages. SIGSHIP never runs code from it and rejects a pack it can't validate.
- A network problem never fails a scan: SIGSHIP falls back to its cached Pro pack, then to the free checks.

## 0.1.1 — 2026-11-06

### Changed
- Package details for npm and the MCP Registry.

## 0.1.0 — 2026-11-06

### Added
- First release: 17 checks for how AI-built apps fail, the command line tool with terminal, JSON and fix-prompt output, the pull request check (`npx sigship init`) and the MCP server.
