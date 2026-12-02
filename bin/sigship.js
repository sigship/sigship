#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { scan, verdict } from '../src/scan.js';
import { ACCEPT_FILE, addFindings } from '../src/engine.js';
import { toHtml, toJson, toMarkdown, toPrompt, toSarif, toTerminal } from '../src/report.js';
import { RULES } from '../src/rules.js';
import { TOOLS } from '../src/prompts.js';
import { init } from '../src/init.js';
import { hasPro, loadPro } from '../src/pro.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const HELP = `sigship ${version}
The go/no-go check for AI-built apps. Runs on your machine. Sends nothing anywhere
unless you pass --online, set SIGSHIP_KEY or sign in, and then only what is listed below.

Usage
  npx sigship [folder]        Check a project. Exits 0 for GO, 1 for NO-GO.
  npx sigship init [folder]   Add the pull request check and the agent rule to
                              AGENTS.md and, when it exists, CLAUDE.md.
                              With --hook, add a pre-commit hook that blocks a
                              commit that adds a secret (staged files only, fast).
                              With --pro, the check comments on pull requests and
                              a nightly check runs too (Pro and Business).
  npx sigship history [folder]  Find secrets committed in the past, even if a later
                              commit removed them. Reads git log for up to 5,000
                              commits or 50 MB. Prints the commit and file, never
                              the value. Exits 1 when it finds one.
  npx sigship hook [folder]   What the pre-commit hook runs: the secret checks on
                              the staged files. Exits 1 when it finds one.
  npx sigship ui [folder]     Open the dashboard in your browser. It runs on this
                              computer only. Press Ctrl+C to stop it.
  npx sigship mcp             Start the MCP server for Claude Code, Cursor and others.
  npx sigship badge <site>    Print the Self-checked badge code for a site, to paste into
                              its footer after a GO. No account needed and no network call.
                              With SIGSHIP_KEY set, registers the site for the Deep
                              self-check badge instead (sends the key and the site name).
  npx sigship login           Sign in to SIGSHIP Cloud. Shows a short code to approve in
                              your browser, then saves a token in your cache folder.
  npx sigship logout          Forget that token.
  npx sigship report [topic]  Report a bug, a wrong result, or a licence or billing problem.
                              Opens sigship.dev/support with the SIGSHIP version, system and
                              Node.js version filled in. Topics: bug, result, licence, billing.

Options
  --prompt         Print the fixes as one prompt for your AI tool.
  --tool <name>    Word the prompt for one tool: ${TOOLS.join(', ')}.
  --json           Print the result as JSON.
  --markdown       Print the result as Markdown, for pull request comments.
  --sarif          Print the result as SARIF 2.1.0, for GitHub code scanning.
  --report         Also write sigship-report.html to send to a client, with a
                   pre-launch checklist you can print to PDF (Pro and Business).
  --brand <name>   With --report, put this name on the report instead of SIGSHIP.
  --logo <file>    With --report, put this PNG, JPEG, SVG, GIF or WebP logo on the report.
  --online         Also check for packages with known vulnerabilities. This is the
                   one free check that uses the network. It sends the name and
                   version of every package in package.json and your lockfile to
                   OSV at https://api.osv.dev/v1/querybatch, and nothing else: no
                   code, no file names, no findings. A vulnerable package is SEV-2.
  --strict         Also block on SEV-3 findings.
  --no-open        With ui, print the dashboard link without opening a browser.
  --version        Print the version.
  --help           Print this help.

Accepted risks
  Put sigship-accept.json in the folder to accept a finding for a while:
  [{ "rule": "cors-wildcard", "file": "src/api/x.ts", "reason": "why", "expires": "2026-12-31" }]
  Accepted findings are listed but don't count for the verdict until they expire.
  There is no flag or command that accepts a risk; only that file does.

Signed in
  After npx sigship login, every check reports its result to SIGSHIP Cloud, so your
  dashboard shows it. That report is exactly: a one-way fingerprint of the repo, the
  SIGSHIP version, the SEV-1, SEV-2 and SEV-3 counts, GO or NO-GO, the date and the
  folder's name. Never code, file names or findings. It is sent after the check and
  can neither slow it down nor fail it. Set SIGSHIP_NO_REPORT=1 to turn it off, or
  run npx sigship logout.

Pro and Business
  Set SIGSHIP_KEY to your licence key to add the Pro pack of extra checks.
  See https://sigship.dev/pricing/
