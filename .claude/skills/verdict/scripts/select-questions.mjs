#!/usr/bin/env node
// Filter the verdict question bank so only the relevant subset
// enters the model's context. Prints compact markdown by default.
//
//   node select-questions.mjs --cloud aws --category security,reliability --limit 40
//   node select-questions.mjs --list-tags
//   node select-questions.mjs --stats
//   node select-questions.mjs --id SEC-001,REL-005 --json

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BANK = join(dirname(fileURLToPath(import.meta.url)), '..', 'questions.json');
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2 };

function parseArgs(argv) {
  const out = { flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      out.flags.add(key);
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

const csv = (v) => (v ? v.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : null);
const overlaps = (a, b) => a.some((x) => b.includes(x));

const args = parseArgs(process.argv.slice(2));

let bank;
try {
  bank = JSON.parse(readFileSync(BANK, 'utf8'));
} catch (err) {
  console.error(`Cannot read question bank at ${BANK}: ${err.message}`);
  process.exit(1);
}

if (args.flags.has('help') || args.flags.has('h')) {
  console.log(`select-questions.mjs — filter the verdict question bank

  --cloud       aws,azure,gcp        (questions tagged "any" are always included)
  --category    security,reliability,networking,data,operations,performance,cost,compliance,integration
  --layer       identity,network,compute,data,app,observability,cicd,governance,dr,edge
  --tags        iam,dlq,backup,...   (OR match against question tags)
  --severity    critical,high,medium
  --id          SEC-001,REL-005      (exact ids; ignores all other filters)
  --limit       N                    (keeps highest severity first)
  --json                             (emit JSON instead of markdown)
  --list-tags                        (every tag in the bank, with counts)
  --stats                            (counts by category and severity)

Filters are OR within a flag, AND across flags.`);
  process.exit(0);
}

if (args.flags.has('stats')) {
  const tally = (key) =>
    bank.reduce((acc, q) => ((acc[q[key]] = (acc[q[key]] || 0) + 1), acc), {});
  const fmt = (obj) =>
    Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `  ${k.padEnd(14)} ${v}`)
      .join('\n');
  console.log(`Total questions: ${bank.length}\n\nBy category:\n${fmt(tally('category'))}`);
  console.log(`\nBy severity:\n${fmt(tally('severity'))}`);
  console.log(`\nBy layer:\n${fmt(tally('layer'))}`);
  process.exit(0);
}

if (args.flags.has('list-tags')) {
  const counts = {};
  for (const q of bank) for (const t of q.tags) counts[t] = (counts[t] || 0) + 1;
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  console.log(`${rows.length} tags:\n`);
  console.log(rows.map(([t, c]) => `  ${t} (${c})`).join('\n'));
  process.exit(0);
}

const ids = csv(args.id);
const clouds = csv(args.cloud);
const categories = csv(args.category);
const layers = csv(args.layer);
const tags = csv(args.tags);
const severities = csv(args.severity);

let selected = ids
  ? bank.filter((q) => ids.includes(q.id.toLowerCase()))
  : bank.filter((q) => {
      if (clouds && !overlaps(q.cloud, [...clouds, 'any'])) return false;
      if (categories && !categories.includes(q.category)) return false;
      if (layers && !layers.includes(q.layer)) return false;
      if (tags && !overlaps(q.tags, tags)) return false;
      if (severities && !severities.includes(q.severity)) return false;
      return true;
    });

selected.sort(
  (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.id.localeCompare(b.id)
);

const total = selected.length;
const limit = args.limit ? parseInt(args.limit, 10) : null;
if (limit && total > limit) selected = selected.slice(0, limit);

if (ids) {
  const missing = ids.filter((id) => !selected.some((q) => q.id.toLowerCase() === id));
  if (missing.length) console.error(`Warning: no such id(s): ${missing.join(', ')}`);
}

if (args.flags.has('json')) {
  console.log(JSON.stringify(selected, null, 2));
  process.exit(0);
}

if (!selected.length) {
  console.log('No questions matched. Try --list-tags or loosen the filters.');
  process.exit(0);
}

const byCategory = selected.reduce((acc, q) => ((acc[q.category] ||= []).push(q), acc), {});
const mark = { critical: '🔴', high: '🟠', medium: '🟡' };

console.log(
  `# Selected questions — ${selected.length}${limit && total > limit ? ` of ${total} matched (limited)` : ''}\n`
);
for (const [category, qs] of Object.entries(byCategory)) {
  console.log(`## ${category} (${qs.length})\n`);
  for (const q of qs) {
    console.log(`- **${q.id}** ${mark[q.severity]} ${q.severity} · \`${q.layer}\` · ${q.cloud.join('/')}`);
    console.log(`  - ${q.question}`);
    console.log(`  - _look for:_ ${q.signals}`);
  }
  console.log('');
}
if (limit && total > limit) {
  console.log(
    `> Truncated: ${total - limit} matching questions were dropped by --limit ${limit}. ` +
      `Note this in the report's scope section.`
  );
}
