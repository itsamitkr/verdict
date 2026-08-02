#!/usr/bin/env node
// Filter the verdict question bank so only the relevant subset
// enters the model's context. Prints compact markdown by default.
//
//   node select-questions.mjs --cloud aws --category security,reliability --limit 40
//   node select-questions.mjs --list-tags
//   node select-questions.mjs --stats
//   node select-questions.mjs --id SEC-001,REL-005 --json
//   node select-questions.mjs --profile quick-security
//   node select-questions.mjs --cloud aws --overlay ./org-overlay.json

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BANK = join(SKILL_ROOT, 'questions.json');
const PROFILES = join(SKILL_ROOT, 'profiles.json');
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2 };
const PROFILE_FILTER_KEYS = ['cloud', 'category', 'layer', 'tags', 'severity'];

function parseArgs(argv) {
  const out = { flags: new Set(), overlay: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      out.flags.add(key);
    } else if (key === 'overlay') {
      out.overlay.push(next);
      i++;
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

if (args.flags.has('help') || args.flags.has('h')) {
  console.log(`select-questions.mjs — filter the verdict question bank

  --cloud         aws,azure,gcp        (questions tagged "any" are always included)
  --category      security,reliability,networking,data,operations,performance,cost,compliance,integration
  --layer         identity,network,compute,data,app,observability,cicd,governance,dr,edge
  --tags          iam,dlq,backup,...   (OR match against question tags)
  --exclude-tags  deprecated,...       (drop any question carrying one of these tags)
  --severity      critical,high,medium
  --min-severity  critical|high        (floor — keep this severity and everything more severe;
                                         applied before --limit, so limit never cuts a question
                                         above the floor without also cutting everything below it)
  --id            SEC-001,REL-005      (exact ids; ignores all other filters)
  --limit         N                    (keeps highest severity first)
  --profile       name                 (load filters/defaults from profiles.json; --list unknown)
  --overlay       path.json            (repeatable — merge an org overlay pack before filtering)
  --target        path                 (optional — auto-discovers <target>/.verdict/overlays/*.json)
  --with-mappings                      (include cross-standard control mappings where present)
  --json                               (emit JSON instead of markdown)
  --list-tags                          (every tag in the bank, with counts)
  --stats                              (counts by category, severity, layer, cloud)

Filters are OR within a flag, AND across flags.`);
  process.exit(0);
}

let bank;
try {
  bank = JSON.parse(readFileSync(BANK, 'utf8'));
} catch (err) {
  console.error(`Cannot read question bank at ${BANK}: ${err.message}`);
  process.exit(1);
}

// ---------------------------------------------------------------- profile (F3)

let profileNote = null;
if (args.profile) {
  let profiles;
  try {
    profiles = JSON.parse(readFileSync(PROFILES, 'utf8'));
  } catch (err) {
    console.error(`Cannot read profiles at ${PROFILES}: ${err.message}`);
    process.exit(1);
  }
  const profile = profiles[args.profile];
  if (!profile) {
    console.error(`Unknown profile "${args.profile}". Available: ${Object.keys(profiles).join(', ')}`);
    process.exit(1);
  }
  for (const key of PROFILE_FILTER_KEYS) {
    if (args[key] === undefined && profile.filters?.[key] !== undefined) args[key] = profile.filters[key];
  }
  profileNote = { name: args.profile, ...profile };
}

// ---------------------------------------------------------------- overlays (F6)

const overlayPaths = [...args.overlay];
if (args.target) {
  const dir = join(args.target, '.verdict', 'overlays');
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) if (f.endsWith('.json')) overlayPaths.push(join(dir, f));
  }
}

const loadedOverlays = [];
for (const path of overlayPaths) {
  let entries;
  try {
    entries = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    console.error(`Cannot read overlay ${path}: ${err.message}`);
    process.exit(1);
  }
  const bankIds = new Set(bank.map((q) => q.id));
  const fresh = entries.filter((q) => {
    if (bankIds.has(q.id)) {
      console.error(`Warning: overlay ${path} id "${q.id}" collides with an existing question — skipped. Run validate-bank.mjs --overlay to catch this before it ships.`);
      return false;
    }
    return true;
  });
  bank = bank.concat(fresh);
  loadedOverlays.push({ path, count: fresh.length });
}

// ---------------------------------------------------------------- stats / tags

if (args.flags.has('stats')) {
  const tally = (key) =>
    bank.reduce((acc, q) => ((acc[q[key]] = (acc[q[key]] || 0) + 1), acc), {});
  const tallyFlat = (key) =>
    bank.reduce((acc, q) => (q[key].forEach((v) => (acc[v] = (acc[v] || 0) + 1)), acc), {});
  const fmt = (obj) =>
    Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `  ${k.padEnd(14)} ${v}`)
      .join('\n');
  console.log(`Total questions: ${bank.length}\n\nBy category:\n${fmt(tally('category'))}`);
  console.log(`\nBy severity:\n${fmt(tally('severity'))}`);
  console.log(`\nBy layer:\n${fmt(tally('layer'))}`);
  console.log(`\nBy cloud:\n${fmt(tallyFlat('cloud'))}`);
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

