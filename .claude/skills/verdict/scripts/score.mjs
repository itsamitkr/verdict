#!/usr/bin/env node
// Weighted compliance scoring per references/rubric.md's scoring appendix. Opt-in only — the
// skill renders this only when the user explicitly asks for a score or percentage.
//
//   node score.mjs --input verdict-2026-08-01.json
//   node score.mjs --input verdict-2026-08-01.json --format json

import { readFileSync } from 'node:fs';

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

if (args.flags.has('help') || args.flags.has('h') || !args.input) {
  console.log(`score.mjs — weighted compliance score from a verdict findings JSON

  --input <path>   verdict-<date>.json (required)
  --format <fmt>   table | json   (default: table)

Weights: critical=5, high=3, medium=1 (fallback 1 for findings with no declared severity).
Verdict value: PASS=1, WARNING=0.5, CRITICAL GAP=0. N/A findings are excluded entirely — they
weren't applicable, so they carry neither credit nor penalty.
A category with any open CRITICAL GAP is capped at 79%, regardless of the weighted formula's
result — a category can't read as "green" while it has an unresolved critical finding.
`);
  process.exit(args.input ? 0 : 1);
}

let doc;
try {
  doc = JSON.parse(readFileSync(args.input, 'utf8'));
} catch (e) {
  console.error(`Cannot read ${args.input}: ${e.message}`);
  process.exit(1);
}
if (!Array.isArray(doc?.findings)) {
  console.error(`${args.input} has no "findings" array — is this a verdict findings JSON?`);
  process.exit(1);
}

const WEIGHT = { critical: 5, high: 3, medium: 1 };
const VALUE = { PASS: 1, WARNING: 0.5, 'CRITICAL GAP': 0 };
const CRITICAL_GAP_CAP = 79;

function scoreOf(findings) {
  const applicable = findings.filter((f) => f.verdict !== 'N/A');
  if (!applicable.length) return { score: null, applicable: 0, hasOpenCriticalGap: false };

  let weightedSum = 0;
  let weightTotal = 0;
  let hasOpenCriticalGap = false;
  for (const f of applicable) {
    const weight = WEIGHT[f.severity] ?? 1;
    const value = VALUE[f.verdict];
    if (value === undefined) continue; // unknown verdict string — ignore rather than mis-score
    weightedSum += weight * value;
    weightTotal += weight;
    if (f.verdict === 'CRITICAL GAP') hasOpenCriticalGap = true;
  }
  if (!weightTotal) return { score: null, applicable: applicable.length, hasOpenCriticalGap };

  let score = Math.round((weightedSum / weightTotal) * 100);
  if (hasOpenCriticalGap) score = Math.min(score, CRITICAL_GAP_CAP);
  return { score, applicable: applicable.length, hasOpenCriticalGap };
}

const byCategory = doc.findings.reduce((acc, f) => ((acc[f.category] ||= []).push(f), acc), {});
const categories = Object.keys(byCategory)
  .sort()
  .map((category) => ({ category, ...scoreOf(byCategory[category]) }));
const overall = { category: 'overall', ...scoreOf(doc.findings) };

if (args.format === 'json') {
  console.log(JSON.stringify({ categories, overall }, null, 2));
  process.exit(0);
}

const fmtRow = (r) => `| ${r.category} | ${r.score === null ? '_n/a_' : `${r.score}%`} |`;
console.log('| Category | Score |');
console.log('|---|---|');
for (const r of categories) console.log(fmtRow(r));
console.log(fmtRow(overall));
console.log('');
console.log(
  '_Compares this system to itself over time, not to other systems — a score here and a score ' +
    'on an unrelated review are not comparable. A category with any open CRITICAL GAP is capped ' +
    `at ${CRITICAL_GAP_CAP}% regardless of the weighted formula._`
);
