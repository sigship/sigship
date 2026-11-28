#!/usr/bin/env node
// Scans public AI-built repositories listed in bench/repos.txt.
//
// Each repository is cloned shallowly into a temporary folder, scanned, and
// deleted. Only counts are kept: bench/real-results.json never holds code,
// file paths or secret values.
//
// Usage: node bench/real.js [--set dev|held-out] [--limit N] [--pin] [--score]
//   --pin    scans each repository at the commit recorded in bench/real-results.json, so two
//            versions of SIGSHIP are compared on the same code. Without it, the latest commit.
//   --score  reads bench/labels.json and prints hand-labelled precision per check
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan } from '../src/scan.js';
import { RULES } from '../src/rules.js';

const here = dirname(fileURLToPath(import.meta.url));
const REPOS = join(here, 'repos.txt');
const RESULTS = join(here, 'real-results.json');
const LABELS = join(here, 'labels.json');

export function readRepos() {
  return readFileSync(REPOS, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const [url, tool, set] = l.split(/\s+/);
      return { url, tool, set: set ?? 'dev' };
    });
}

function clone(url, dir, commit) {
  const git = (...args) =>
    execFileSync('git', args, { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 120_000 });
  if (commit) {
    // Only the one recorded commit is fetched, still shallow.
    git('init', '--quiet', dir);
    git('-C', dir, 'fetch', '--depth', '1', '--quiet', '--no-tags', url, commit);
    git('-C', dir, 'checkout', '--quiet', 'FETCH_HEAD');
  } else {
    git('clone', '--depth', '1', '--quiet', '--no-tags', url, dir);
  }
  return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

function scanRepo(repo, pinned) {
  const dir = mkdtempSync(join(tmpdir(), 'sigship-real-'));
  try {
    const commit = clone(repo.url, dir, pinned);
    const result = scan(dir);
    const checks = {};
    for (const f of result.findings) checks[f.id] = (checks[f.id] ?? 0) + 1;
    return { ...repo, commit, filesRead: result.filesRead, ms: result.ms, counts: result.counts, checks };
  } catch (err) {
    return { ...repo, error: String(err.message ?? err).split('\n')[0] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function summarise(repos) {
  const scanned = repos.filter((r) => !r.error);
  const perCheck = {};
  for (const { id } of RULES) {
    const withFinding = scanned.filter((r) => r.checks[id]).length;
    const findings = scanned.reduce((n, r) => n + (r.checks[id] ?? 0), 0);
    perCheck[id] = { repos: withFinding, findings };
  }
  const noGo = scanned.filter((r) => r.counts.sev1 + r.counts.sev2 > 0).length;
  return { repos: repos.length, scanned: scanned.length, failed: repos.length - scanned.length, noGo, perCheck };
}

function labelsTemplate(repos) {
  const existing = existsSync(LABELS) ? JSON.parse(readFileSync(LABELS, 'utf8')) : { repos: {} };
  const out = {
    about: [
      'Hand labels for bench/real-results.json. For every finding the scanner made, set label to true (a real problem),',
      'false (a false alarm) or leave null (not yet looked at), and add a short note. List checks the scanner should have',
      'fired but did not under missed, as check ids. Precision per check = true / (true + false). Run node bench/real.js --score.',
    ].join(' '),
    repos: {},
  };
  for (const r of repos) {
    if (r.error) continue;
    const prev = existing.repos?.[r.url] ?? {};
    const findings = {};
    for (const [id, count] of Object.entries(r.checks)) {
      const was = prev.findings?.[id] ?? {};
      // real: how many of the findings are right when only some are. Dropped when the count changes, so it is re-checked.
      findings[id] = { count, label: was.label ?? null, note: was.note ?? '', ...(was.real != null && was.count === count ? { real: was.real } : {}) };
    }
    out.repos[r.url] = { tool: r.tool, set: r.set, commit: r.commit, findings, missed: prev.missed ?? [] };
  }
  return out;
}

function score() {
  const labels = JSON.parse(readFileSync(LABELS, 'utf8'));
  const per = {};
  for (const { id } of RULES) per[id] = { yes: 0, no: 0, unlabelled: 0, missed: 0, right: 0, wrong: 0 };
  for (const repo of Object.values(labels.repos)) {
    for (const [id, f] of Object.entries(repo.findings ?? {})) {
      if (f.label === true) per[id].yes += 1;
      else if (f.label === false) per[id].no += 1;
      else per[id].unlabelled += 1;
      // Per finding: a true label counts every finding as right unless real says how many are.
      if (f.label === true) {
        const real = f.real ?? f.count;
        per[id].right += real;
        per[id].wrong += f.count - real;
      } else if (f.label === false) per[id].wrong += f.count;
    }
    for (const id of repo.missed ?? []) if (per[id]) per[id].missed += 1;
  }
  // Counted per repository and check (a check that fires in a repo is one unit), and per finding.
  console.log(`${'check'.padEnd(26)} real  false  unlabelled  missed  precision  findings right/wrong`);
  const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(0)}%` : 'n/a');
  const sum = { yes: 0, no: 0, right: 0, wrong: 0, missed: 0 };
  for (const [id, p] of Object.entries(per)) {
    for (const k of Object.keys(sum)) sum[k] += p[k];
    console.log(`${id.padEnd(26)} ${String(p.yes).padStart(4)}  ${String(p.no).padStart(5)}  ${String(p.unlabelled).padStart(10)}  ${String(p.missed).padStart(6)}  ${pct(p.yes, p.yes + p.no).padStart(9)}  ${String(p.right).padStart(9)}/${p.wrong}`);
  }
  console.log(`${'all'.padEnd(26)} ${String(sum.yes).padStart(4)}  ${String(sum.no).padStart(5)}  ${''.padStart(10)}  ${String(sum.missed).padStart(6)}  ${pct(sum.yes, sum.yes + sum.no).padStart(9)}  ${String(sum.right).padStart(9)}/${sum.wrong}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  if (args.includes('--score')) {
    score();
  } else {
    const set = args.includes('--set') ? args[args.indexOf('--set') + 1] : null;
    const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity;
    const repos = readRepos().filter((r) => !set || r.set === set).slice(0, limit);
    const { version } = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8'));
    const previous = args.includes('--pin') && existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : null;
    const commitOf = new Map((previous?.repos ?? []).map((r) => [r.url, r.commit]));
    const results = [];
    for (const repo of repos) {
      process.stdout.write(`${repo.url} ... `);
      const r = scanRepo(repo, commitOf.get(repo.url));
      results.push(r);
      console.log(r.error ? `failed: ${r.error}` : `${r.filesRead} files, sev1 ${r.counts.sev1}, sev2 ${r.counts.sev2}, sev3 ${r.counts.sev3}`);
    }
    const summary = summarise(results);
    const out = { date: new Date().toISOString().slice(0, 10), version, ...(previous ? { pinnedTo: { date: previous.date, version: previous.version } } : {}), summary, repos: results };
    writeFileSync(RESULTS, JSON.stringify(out, null, 2) + '\n');
    writeFileSync(LABELS, JSON.stringify(labelsTemplate(results), null, 2) + '\n');
    console.log(`\n${'check'.padEnd(26)} repos  findings`);
    for (const [id, p] of Object.entries(summary.perCheck)) console.log(`${id.padEnd(26)} ${String(p.repos).padStart(5)}  ${String(p.findings).padStart(8)}`);
    console.log(`\n${summary.scanned} of ${summary.repos} repos scanned, ${summary.failed} failed, ${summary.noGo} NO-GO.`);
    console.log(`Wrote ${RESULTS} and ${LABELS}`);
  }
}