// ---------------------------------------------------------------- filter

const ids = csv(args.id);
const clouds = csv(args.cloud);
const categories = csv(args.category);
const layers = csv(args.layer);
const tags = csv(args.tags);
const excludeTags = csv(args['exclude-tags']);
const severities = csv(args.severity);
const minSeverity = args['min-severity'] ? args['min-severity'].toLowerCase() : null;

if (minSeverity && !(minSeverity in SEVERITY_ORDER)) {
  console.error(`--min-severity must be one of ${Object.keys(SEVERITY_ORDER).join('|')}, got "${minSeverity}"`);
  process.exit(1);
}

let selected = ids
  ? bank.filter((q) => ids.includes(q.id.toLowerCase()))
  : bank.filter((q) => {
      if (clouds && !overlaps(q.cloud, [...clouds, 'any'])) return false;
      if (categories && !categories.includes(q.category)) return false;
      if (layers && !layers.includes(q.layer)) return false;
      if (tags && !overlaps(q.tags, tags)) return false;
      if (excludeTags && overlaps(q.tags, excludeTags)) return false;
      if (severities && !severities.includes(q.severity)) return false;
      if (minSeverity && SEVERITY_ORDER[q.severity] > SEVERITY_ORDER[minSeverity]) return false;
      return true;
    });

selected.sort(
  (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.id.localeCompare(b.id)
);

const total = selected.length;
const limit = args.limit ? parseInt(args.limit, 10) : null;
const dropped = limit && total > limit ? selected.slice(limit) : [];
if (limit && total > limit) selected = selected.slice(0, limit);

let hadMissingIds = false;
if (ids) {
  const missing = ids.filter((id) => !selected.some((q) => q.id.toLowerCase() === id));
  if (missing.length) {
    console.error(`Warning: no such id(s): ${missing.join(', ')}`);
    hadMissingIds = true;
  }
}

const stripMappings = (q) => {
  if (args.flags.has('with-mappings') || !q.mappings) return q;
  const { mappings, ...rest } = q;
  return rest;
};
const output = selected.map(stripMappings);

if (args.flags.has('json')) {
  console.log(JSON.stringify(output, null, 2));
  if (hadMissingIds) process.exit(1);
  process.exit(0);
}

if (!selected.length) {
  console.log('No questions matched. Try --list-tags or loosen the filters.');
  if (hadMissingIds) process.exit(1);
  process.exit(0);
}

const byCategory = output.reduce((acc, q) => ((acc[q.category] ||= []).push(q), acc), {});
const mark = { critical: '🔴', high: '🟠', medium: '🟡' };

if (profileNote) {
  console.log(`> Profile **${profileNote.name}** — ${profileNote.description}`);
  if (profileNote.notes) console.log(`> ${profileNote.notes}`);
  console.log('');
}
if (loadedOverlays.length) {
  for (const o of loadedOverlays) console.log(`> Overlay loaded: \`${o.path}\` (${o.count} question(s))`);
  console.log('');
}

console.log(
  `# Selected questions — ${selected.length}${limit && total > limit ? ` of ${total} matched (limited)` : ''}\n`
);
for (const [category, qs] of Object.entries(byCategory)) {
  console.log(`## ${category} (${qs.length})\n`);
  for (const q of qs) {
    console.log(`- **${q.id}** ${mark[q.severity]} ${q.severity} · \`${q.layer}\` · ${q.cloud.join('/')}`);
    console.log(`  - ${q.question}`);
    const relevantKeys = clouds ? Object.keys(q.signals).filter((k) => clouds.includes(k) || k === 'any') : Object.keys(q.signals);
    for (const k of relevantKeys) console.log(`  - _look for (${k}):_ ${q.signals[k]}`);
    if (q.mappings) {
      const line = Object.entries(q.mappings)
        .map(([fw, ids]) => `${fw}: ${ids.join(', ')}`)
        .join(' · ');
      console.log(`  - _mappings:_ ${line}`);
    }
  }
  console.log('');
}
if (limit && total > limit) {
  const droppedBySeverity = dropped.reduce((acc, q) => ((acc[q.severity] = (acc[q.severity] || 0) + 1), acc), {});
  const breakdown = Object.entries(droppedBySeverity)
    .map(([sev, n]) => `${n} ${sev}`)
    .join(', ');
  console.log(
    `> Truncated: ${total - limit} matching questions were dropped by --limit ${limit} (${breakdown}). ` +
      `Note this in the report's scope section.`
  );
}

if (hadMissingIds) process.exit(1);
