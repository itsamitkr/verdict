#!/usr/bin/env node
// Turn WARNING/CRITICAL GAP findings from a verdict findings JSON into import-ready backlog
// items. Offered in Step 4 when the user mentions Jira/backlog/tickets — never generated
// unprompted.
//
//   node export-findings.mjs --input verdict-2026-08-01.json --format jira-csv
//   node export-findings.mjs --input verdict-2026-08-01.json --format csv --include-pass
//   node export-findings.mjs --input verdict-2026-08-01.json --format json -o backlog.json

import { readFileSync, writeFileSync } from 'node:fs';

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
  console.log(`export-findings.mjs — export verdict findings to a backlog

  --input <path>     verdict-<date>.json (required)
  --format <fmt>      jira-csv | csv | json   (default: jira-csv)
  --include-pass      also export PASS/N/A findings (for a full audit trail export)
  --output <path>     write to a file instead of stdout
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

const includePass = args.flags.has('include-pass');
const actionable = doc.findings.filter((f) => includePass || f.verdict === 'WARNING' || f.verdict === 'CRITICAL GAP');

if (!actionable.length) {
  console.error(
    includePass
      ? 'No findings in this file.'
      : 'No WARNING/CRITICAL GAP findings to export. Pass --include-pass for a full audit trail.'
  );
  process.exit(0);
}

// ---------------------------------------------------------------- shared derivations

const resourceOf = (f) => (f.evidence || []).map((e) => e.file).filter(Boolean).join(', ') || null;

// Priority reflects the verdict first, then falls back to the question's own declared
// severity for WARNINGs — a WARNING on a `critical`-severity question still deserves more
// attention than a WARNING on a `medium` one, even though this instance only warranted a soft
// verdict. Never the reverse: verdict severity always outranks the question's prior (rubric.md).
function priority(f) {
  if (f.verdict === 'CRITICAL GAP') return 'Highest';
  if (f.verdict === 'WARNING') return f.severity === 'critical' ? 'High' : 'Medium';
  return 'Lowest'; // PASS / N/A, only reachable via --include-pass
}

const sanitizeLabel = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function labelsOf(f) {
  const labels = new Set(['verdict', sanitizeLabel(f.category)]);
  for (const [framework, ids] of Object.entries(f.mappings || {}))
    for (const id of ids) labels.add(sanitizeLabel(`${framework}-${id}`));
  return [...labels];
}

const jiraDescription = (f) => {
  const lines = [];
  if (f.impact) lines.push('h4. Impact', f.impact, '');
  const ev = f.evidence || [];
  if (ev.length) {
    lines.push('h4. Evidence');
    for (const e of ev) lines.push(`* {{${e.file}${e.line ? `:${e.line}` : ''}}}${e.excerpt ? ` - ${e.excerpt}` : ''}`);
    lines.push('');
  }
  if (f.remediation) lines.push('h4. Remediation', f.remediation, '');
  if (f.reason) lines.push(`_Reason: ${f.reason}_`);
  if (f.escalation) lines.push(`_Escalated: ${f.escalation}_`);
  return lines.join('\n').trim();
};

// ---------------------------------------------------------------- CSV

const csvField = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (headers, rows) =>
  [headers.map(csvField).join(','), ...rows.map((r) => r.map(csvField).join(','))].join('\n') + '\n';

let out;

if (args.format === 'json') {
  out = JSON.stringify(
    actionable.map((f) => ({
      id: f.id,
      question_id: f.question_id,
      standard_id: f.standard_id,
      title: f.title,
      category: f.category,
      verdict: f.verdict,
      severity: f.severity,
      priority: priority(f),
      labels: labelsOf(f),
      resource: resourceOf(f),
      impact: f.impact,
      remediation: f.remediation,
      evidence: f.evidence,
      owner: f.owner,
    })),
    null,
    2
  );
} else if (args.format === 'csv') {
  const headers = [
    'ID', 'Question/Control ID', 'Title', 'Category', 'Verdict', 'Severity', 'Priority',
    'Resource', 'Impact', 'Remediation', 'Owner', 'Labels',
  ];
  const rows = actionable.map((f) => [
    f.id, f.question_id || f.standard_id || '', f.title, f.category, f.verdict, f.severity || '',
    priority(f), resourceOf(f) || '', f.impact || '', f.remediation || '', f.owner || '', labelsOf(f).join(' '),
  ]);
  out = toCsv(headers, rows);
} else {
  // jira-csv (default)
  const headers = ['Summary', 'Description', 'Priority', 'Labels', 'Component/s', 'Issue Type'];
  const rows = actionable.map((f) => {
    const resource = resourceOf(f);
    const summary = `[${f.verdict}] ${f.title}${resource ? ` — ${resource}` : ''}`;
    return [summary, jiraDescription(f), priority(f), labelsOf(f).join(' '), f.category, 'Task'];
  });
  out = toCsv(headers, rows);
}

const outPath = args.output;
if (outPath) {
  writeFileSync(outPath, out);
  console.error(`Wrote ${actionable.length} item(s) to ${outPath}`);
} else {
  process.stdout.write(out);
}
