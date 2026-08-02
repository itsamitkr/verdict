#!/usr/bin/env node
// Grep the selected questions' `signals` across a review target and report where each one
// shows up. This automates the mechanical half of Step 3 — finding candidate evidence —
// so the model spends its context judging hits instead of hunting for them.
//
//   node harvest-evidence.mjs --target ./infra --cloud aws --category security --limit 40
//   node select-questions.mjs --cloud aws --json | node harvest-evidence.mjs --target ./infra --from-selection -
//   node harvest-evidence.mjs --target ./infra --id SEC-001,REL-005 --format json
//
// A hit is a LEAD, not a verdict. Read it in context before it becomes a PASS.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SELECTOR = join(HERE, 'select-questions.mjs');

const PASSTHROUGH = ['cloud', 'category', 'layer', 'tags', 'severity', 'id', 'limit'];

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.terraform', '.venv', 'venv', '__pycache__', 'vendor',
  'dist', 'build', 'out', 'target', '.next', '.nuxt', 'coverage', '.pytest_cache',
  '.gradle', '.idea', '.vscode', 'bin', 'obj',
]);
const SKIP_FILES = [
  /(^|[/\\])package-lock\.json$/, /(^|[/\\])yarn\.lock$/, /(^|[/\\])pnpm-lock\.yaml$/,
  /(^|[/\\])poetry\.lock$/, /(^|[/\\])Gemfile\.lock$/, /(^|[/\\])go\.sum$/,
  /(^|[/\\])Cargo\.lock$/, /(^|[/\\])composer\.lock$/, /\.terraform\.lock\.hcl$/,
  /\.(png|jpe?g|gif|svg|ico|pdf|zip|gz|tar|jar|war|exe|dll|so|dylib|woff2?|ttf|eot|mp4|mp3|bin|wasm|class|pyc)$/i,
];
const MAX_FILE_BYTES = 1_000_000;

// Words that carry no locating power on their own — signals are written as prose, and
// grepping "the" across a repo is worse than not grepping at all.
const STOPWORDS = new Set([
  'absence', 'missing', 'without', 'none', 'lack', 'lacking', 'not', 'no', 'any', 'all',
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'from', 'by',
  'per', 'via', 'is', 'are', 'be', 'as', 'that', 'this', 'these', 'those', 'each', 'every',
  'only', 'set', 'use', 'used', 'using', 'value', 'values', 'level', 'levels', 'name',
  'names', 'scope', 'scopes', 'type', 'types', 'field', 'fields', 'config', 'configured',
  'default', 'defaults', 'defined', 'declared', 'enabled', 'disabled', 'present', 'blocks',
]);