`;

// Options that take a value: --tool cursor or --tool=cursor.
const VALUE_FLAGS = new Set(['--tool', '--brand', '--logo']);
const args = process.argv.slice(2);
const flags = new Set();
const values = {};
const words = [];
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (!arg.startsWith('-')) {
    words.push(arg);
    continue;
  }
  const eq = arg.indexOf('=');
  const name = eq > 0 ? arg.slice(0, eq) : arg;
  if (VALUE_FLAGS.has(name)) {
    values[name] = eq > 0 ? arg.slice(eq + 1) : args[(i += 1)];
    if (values[name] === undefined) {
      console.error(`${name} needs a value. Run npx sigship --help to see the options.`);
      process.exit(2);
    }
  }
  flags.add(name);
}

const LOGO_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
function logoDataUri(file) {
  const type = LOGO_TYPES[extname(file).slice(1).toLowerCase()];
  if (!type) throw new Error(`--logo must be a PNG, JPEG, SVG, GIF or WebP file, not ${basename(file)}.`);
  const bytes = readFileSync(file);
  if (bytes.length > 2 * 1024 * 1024) throw new Error('--logo must be under 2 MB.');
  return `data:${type};base64,${bytes.toString('base64')}`;
}

async function main() {
  if (flags.has('--help') || flags.has('-h')) return void process.stdout.write(HELP);
  if (flags.has('--version') || flags.has('-v')) return void console.log(version);

  const known = new Set(['--prompt', '--json', '--markdown', '--sarif', '--strict', '--report', '--pro', '--hook', '--online', '--no-open', ...VALUE_FLAGS]);
  const unknown = [...flags].filter((f) => !known.has(f));
  if (unknown.length) {
    console.error(`Unknown option ${unknown[0]}. Run npx sigship --help to see the options.`);
    process.exitCode = 2;
    return;
  }

  if (words[0] === 'mcp') {
    const { startMcp } = await import('../src/mcp.js');
    return startMcp(version);
  }
  if (words[0] === 'ui') {
    const { startUi, openBrowser } = await import('../src/ui.js');
    const ui = await startUi({ target: words[1] ?? '.', strict: flags.has('--strict'), version });
    console.log(`SIGSHIP dashboard: ${ui.url}`);
    console.log('It only answers this computer, through that link. Press Ctrl+C to stop.');
    if (!flags.has('--no-open')) openBrowser(ui.url);
    process.once('SIGINT', async () => {
      await ui.close();
      console.log('\nStopped the dashboard.');
      process.exit(0);
    });
    return;
  }
  if (words[0] === 'badge') {
    const { badge, badgeText } = await import('../src/badge.js');
    let site = words[1];
    if (!site) {
      try {
        site = JSON.parse(readFileSync('package.json', 'utf8')).homepage;
      } catch {
        // No package.json here. The message below says what to pass.
      }
    }
    if (!site) {
      console.error('Which site is the badge for? Run: npx sigship badge myapp.com');
      process.exitCode = 2;
      return;
    }
    console.log(badgeText(await badge(site)));
    return;
  }
  if (words[0] === 'login') {
    const { login } = await import('../src/cloud.js');
    const { openBrowser } = await import('../src/ui.js');
    await login({ open: flags.has('--no-open') ? () => {} : openBrowser });
    return;
  }
  if (words[0] === 'report') {
    const { reportUrl } = await import('../src/support.js');
    const url = reportUrl({ topic: words[1], version, os: `${process.platform} ${process.arch}`, node: process.version });
    console.log(`Tell us what went wrong. A person reads every report and aims to reply within one working day.\n\n  ${url}\n\nOr email support@sigship.dev. Wrong result? A false-alarm issue on GitHub becomes a test case:\n  https://github.com/sigship/sigship/issues/new?template=false-positive.yml\n\nNothing about your code is sent: the link carries only the SIGSHIP version, your system and Node.js version.`);
    if (!flags.has('--no-open')) { const { openBrowser } = await import('../src/ui.js'); openBrowser(url); }
    return;
  }
  if (words[0] === 'logout') {
    const { logout } = await import('../src/cloud.js');
    console.log(logout() ? 'Signed out. Checks no longer report to SIGSHIP Cloud.' : 'You were not signed in.');
    return;
  }
  if (words[0] === 'init') {
    for (const line of init(words[1], { pro: flags.has('--pro'), hook: flags.has('--hook') })) console.log(line);
    return;
  }
  if (words[0] === 'hook') {
    const { checkStaged } = await import('../src/history.js');
    const { files, findings } = checkStaged(words[1] ?? '.');
    // SEV-3, such as a real-looking key in a README, is worth a look but does not block, the same as the verdict.
    const blocking = findings.filter((f) => f.severity < 3);
    for (const f of findings.filter((x) => x.severity >= 3)) console.error(`SIGSHIP note, not blocking: ${f.file}:${f.line}  ${f.detail}`);
    if (!blocking.length) return;
    console.error(`SIGSHIP: ${blocking.length === 1 ? 'a secret is' : `${blocking.length} secrets are`} in what you are about to commit (checked ${files} staged files).`);
    for (const f of blocking) console.error(`  ${f.file}:${f.line}  ${f.detail}`);
    console.error('Move it to an environment variable, then stage the change and commit again. Value hidden.');
    process.exitCode = 1;
    return;
  }
  if (words[0] === 'history') {
    const { history } = await import('../src/history.js');
    const { commits, capped, secrets } = await history(words[1] ?? '.');
    if (flags.has('--json')) {
      console.log(JSON.stringify({ commits, capped, secrets }, null, 2));
    } else {
      console.log(`SIGSHIP read ${commits} commits${capped ? ' (stopped at the cap)' : ''}.`);
      for (const s of secrets) {
        console.log(`${s.removed ? 'REMOVED ' : 'PRESENT '} ${s.file}  ${s.detail}`);
        console.log(`         committed ${s.commit} on ${s.date}${s.removed ? `, removed ${s.removed.commit} on ${s.removed.date}` : ', still in the history and the code'}`);
      }
      console.log(secrets.length ? '\nA removed secret is still in the history and in every clone. Rotate it. Then rewrite history or leave it, as it is already exposed.' : 'No secret was found in the history.');
    }
    process.exitCode = secrets.length ? 1 : 0;
    return;
  }

  const target = (words[0] === 'check' ? words[1] : words[0]) ?? '.';
  const strict = flags.has('--strict');
  const logo = values['--logo'] ? logoDataUri(values['--logo']) : undefined;
  const pro = await loadPro(target);
  if (flags.has('--report') && !hasPro(pro)) {
    const reason = pro.message ? `${pro.message.replace(' Ran the free checks.', '')} ` : '';
    console.error(`${reason}The client report comes with Pro and Business. Set SIGSHIP_KEY to your licence key. See https://sigship.dev/pricing/`);
    process.exitCode = 2;
    return;
  }
  if (values['--tool'] !== undefined && !TOOLS.includes(values['--tool'])) {
    console.error(`Unknown tool ${values['--tool']}. Choose one of ${TOOLS.join(', ')}.`);
    process.exitCode = 2;
    return;
  }
  let result = scan(target, { extraRules: pro.rules });
  if (flags.has('--online')) {
    const { packageFiles, vulnerablePackages } = await import('../src/online.js');
    const online = await vulnerablePackages(packageFiles(target), { url: process.env.SIGSHIP_OSV || undefined });
    const acceptPath = resolve(target, ACCEPT_FILE);
    result = addFindings(result, online.findings, { accept: existsSync(acceptPath) ? readFileSync(acceptPath, 'utf8') : undefined });
    result.warnings.push(...online.warnings);
  }
  const options = { strict, pro, tool: values['--tool'], version };

  // Warnings go to stderr so they never break JSON or SARIF on stdout.
  if (pro.update && process.env.SIGSHIP_QUIET !== '1') console.error(`SIGSHIP ${pro.update} is out (this is ${version}). Update with npm i -g sigship@latest, or run npx sigship@latest.`);
  if (!flags.has('--json') && !flags.has('--markdown')) for (const line of result.warnings ?? []) console.error(line);

  if (flags.has('--json')) console.log(JSON.stringify(toJson(result, options), null, 2));
  else if (flags.has('--sarif')) console.log(JSON.stringify(toSarif(result, options), null, 2));
  else if (flags.has('--markdown')) console.log(toMarkdown(result, options));
  else if (flags.has('--prompt')) console.log(toPrompt(result, options));
  else console.log(toTerminal(result, options));

  if (flags.has('--report')) {
    writeFileSync('sigship-report.html', toHtml(result, { strict, name: basename(resolve(target)), brand: values['--brand'], logo, checks: [...RULES, ...pro.rules] }));
    console.error('Wrote sigship-report.html.');
  }

  process.exitCode = verdict(result, { strict }).exitCode;

  // Signed in with npx sigship login: report the verdict, never code. Silent, and never fails the scan.
  const { reportRun } = await import('../src/cloud.js');
  await reportRun(result, { root: target, version });
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
