#!/usr/bin/env node
// Render the executive summary as a standalone, dependency-free HTML one-pager. Offered in
// Step 4 only when the user mentions execs/leadership/a steering committee — never generated
// unprompted.
//
//   node export-exec.mjs --input verdict-2026-08-01.json --format html
//   node export-exec.mjs --input verdict-2026-08-01.json --format html --baseline verdict-2026-07-01.json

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
  console.log(`export-exec.mjs — render the executive summary as a standalone HTML one-pager

  --input <path>      verdict-<date>.json (required)
  --format <fmt>       html   (only format today; --format pptx is not implemented)
  --baseline <path>    optional prior verdict-<date>.json — adds a delta summary
  --output <path>      write to a file instead of stdout
`);
  process.exit(args.input ? 0 : 1);
}

if (args.format && args.format !== 'html') {
  console.error(`--format ${args.format} is not implemented — only "html" ships today.`);
  process.exit(1);
}

function loadDoc(path, label) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    console.error(`Cannot read ${label} at ${path}: ${e.message}`);
    process.exit(1);
  }
  if (!Array.isArray(doc?.findings)) {
    console.error(`${label} ${path} has no "findings" array — is it a verdict findings JSON?`);
    process.exit(1);
  }
  return doc;
}

const doc = loadDoc(args.input, 'findings file');
const baseline = args.baseline ? loadDoc(args.baseline, 'baseline') : null;

// ---------------------------------------------------------------- derive content

const COUNT_ORDER = ['CRITICAL GAP', 'WARNING', 'PASS', 'N/A'];
const counts = Object.fromEntries(COUNT_ORDER.map((v) => [v, 0]));
for (const f of doc.findings) if (f.verdict in counts) counts[f.verdict]++;

const WEIGHT = { critical: 3, high: 2, medium: 1 };
const VERDICT_RANK = { 'CRITICAL GAP': 0, WARNING: 1, PASS: 2, 'N/A': 3 };
const topRisks = doc.findings
  .filter((f) => f.verdict === 'CRITICAL GAP' || f.verdict === 'WARNING')
  .filter((f) => f.impact)
  .sort(
    (a, b) =>
      VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict] ||
      (WEIGHT[b.severity] ?? 0) - (WEIGHT[a.severity] ?? 0)
  )
  .slice(0, 3);