function parseArgs(argv) {
  const out = { flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out.flags.add(key);
    else (out[key] = next), i++;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

if (args.flags.has('help') || args.flags.has('h')) {
  console.log(`harvest-evidence.mjs — find candidate evidence for the selected questions

  --target <path>          directory or file to search (required)
  --from-selection <path>  selector --json output ("-" for stdin) instead of re-filtering
  --cloud/--category/--layer/--tags/--severity/--id/--limit
                           passed straight through to select-questions.mjs
  --format md|json         default md
  --max-hits N             hits kept per search term (default 3)
  --max-lines N            total markdown output cap (default 400)
  --format json            machine-readable, for downstream tooling

Hits are leads, not verdicts — verify each one in context before assigning a PASS.
`);
  process.exit(0);
}

const target = args.target;
if (!target || !existsSync(target)) {
  console.error(`--target is required and must exist (got: ${target ?? 'nothing'})`);
  process.exit(1);
}

const MAX_HITS = args['max-hits'] ? parseInt(args['max-hits'], 10) : 3;
const MAX_LINES = args['max-lines'] ? parseInt(args['max-lines'], 10) : 400;

// ---------------------------------------------------------------- questions

let questions;
if (args['from-selection']) {
  const src = args['from-selection'] === '-' ? 0 : args['from-selection'];
  try {
    questions = JSON.parse(readFileSync(src, 'utf8'));
  } catch (e) {
    console.error(`Cannot read selection from ${args['from-selection']}: ${e.message}`);
    process.exit(1);
  }
} else {
  const selArgs = ['--json'];
  for (const f of PASSTHROUGH) if (args[f]) selArgs.push(`--${f}`, args[f]);
  const r = spawnSync(process.execPath, [SELECTOR, ...selArgs], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`select-questions.mjs failed: ${r.stderr}`);
    process.exit(1);
  }
  questions = JSON.parse(r.stdout);
}

if (!Array.isArray(questions) || !questions.length) {
  console.error('No questions to harvest for. Loosen the filters or check --from-selection.');
  process.exit(1);
}

// ---------------------------------------------------------------- signal → search terms

// Split a signals string on top-level commas, so `"Action": "*", roles/editor` yields two
// patterns rather than four fragments.
function splitSignals(signals) {
  const parts = [];
  let buf = '';
  let quote = null;
  for (const ch of signals) {
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") (quote = ch), (buf += ch);
    else if (ch === ',') (parts.push(buf), (buf = ''));
    else buf += ch;
  }
  parts.push(buf);
  return parts.map((p) => p.trim()).filter(Boolean);
}

// A token locates something only if it looks like an identifier, a path, or an acronym.
// Lowercase English prose ("local service accounts") is deliberately left un-searched —
// it is a hint for the reader, not a grep target.
const isSearchable = (t) =>
  t.length >= 3 && !STOPWORDS.has(t.toLowerCase()) && /[_./:\\-]|[A-Z]|\d/.test(t);

function termsFor(pattern) {
  const terms = new Set();

  // quoted literals are meant literally — keep them whole
  for (const m of pattern.matchAll(/"([^"]{2,})"|'([^']{2,})'/g)) {
    const lit = (m[1] ?? m[2]).trim();
    if (lit.length >= 3 && !/^\W+$/.test(lit)) terms.add(lit);
  }

  const unquoted = pattern.replace(/"[^"]*"|'[^']*'/g, ' ');
  for (let tok of unquoted.split(/[\s,;()[\]{}]+/)) {
    tok = tok.replace(/^[^\w*/"']+|[^\w*/"']+$/g, '');
    if (isSearchable(tok)) terms.add(tok);
  }
  return [...terms];
}

const prepared = questions.map((q) => {
  // Forward-compatible with a per-cloud signals map: take the keys that apply, else the string.
  const raw =
    typeof q.signals === 'string'
      ? q.signals
      : Object.entries(q.signals ?? {})
          .filter(([k]) => !args.cloud || k === 'any' || args.cloud.split(',').includes(k))
          .map(([, v]) => v)
          .join(', ');
  const patterns = splitSignals(raw).map((p) => ({ pattern: p, terms: termsFor(p) }));
  return { ...q, rawSignals: raw, patterns };
});

const allTerms = [...new Set(prepared.flatMap((q) => q.patterns.flatMap((p) => p.terms)))];

// ---------------------------------------------------------------- search

const hitsByTerm = new Map(allTerms.map((t) => [t, []]));
const excerpt = (s) => {
  const t = s.trim();
  return t.length > 160 ? `${t.slice(0, 157)}…` : t;
};

const rgAvailable = spawnSync('rg', ['--version'], { encoding: 'utf8' }).status === 0;

function recordLine(file, line, text) {
  const lower = text.toLowerCase();
  for (const term of allTerms) {
    if (!lower.includes(term.toLowerCase())) continue;
    const list = hitsByTerm.get(term);
    if (list.length < MAX_HITS * 4) list.push({ file, line, excerpt: excerpt(text) });
  }
}

let filesScanned = 0;

if (rgAvailable && allTerms.length) {
  const rgArgs = [
    '--no-heading', '--line-number', '--with-filename', '--fixed-strings', '--ignore-case',
    '--max-columns', '400', '--max-filesize', '1M', '--hidden',
    // review targets are often extracted or uploaded trees rather than checkouts; without
    // this rg silently stops honouring .gitignore the moment there is no .git directory
    '--no-require-git',
  ];
  for (const d of SKIP_DIRS) rgArgs.push('--glob', `!${d}/`);
  rgArgs.push('--glob', '!*.lock', '--glob', '!*-lock.json', '--glob', '!*.lock.hcl');
  for (const t of allTerms) rgArgs.push('-e', t);
  rgArgs.push('--', target);

  const r = spawnSync('rg', rgArgs, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  // rg exits 1 when there are simply no matches; only >1 is a real failure
  if (r.status !== null && r.status > 1) {
    console.error(`ripgrep failed (${r.status}): ${r.stderr?.slice(0, 500)}`);
    process.exit(1);
  }
  const seenFiles = new Set();
  for (const raw of (r.stdout || '').split('\n')) {
    if (!raw) continue;
    // path:line:text — paths can contain colons on Windows (C:\...), so split from the left
    // past the drive letter
    const driveOffset = /^[A-Za-z]:[\\/]/.test(raw) ? 2 : 0;
    const first = raw.indexOf(':', driveOffset);
    const second = raw.indexOf(':', first + 1);
    if (first < 0 || second < 0) continue;
    const file = raw.slice(0, first);
    const line = parseInt(raw.slice(first + 1, second), 10);
    if (!Number.isInteger(line)) continue;
    seenFiles.add(file);
    recordLine(relativise(file), line, raw.slice(second + 1));
  }
  filesScanned = seenFiles.size;
} else if (allTerms.length) {
  for (const file of walk(target)) {
    filesScanned++;
    let content;
    try {
      content = readFileSync(file);
    } catch {
      continue;
    }
    if (content.subarray(0, 8192).includes(0)) continue; // binary
    const text = content.toString('utf8');
    const lower = text.toLowerCase();
    if (!allTerms.some((t) => lower.includes(t.toLowerCase()))) continue;
    text.split(/\r?\n/).forEach((lineText, i) => {
      if (lineText.length > 2000) return;
      recordLine(relativise(file), i + 1, lineText);
    });
  }
}

function relativise(file) {
  const rel = relative(target, file);
  const out = rel && !rel.startsWith('..') ? rel : file;
  return out.split(sep).join('/');
}

// ripgrep honours .gitignore natively; the Node fallback gets a deliberately small subset —
// root-level patterns, no negations beyond a simple allow-list. Anything it misses is still
// caught by SKIP_DIRS/SKIP_FILES, so the failure mode is extra noise, never a missed file.
function loadGitignore(root) {
  const rules = { ignore: [], allow: [] };
  let text;
  try {
    text = readFileSync(join(root, '.gitignore'), 'utf8');
  } catch {
    return rules;
  }
  const toRegex = (glob) =>
    new RegExp(
      `^${glob
        .split(/(\*\*|\*|\?)/)
        .map((piece) =>
          piece === '**' ? '.*' : piece === '*' ? '[^/]*' : piece === '?' ? '[^/]' : piece.replace(/[.+^${}()|[\]\\]/g, '\\$&')
        )
        .join('')}$`
    );

  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    if (negated) line = line.slice(1);
    const dirOnly = line.endsWith('/');
    if (dirOnly) line = line.slice(0, -1);
    const anchored = line.includes('/');
    const pattern = anchored ? line.replace(/^\//, '') : line;
    (negated ? rules.allow : rules.ignore).push({ re: toRegex(pattern), anchored, dirOnly });
  }
  return rules;
}

function gitignored(rules, relPath, isDir) {
  const test = (r) => {
    if (r.dirOnly && !isDir) return false;
    if (r.anchored) return r.re.test(relPath);
    return relPath.split('/').some((seg) => r.re.test(seg));
  };
  return rules.ignore.some(test) && !rules.allow.some(test);
}

function* walk(root) {
  const rules = loadGitignore(root);
  const stack = [root];
  while (stack.length) {
    const cur = stack.pop();
    let st;
    try {
      st = statSync(cur);
    } catch {
      continue;
    }
    const rel = relativise(cur);
    if (st.isFile()) {
      if (st.size <= MAX_FILE_BYTES && !SKIP_FILES.some((re) => re.test(cur)) && !gitignored(rules, rel, false))
        yield cur;
      continue;
    }
    if (!st.isDirectory()) continue;
    let entries;
    try {
      entries = readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (e.isDirectory() && SKIP_DIRS.has(e.name)) continue;
      if (e.isDirectory() && gitignored(rules, relativise(join(cur, e.name)), true)) continue;
      stack.push(join(cur, e.name));
    }
  }
}

// ---------------------------------------------------------------- assemble

const results = prepared.map((q) => {
  const patterns = q.patterns.map((p) => ({
    pattern: p.pattern,
    greppable: p.terms.length > 0,
    terms: p.terms.map((t) => ({ term: t, hits: (hitsByTerm.get(t) || []).slice(0, MAX_HITS) })),
  }));
  const hitCount = patterns.reduce(
    (n, p) => n + p.terms.reduce((m, t) => m + t.hits.length, 0),
    0
  );
  return {
    id: q.id,
    category: q.category,
    severity: q.severity,
    layer: q.layer,
    question: q.question,
    signals: q.rawSignals,
    patterns,
    hit_count: hitCount,
    greppable: patterns.some((p) => p.greppable),
  };
});

if (args.format === 'json') {
  console.log(
    JSON.stringify(
      { target, tool: rgAvailable ? 'ripgrep' : 'node', files_scanned: filesScanned, questions: results },
      null,
      2
    )
  );
  process.exit(0);
}

// ---------------------------------------------------------------- markdown

const lines = [];
const emit = (s = '') => lines.push(s);

const withHits = results.filter((r) => r.hit_count > 0);
const noHits = results.filter((r) => r.hit_count === 0 && r.greppable);
const notGreppable = results.filter((r) => !r.greppable);
const mark = { critical: '🔴', high: '🟠', medium: '🟡' };

emit(`# Evidence harvest — ${target}`);
emit('');
emit(
  `${results.length} question(s) · ${allTerms.length} search term(s) · ` +
    `${filesScanned} file(s) with matches · scanned with ${rgAvailable ? 'ripgrep' : 'the Node fallback'}`
);
emit('');
emit(
  '> Every hit below is a **lead**, not a verdict. Open it and read it in context before it ' +
    'becomes a PASS. A question with no hits is a prompt to look for the control another way — ' +
    'it is not automatically a gap (rubric rule 2: absence of evidence is not a finding).'
);
emit('');

emit(`## Questions with candidate evidence (${withHits.length})`);
emit('');
for (const r of withHits) {
  emit(`### ${r.id} ${mark[r.severity]} ${r.severity} · ${r.category} · \`${r.layer}\``);
  emit(`${r.question}`);
  emit('');
  for (const p of r.patterns) {
    for (const t of p.terms) {
      if (!t.hits.length) continue;
      emit(`- \`${t.term}\``);
      for (const h of t.hits) emit(`  - \`${h.file}:${h.line}\` — ${h.excerpt}`);
    }
  }
  const dead = r.patterns.flatMap((p) => p.terms.filter((t) => !t.hits.length).map((t) => t.term));
  if (dead.length) emit(`- _no hits:_ ${dead.map((d) => `\`${d}\``).join(', ')}`);
  emit('');
}

if (noHits.length) {
  emit(`## No signal found (${noHits.length})`);
  emit('');
  emit(
    'Searched and found nothing. The control may live in a platform layer outside this scope, ' +
      'or use vocabulary the signals do not cover — check before writing a gap.'
  );
  emit('');
  for (const r of noHits) emit(`- **${r.id}** ${mark[r.severity]} ${r.category} — ${r.question}`);
  emit('');
}

if (notGreppable.length) {
  emit(`## Not greppable — assess by reading (${notGreppable.length})`);
  emit('');
  emit('These questions\' signals are prose with no identifier to search for.');
  emit('');
  for (const r of notGreppable) emit(`- **${r.id}** ${mark[r.severity]} ${r.category} — ${r.question}`);
  emit('');
}

if (lines.length > MAX_LINES) {
  const kept = lines.slice(0, MAX_LINES);
  kept.push('');
  kept.push(
    `> Output truncated at ${MAX_LINES} lines (${lines.length - MAX_LINES} dropped). ` +
      `Re-run with a narrower selection or --max-lines to see the rest — do not treat the ` +
      `omitted questions as unhit.`
  );
  console.log(kept.join('\n'));
} else {
  console.log(lines.join('\n'));
}
