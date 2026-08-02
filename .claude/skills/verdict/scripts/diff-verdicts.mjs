#!/usr/bin/env node
// Compare two verdict findings files and report what moved.
//
//   node diff-verdicts.mjs --baseline verdict-2026-07-01.json --current verdict-2026-08-01.json
//   node diff-verdicts.mjs --baseline old.json --current new.json --format json
//
// Output is the "Delta since <date>" section of a re-review report. Zero dependencies.

import { readFileSync } from 'node:fs';

const PASSING = new Set(['PASS', 'N/A']);
const RANK = { PASS: 0, 'N/A': 0, WARNING: 1, 'CRITICAL GAP': 2 };
const MARK = { PASS: '🟢', WARNING: '🟡', 'CRITICAL GAP': '🔴', 'N/A': '⚪' };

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

if (args.flags.has('help') || args.flags.has('h') || !args.baseline || !args.current) {
  console.log(`diff-verdicts.mjs — classify what changed between two verdict runs

  --baseline <path>   prior verdict-<date>.json   (required)
  --current  <path>   this run's verdict-<date>.json   (required)
  --format   md|json  default md
  --include-unchanged list unchanged findings individually instead of just counting them

Classification:
  regressed        was PASS/N/A, now WARNING/CRITICAL GAP
  new              not assessed in the baseline at all
  worsened         WARNING → CRITICAL GAP
  resolved         was WARNING/CRITICAL GAP, now PASS/N/A
  improved         CRITICAL GAP → WARNING
  not-reassessed   in the baseline but absent from this run's question set
  unchanged        same verdict both runs
`);
  process.exit(args.baseline && args.current ? 0 : 1);
}

const load = (path, label) => {
  let doc;
  try {
    doc = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    console.error(`Cannot read ${label} findings at ${path}: ${e.message}`);
    process.exit(1);
  }
  if (!Array.isArray(doc?.findings)) {
    console.error(`${label} file ${path} has no "findings" array — is it a verdict findings JSON?`);
    process.exit(1);
  }
  return doc;
};

const baseline = load(args.baseline, 'baseline');
const current = load(args.current, 'current');

// ---------------------------------------------------------------- pairing
// Findings are keyed by question_id (or standard_id). A single question can produce several
// findings when it fails on several resources, so where a key has more than one finding on
// either side, pair them by evidence-file overlap before falling back to order.

const keyOf = (f) => f.question_id || f.standard_id || `?${f.id}`;
const filesOf = (f) => new Set((f.evidence || []).map((e) => e.file));
const resourceOf = (f) => (f.evidence || []).map((e) => e.file).join(', ') || '—';

const group = (findings) => {
  const map = new Map();
  for (const f of findings) {
    const k = keyOf(f);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(f);
  }
  return map;
};

const baseGroups = group(baseline.findings);
const currGroups = group(current.findings);
const pairs = []; // { key, before, after }

for (const [key, currList] of currGroups) {
  const baseList = [...(baseGroups.get(key) || [])];
  for (const after of currList) {
    if (!baseList.length) {
      pairs.push({ key, before: null, after });
      continue;
    }
    const afterFiles = filesOf(after);
    let bestIdx = 0;
    let bestScore = -1;
    baseList.forEach((cand, i) => {
      const overlap = [...filesOf(cand)].filter((f) => afterFiles.has(f)).length;
      if (overlap > bestScore) (bestScore = overlap), (bestIdx = i);
    });
    pairs.push({ key, before: baseList.splice(bestIdx, 1)[0], after });
  }
  baseGroups.set(key, baseList); // leftovers fall through to not-reassessed below
}

for (const [key, leftovers] of baseGroups)
  for (const before of leftovers) pairs.push({ key, before, after: null });

// ---------------------------------------------------------------- classification

const classify = ({ before, after }) => {
  if (!before) return 'new';
  if (!after) return 'not-reassessed';
  const [b, a] = [before.verdict, after.verdict];
  if (b === a) return 'unchanged';
  if (PASSING.has(b) && !PASSING.has(a)) return 'regressed';
  if (!PASSING.has(b) && PASSING.has(a)) return 'resolved';
  return RANK[a] > RANK[b] ? 'worsened' : 'improved';
};