// Minimal same-question delta, mirroring diff-verdicts.mjs's classification just enough for a
// one-line summary — the full delta table belongs in the markdown report, not the one-pager.
let delta = null;
if (baseline) {
  const PASSING = new Set(['PASS', 'N/A']);
  const keyOf = (f) => f.question_id || f.standard_id || f.id;
  const baseByKey = new Map(baseline.findings.map((f) => [keyOf(f), f]));
  let regressed = 0;
  let resolved = 0;
  let fresh = 0;
  for (const f of doc.findings) {
    const before = baseByKey.get(keyOf(f));
    if (!before) {
      fresh++;
      continue;
    }
    const wasPassing = PASSING.has(before.verdict);
    const isPassing = PASSING.has(f.verdict);
    if (wasPassing && !isPassing) regressed++;
    else if (!wasPassing && isPassing) resolved++;
  }
  delta = { regressed, resolved, fresh, baselineDate: baseline.meta?.date ?? args.baseline };
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- render

const CARD = {
  'CRITICAL GAP': { label: 'Critical Gap', fg: '#501313', bg: '#FCEBEB', border: '#A32D2D' },
  WARNING: { label: 'Warning', fg: '#412402', bg: '#FAEEDA', border: '#854F0B' },
  PASS: { label: 'Pass', fg: '#173404', bg: '#EAF3DE', border: '#3B6D11' },
  'N/A': { label: 'N/A', fg: '#2C2C2A', bg: '#F1EFE8', border: '#5F5E5A' },
};

const cardsHtml = COUNT_ORDER.map(
  (v) => `
    <div class="card" style="--fg:${CARD[v].fg};--bg:${CARD[v].bg};--border:${CARD[v].border}">
      <div class="card-count">${counts[v]}</div>
      <div class="card-label">${CARD[v].label}</div>
    </div>`
).join('');

const risksHtml = topRisks.length
  ? `<ol class="risks">${topRisks
      .map(
        (f) =>
          `<li><span class="risk-tag ${f.verdict === 'CRITICAL GAP' ? 'tag-critical' : 'tag-warning'}">${esc(f.verdict)}</span> ${esc(f.impact)}</li>`
      )
      .join('')}</ol>`
  : '<p class="muted">No CRITICAL GAP or WARNING findings carried an impact statement.</p>';

const deltaHtml = delta
  ? `
    <section class="delta">
      <h2>Delta since ${esc(delta.baselineDate)}</h2>
      <p>
        <strong>${delta.regressed}</strong> regressed ·
        <strong>${delta.resolved}</strong> resolved ·
        <strong>${delta.fresh}</strong> new
      </p>
    </section>`
  : '';

const tierLabel = doc.meta?.tier ? `Tier ${doc.meta.tier}` : 'Tier not stated';

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verdict — ${esc(doc.meta?.target ?? 'Architecture Review')}</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 2.5rem 1.5rem; background: #FAFAF9; color: #1c1c1a;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    line-height: 1.5;
  }
  @media (prefers-color-scheme: dark) {
    body { background: #17181A; color: #E8E6E1; }
    .card { filter: brightness(0.85); }
    .muted { color: #9a988f; }
  }
  main { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 1.5rem; margin: 0 0 0.25rem; }
  .meta { color: #6b6a63; margin: 0 0 2rem; font-size: 0.95rem; }
  @media (prefers-color-scheme: dark) { .meta { color: #9a988f; } }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 0.75rem; margin-bottom: 2rem; }
  .card {
    background: var(--bg); color: var(--fg); border: 1px solid var(--border); border-radius: 10px;
    padding: 1rem; text-align: center;
  }
  .card-count { font-size: 2rem; font-weight: 700; line-height: 1; }
  .card-label { font-size: 0.8rem; margin-top: 0.35rem; text-transform: uppercase; letter-spacing: 0.03em; }
  h2 { font-size: 1.1rem; margin: 2rem 0 0.75rem; }
  .risks { padding-left: 1.25rem; margin: 0; }
  .risks li { margin-bottom: 0.9rem; }
  .risk-tag {
    display: inline-block; font-size: 0.7rem; font-weight: 700; text-transform: uppercase;
    padding: 0.1rem 0.45rem; border-radius: 999px; margin-right: 0.4rem; vertical-align: 1px;
  }
  .tag-critical { background: #FCEBEB; color: #A32D2D; }
  .tag-warning { background: #FAEEDA; color: #854F0B; }
  .delta p { margin: 0; }
  .muted { color: #6b6a63; }
  footer { margin-top: 2.5rem; font-size: 0.8rem; color: #9a988f; }
</style>
</head>
<body>
<main>
  <h1>Verdict — ${esc(doc.meta?.target ?? 'Architecture Review')}</h1>
  <p class="meta">${esc(doc.meta?.date ?? '')} · ${esc(tierLabel)}${doc.meta?.standards?.length ? ` · ${esc(doc.meta.standards.join(', '))}` : ''}</p>

  <div class="cards">${cardsHtml}</div>

  <h2>Top risks</h2>
  ${risksHtml}
  ${deltaHtml}

  <footer>Generated by verdict from ${esc(args.input)}. Self-contained — no external requests, safe to open offline.</footer>
</main>
</body>
</html>
`;

const outPath = args.output;
if (outPath) {
  writeFileSync(outPath, html);
  console.error(`Wrote ${outPath}`);
} else {
  process.stdout.write(html);
}