const ORDER = ['regressed', 'worsened', 'new', 'resolved', 'improved', 'not-reassessed', 'unchanged'];
const rows = pairs.map((p) => ({ ...p, change: classify(p) }));
const bucket = (name) => rows.filter((r) => r.change === name);

// New findings that are already failures are the ones that need attention first.
const sortWithin = (list) =>
  [...list].sort(
    (x, y) =>
      RANK[(y.after || y.before).verdict] - RANK[(x.after || x.before).verdict] ||
      x.key.localeCompare(y.key)
  );

if (args.format === 'json') {
  console.log(
    JSON.stringify(
      {
        baseline: { path: args.baseline, date: baseline.meta?.date, target: baseline.meta?.target },
        current: { path: args.current, date: current.meta?.date, target: current.meta?.target },
        counts: Object.fromEntries(ORDER.map((c) => [c, bucket(c).length])),
        changes: rows
          .filter((r) => r.change !== 'unchanged' || args.flags.has('include-unchanged'))
          .map((r) => ({
            change: r.change,
            key: r.key,
            title: (r.after || r.before).title,
            category: (r.after || r.before).category,
            resource: resourceOf(r.after || r.before),
            from: r.before?.verdict ?? null,
            to: r.after?.verdict ?? null,
          })),
      },
      null,
      2
    )
  );
  process.exit(0);
}

// ---------------------------------------------------------------- markdown

const label = {
  regressed: '🔴 Regressed',
  worsened: '🔴 Worsened',
  new: '🆕 New',
  resolved: '✅ Resolved',
  improved: '🟡 Improved',
  'not-reassessed': '⚫ Not re-assessed',
  unchanged: '➖ Unchanged',
};

const bDate = baseline.meta?.date ?? args.baseline;
console.log(`## Delta since ${bDate}\n`);

if (baseline.meta?.target && current.meta?.target && baseline.meta.target !== current.meta.target)
  console.log(
    `> ⚠️ Baseline target was \`${baseline.meta.target}\`, this run reviewed \`${current.meta.target}\` — ` +
      `the comparison may not be like-for-like.\n`
  );
if (baseline.meta?.tier && current.meta?.tier && baseline.meta.tier !== current.meta.tier)
  console.log(
    `> ⚠️ Criticality tier changed (Tier ${baseline.meta.tier} → Tier ${current.meta.tier}) — ` +
      `verdict severities are not directly comparable across tiers.\n`
  );

const summary = ORDER.map((c) => `${label[c].replace(/^\S+ /, '')}: ${bucket(c).length}`).join(' · ');
console.log(`${summary}\n`);

for (const change of ORDER) {
  const list = sortWithin(bucket(change));
  if (!list.length) continue;
  if (change === 'unchanged' && !args.flags.has('include-unchanged')) {
    console.log(`### ➖ Unchanged (${list.length})\n`);
    console.log(`${list.length} finding(s) carried the same verdict as the baseline. Not listed.\n`);
    continue;
  }
  console.log(`### ${label[change]} (${list.length})\n`);
  console.log('| ID | Finding | Resource | Was | Now |');
  console.log('|---|---|---|---|---|');
  for (const r of list) {
    const f = r.after || r.before;
    const was = r.before ? `${MARK[r.before.verdict]} ${r.before.verdict}` : '—';
    const now = r.after ? `${MARK[r.after.verdict]} ${r.after.verdict}` : '—';
    console.log(`| ${r.key} | ${f.title} | \`${resourceOf(f)}\` | ${was} | ${now} |`);
  }
  console.log('');
}

const attention = bucket('regressed').length + bucket('worsened').length;
if (attention)
  console.log(
    `**${attention} finding(s) moved in the wrong direction since ${bDate}.** These belong at the top of ` +
      `the remediation plan regardless of their absolute severity — something that was fixed and came back ` +
      `points at a missing guardrail, not just a missing fix.\n`
  );
if (bucket('not-reassessed').length)
  console.log(
    `**${bucket('not-reassessed').length} baseline finding(s) were not re-assessed** — they fell outside ` +
      `this run's question set or scope. They are not resolved; say so in the report's scope section.\n`
  );
