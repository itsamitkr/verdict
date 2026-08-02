#!/usr/bin/env node
// Schema + consistency validation for the verdict question bank, and (with --findings)
// for a report's machine-readable findings file.
//
//   node validate-bank.mjs
//   node validate-bank.mjs --bank path/to/questions.json
//   node validate-bank.mjs --findings verdict-2026-08-01.json
//   node validate-bank.mjs --strict          (warnings become failures)
//
// Exits non-zero on any error. Zero-dependency by design — this runs inside the packaged
// skill, where npm install is not an option.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = join(HERE, '..');

const CATEGORIES = [
  'security',
  'reliability',
  'networking',
  'data',
  'operations',
  'performance',
  'cost',
  'compliance',
  'integration',
];

const LAYERS = [
  'identity',
  'network',
  'compute',
  'data',
  'app',
  'observability',
  'cicd',
  'governance',
  'dr',
  'edge',
];

const CLOUDS = ['aws', 'azure', 'gcp', 'onprem', 'any'];
const SEVERITIES = ['critical', 'high', 'medium'];
const REQUIRED_FIELDS = ['id', 'category', 'cloud', 'layer', 'tags', 'question', 'signals', 'severity'];
const OPTIONAL_FIELDS = ['mappings'];
const ALL_FIELDS = [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS];

// id prefix → the one category that prefix is allowed to carry. Overlay packs (F6) use their
// own prefixes and are validated against OVERLAY_PREFIXES instead — see validateQuestion().
const PREFIX_CATEGORY = {
  SEC: 'security',
  REL: 'reliability',
  NET: 'networking',
  DAT: 'data',
  OPS: 'operations',
  PER: 'performance',
  COST: 'cost',
  GOV: 'compliance',
  INT: 'integration',
};

const ID_RE = /^([A-Z]{2,6})-(\d{3})$/;

// F5: cross-standard control mappings. Traceability aids only — format-checked, not
// checked for existence against the live framework (that's what the standards packs are for).
const MAPPING_ID_PATTERN = {
  'nist-800-53': /^[A-Z]{2}-\d{1,2}(\(\d{1,2}\))?$/,
  'iso-27001': /^A\.\d{1,2}\.\d{1,2}$/,
  soc2: /^[A-Z]{1,2}\d{1,2}\.\d{1,2}$/,
  'nist-csf': /^(GV|ID|PR|DE|RS|RC)\.[A-Z]{2}-\d{2}$/,
};

// F3: profiles.json — must match select-questions.mjs's PROFILE_FILTER_KEYS, and every filter
// value must resolve against something real in the bank, or a profile silently selects nothing.
const PROFILE_FILTER_KEYS = ['cloud', 'category', 'layer', 'tags', 'severity'];
const STANDARDS = [
  'owasp-top10', 'togaf-adm', 'aws-well-architected', 'azure-waf', 'gcp-well-architected',
  'iso-27001', 'nist-csf', 'nist-800-53', 'soc2',
];
const TARGET_TYPES = ['landing-zone', 'application', 'both'];

const errors = [];
const warnings = [];
const err = (msg) => errors.push(msg);
// `detail` is a long list summarised to a handful of examples unless --verbose is passed.
const warn = (msg, detail) => warnings.push({ msg, detail });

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
  console.log(`validate-bank.mjs — validate the question bank (and optionally a findings file)

  --bank <path>        question bank to validate (default: <skill root>/questions.json)
  --standards-dir <p>  standards packs to freshness-check (default: <skill root>/standards)
  --profiles <path>    profiles.json to validate (default: <skill root>/profiles.json)
  --overlay <path>     also validate an org overlay pack (repeatable) — same schema, must use
                        an id prefix distinct from the bank's and from other overlays
  --findings <path>    also validate a verdict findings JSON against references/verdict-findings.schema.json
  --strict             treat warnings as failures
  --verbose            list every item in a summarised warning instead of the first few
`);
  process.exit(0);
}

// ---------------------------------------------------------------- question bank

const bankPath = args.bank ? args.bank : join(SKILL_ROOT, 'questions.json');
let bank;
try {
  bank = JSON.parse(readFileSync(bankPath, 'utf8'));
} catch (e) {
  console.error(`FAIL  cannot parse ${bankPath}: ${e.message}`);
  process.exit(1);
}

if (!Array.isArray(bank)) {
  console.error(`FAIL  ${bankPath} must be a JSON array of question objects`);
  process.exit(1);
}

const seenIds = new Map();
const tagCounts = new Map();

// Shared by the bank and by overlay packs (F6) — overlays use the identical schema, just a
// different, non-colliding id-prefix namespace. `source` labels errors so a failure in an
// overlay doesn't read as a failure in the shipped bank.
function validateQuestion(q, i, { source, requireKnownPrefix }) {
  const at = q && typeof q.id === 'string' ? `${source}:${q.id}` : `${source}: index ${i}`;

  if (!q || typeof q !== 'object' || Array.isArray(q)) {
    err(`${at}: not a JSON object`);
    return;
  }

  const keys = Object.keys(q);
  for (const f of REQUIRED_FIELDS) if (!keys.includes(f)) err(`${at}: missing field "${f}"`);
  for (const k of keys) if (!ALL_FIELDS.includes(k)) err(`${at}: unexpected field "${k}"`);

  let prefix = null;
  if (typeof q.id !== 'string') {
    err(`${at}: "id" must be a string`);
  } else {
    const m = ID_RE.exec(q.id);
    if (!m) {
      err(`${at}: "id" must look like SEC-001 (2–6 uppercase letters, dash, 3 digits)`);
    } else {
      prefix = m[1];
      if (requireKnownPrefix) {
        const expected = PREFIX_CATEGORY[prefix];
        if (!expected) err(`${at}: unknown id prefix "${prefix}" (expected one of ${Object.keys(PREFIX_CATEGORY).join(', ')})`);
        else if (q.category !== expected)
          err(`${at}: prefix "${prefix}" implies category "${expected}" but category is "${q.category}"`);
      } else if (PREFIX_CATEGORY[prefix]) {
        err(`${at}: overlay id prefix "${prefix}" collides with a bank category prefix — use a distinct prefix (e.g. "ORG-", "OT-")`);
      }
    }
    if (seenIds.has(q.id)) err(`${at}: duplicate id (also seen at ${seenIds.get(q.id)})`);
    else seenIds.set(q.id, at);
  }

  if (!CATEGORIES.includes(q.category)) err(`${at}: category "${q.category}" not in ${CATEGORIES.join('|')}`);
  if (!LAYERS.includes(q.layer)) err(`${at}: layer "${q.layer}" not in ${LAYERS.join('|')}`);
  if (!SEVERITIES.includes(q.severity)) err(`${at}: severity "${q.severity}" not in ${SEVERITIES.join('|')}`);

  if (!Array.isArray(q.cloud) || q.cloud.length === 0) {
    err(`${at}: "cloud" must be a non-empty array`);
  } else {
    for (const c of q.cloud) if (!CLOUDS.includes(c)) err(`${at}: cloud "${c}" not in ${CLOUDS.join('|')}`);
    if (q.cloud.length > 1 && q.cloud.includes('any'))
      err(`${at}: "any" is redundant alongside specific clouds (${q.cloud.join(', ')})`);
    if (new Set(q.cloud).size !== q.cloud.length) err(`${at}: duplicate entries in "cloud"`);
  }

  if (!Array.isArray(q.tags) || q.tags.length === 0) {
    err(`${at}: "tags" must be a non-empty array`);
  } else {
    for (const t of q.tags) {
      if (typeof t !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t)) {
        err(`${at}: tag "${t}" must be lowercase kebab-case`);
        continue;
      }
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
    if (new Set(q.tags).size !== q.tags.length) err(`${at}: duplicate entries in "tags"`);
  }

  if (typeof q.question !== 'string' || q.question.trim().length < 10)
    err(`${at}: "question" must be a non-trivial string`);
  if (typeof q.question === 'string' && !q.question.includes('?'))
    warn(`${at}: "question" reads as a statement, not a question`);

  // signals: per-cloud map — { aws?, azure?, gcp?, onprem?, any? }, each a non-trivial string
  if (!q.signals || typeof q.signals !== 'object' || Array.isArray(q.signals)) {
    err(`${at}: "signals" must be an object keyed by cloud`);
  } else {
    const sigKeys = Object.keys(q.signals);
    if (sigKeys.length === 0) err(`${at}: "signals" has no keys — nothing to search for`);
    for (const k of sigKeys) {
      if (!CLOUDS.includes(k)) err(`${at}: signals key "${k}" not in ${CLOUDS.join('|')}`);
      if (typeof q.signals[k] !== 'string' || q.signals[k].trim().length < 3)
        err(`${at}: signals.${k} must be a non-trivial string`);
    }
    // a question scoped to exactly one specific cloud should carry evidence for that cloud,
    // directly or via a cloud-neutral "any" fallback — otherwise it has nothing to search for
    // when that cloud is selected
    if (Array.isArray(q.cloud) && q.cloud.length === 1 && q.cloud[0] !== 'any' && !sigKeys.includes(q.cloud[0]) && !sigKeys.includes('any'))
      warn(`${at}: cloud is ["${q.cloud[0]}"] but signals has no "${q.cloud[0]}" or "any" key`);
  }

  // mappings (F5): optional, traceability only — format-checked per framework
  if (q.mappings !== undefined) {
    if (typeof q.mappings !== 'object' || Array.isArray(q.mappings) || q.mappings === null) {
      err(`${at}: "mappings" must be an object keyed by framework`);
    } else {
      for (const [framework, ids] of Object.entries(q.mappings)) {
        const pattern = MAPPING_ID_PATTERN[framework];
        if (!pattern) {
          err(`${at}: mappings key "${framework}" not in ${Object.keys(MAPPING_ID_PATTERN).join('|')}`);
          continue;
        }
        if (!Array.isArray(ids) || ids.length === 0) {
          err(`${at}: mappings.${framework} must be a non-empty array`);
          continue;
        }
        for (const id of ids)
          if (typeof id !== 'string' || !pattern.test(id))
            err(`${at}: mappings.${framework} id "${id}" does not match the expected format for ${framework}`);
      }
    }
  }
}

for (const [i, q] of bank.entries()) validateQuestion(q, i, { source: 'bank', requireKnownPrefix: true });

// ---------------------------------------------------------------- overlays (F6)

// parseArgs only keeps the last value for a repeated flag — --overlay is repeatable, so
// collect every occurrence directly from argv instead.
const overlayPaths = [];
{
  const raw = process.argv.slice(2);
  for (let i = 0; i < raw.length; i++) if (raw[i] === '--overlay' && raw[i + 1]) overlayPaths.push(raw[i + 1]);
}

const overlayIds = new Set();
for (const overlayPath of overlayPaths) {
  let overlay;
  try {
    overlay = JSON.parse(readFileSync(overlayPath, 'utf8'));
  } catch (e) {
    err(`overlay ${overlayPath}: cannot parse: ${e.message}`);
    continue;
  }
  if (!Array.isArray(overlay)) {
    err(`overlay ${overlayPath}: must be a JSON array of question objects`);
    continue;
  }
  for (const [i, q] of overlay.entries()) {
    validateQuestion(q, i, { source: overlayPath, requireKnownPrefix: false });
    if (typeof q?.id === 'string') overlayIds.add(q.id);
  }
}

// ---------------------------------------------------------------- profiles.json (F3)

// Skipped when a fixture --bank is given without an explicit --profiles: profiles.json's tag
// filters are checked against *this run's* tagCounts, and a fixture bank's tiny tag set isn't
// the tag universe the real profiles.json was written against. Always runs against the default
// bank, and always runs when --profiles is explicitly requested.
const shouldCheckProfiles = !args.bank || args.profiles;
const PROFILES_PATH = args.profiles ? args.profiles : join(SKILL_ROOT, 'profiles.json');
let profiles = null;
if (shouldCheckProfiles) {
  try {
    profiles = JSON.parse(readFileSync(PROFILES_PATH, 'utf8'));
  } catch (e) {
    err(`cannot read profiles at ${PROFILES_PATH}: ${e.message}`);
  }
  if (profiles && (typeof profiles !== 'object' || Array.isArray(profiles))) {
    err(`${PROFILES_PATH}: must be a JSON object of named profiles`);
    profiles = null;
  }
}

if (profiles) {
  const knownTags = new Set(tagCounts.keys());
  for (const [name, profile] of Object.entries(profiles)) {
    const at = `profiles.json:${name}`;
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
      err(`${at}: must be an object`);
      continue;
    }
    if (typeof profile.description !== 'string' || !profile.description.trim())
      err(`${at}: missing a non-empty "description"`);

    if (profile.filters !== undefined) {
      if (typeof profile.filters !== 'object' || Array.isArray(profile.filters) || profile.filters === null) {
        err(`${at}.filters: must be an object`);
      } else {
        for (const key of Object.keys(profile.filters))
          if (!PROFILE_FILTER_KEYS.includes(key))
            err(`${at}.filters: unknown filter key "${key}" (expected one of ${PROFILE_FILTER_KEYS.join(', ')})`);

        // Every filter value must resolve against something real, or the profile silently
        // selects nothing — the same csv-split, lowercased semantics select-questions.mjs uses.
        const csv = (v) => String(v).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        const checks = { cloud: CLOUDS, category: CATEGORIES, layer: LAYERS, severity: SEVERITIES, tags: knownTags };
        for (const [key, allowed] of Object.entries(checks)) {
          if (profile.filters[key] === undefined) continue;
          const allowedSet = allowed instanceof Set ? allowed : new Set(allowed);
          for (const v of csv(profile.filters[key]))
            if (!allowedSet.has(v)) err(`${at}.filters.${key}: "${v}" does not match any known ${key}`);
        }
      }
    }

    if (profile.tier !== undefined && ![1, 2, 3].includes(profile.tier))
      err(`${at}.tier: ${JSON.stringify(profile.tier)} not in 1|2|3`);
    if (profile.target_type !== undefined && !TARGET_TYPES.includes(profile.target_type))
      err(`${at}.target_type: "${profile.target_type}" not in ${TARGET_TYPES.join('|')}`);
    if (profile.standards !== undefined) {
      if (!Array.isArray(profile.standards)) err(`${at}.standards: must be an array`);
      else for (const s of profile.standards) if (!STANDARDS.includes(s)) err(`${at}.standards: "${s}" not in ${STANDARDS.join('|')}`);
    }
    if (profile.notes !== undefined && typeof profile.notes !== 'string')
      err(`${at}.notes: must be a string`);
  }
}

// ---------------------------------------------------------------- tag hygiene

const editDistance = (a, b) => {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
  return dp[a.length][b.length];
};

const orphans = [...tagCounts.entries()].filter(([, c]) => c === 1).map(([t]) => t);
if (orphans.length)
  warn(
    `${orphans.length} of ${tagCounts.size} tag(s) used exactly once — a tag nothing else shares can't be selected on`,
    orphans
  );

const tagList = [...tagCounts.keys()].sort();
const nearDupes = [];
for (let i = 0; i < tagList.length; i++) {
  for (let j = i + 1; j < tagList.length; j++) {
    const [a, b] = [tagList[i], tagList[j]];
    const short = a.length <= b.length ? a : b;
    // "iam" vs "iam-policy" — only meaningful once the shared stem is long enough to be a word
    const prefixed = short.length >= 4 && (b.startsWith(`${a}-`) || a.startsWith(`${b}-`));
    const longEnough = Math.min(a.length, b.length) >= 5;
    const plural = longEnough && a.replace(/s$/, '') === b.replace(/s$/, '');
    const close = longEnough && editDistance(a, b) <= 1;
    if (prefixed || plural || close) nearDupes.push(`${a} / ${b}`);
  }
}
if (nearDupes.length)
  warn(`${nearDupes.length} near-duplicate tag pair(s) — confirm both are meant to be distinct`, nearDupes);

// ---------------------------------------------------------------- standards pack freshness (I7)

const STANDARDS_DIR = args['standards-dir'] ? args['standards-dir'] : join(SKILL_ROOT, 'standards');
const STALE_AFTER_DAYS = 365;
const VERIFIED_RE = /Last verified:\s*(\d{4}-\d{2}-\d{2})/;

try {
  const now = Date.now();
  for (const file of readdirSync(STANDARDS_DIR)) {
    if (!file.endsWith('.md')) continue;
    const text = readFileSync(join(STANDARDS_DIR, file), 'utf8');
    const m = VERIFIED_RE.exec(text);
    if (!m) {
      warn(`standards/${file}: no "Last verified: YYYY-MM-DD" header — can't assess freshness`);
      continue;
    }
    const verified = new Date(`${m[1]}T00:00:00Z`);
    const ageDays = Math.round((now - verified.getTime()) / 86_400_000);
    if (Number.isNaN(ageDays)) warn(`standards/${file}: unparseable "Last verified" date "${m[1]}"`);
    else if (ageDays > STALE_AFTER_DAYS)
      warn(`standards/${file}: last verified ${m[1]} (${ageDays} days ago) — re-verify cited IDs/limits before citing them`);
  }
} catch (e) {
  warn(`could not check standards pack freshness: ${e.message}`);
}

// ---------------------------------------------------------------- findings file (F2)

// Minimal JSON Schema subset: type, required, properties, additionalProperties, items,
// enum, pattern, minItems, minLength, $ref to #/$defs/*. Enough for our own schema, and
// far cheaper than taking on a dependency inside a skill that ships as a zip.
function validateAgainstSchema(value, schema, root, path, out) {
  if (schema.$ref) {
    const key = schema.$ref.replace('#/$defs/', '');
    return validateAgainstSchema(value, root.$defs[key], root, path, out);
  }

  const typeOf = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
  if (schema.type) {
    const want = Array.isArray(schema.type) ? schema.type : [schema.type];
    const got = typeOf(value);
    const ok = want.some((t) => (t === 'integer' ? Number.isInteger(value) : t === got));
    if (!ok) {
      out.push(`${path}: expected ${want.join('|')}, got ${got}`);
      return;
    }
  }
  if (schema.enum && !schema.enum.includes(value))
    out.push(`${path}: "${value}" not in ${schema.enum.join('|')}`);
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value))
    out.push(`${path}: "${value}" does not match /${schema.pattern}/`);
  if (schema.minLength !== undefined && typeof value === 'string' && value.length < schema.minLength)
    out.push(`${path}: shorter than minLength ${schema.minLength}`);

  if (typeOf(value) === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      out.push(`${path}: fewer than minItems ${schema.minItems}`);
    if (schema.items) value.forEach((v, i) => validateAgainstSchema(v, schema.items, root, `${path}[${i}]`, out));
  }

  if (typeOf(value) === 'object') {
    for (const r of schema.required || [])
      if (!(r in value)) out.push(`${path}: missing required property "${r}"`);
    for (const [k, v] of Object.entries(value)) {
      const sub = schema.properties?.[k];
      if (sub) validateAgainstSchema(v, sub, root, `${path}.${k}`, out);
      else if (schema.additionalProperties === false) out.push(`${path}: unexpected property "${k}"`);
      else if (typeof schema.additionalProperties === 'object')
        validateAgainstSchema(v, schema.additionalProperties, root, `${path}.${k}`, out);
    }
  }
}

if (args.findings) {
  const schemaPath = join(SKILL_ROOT, 'references', 'verdict-findings.schema.json');
  let schema, findings;
  try {
    schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  } catch (e) {
    err(`cannot read findings schema at ${schemaPath}: ${e.message}`);
  }
  try {
    findings = JSON.parse(readFileSync(args.findings, 'utf8'));
  } catch (e) {
    err(`cannot parse findings file ${args.findings}: ${e.message}`);
  }
  if (schema && findings) {
    const out = [];
    validateAgainstSchema(findings, schema, schema, '$', out);
    for (const m of out) err(`${args.findings} → ${m}`);

    // Rules the JSON Schema subset can't express, all of them straight out of rubric.md.
    const bankIds = new Set([...bank.map((q) => q.id), ...overlayIds]);
    const seenFindingIds = new Set();
    for (const [i, f] of (findings.findings || []).entries()) {
      const at = `${args.findings} → findings[${i}] (${f.id || i}${f.question_id ? ` ${f.question_id}` : ''})`;

      if (f.id) {
        if (seenFindingIds.has(f.id)) err(`${at}: duplicate finding id "${f.id}"`);
        seenFindingIds.add(f.id);
      }
      if (f.question_id && !bankIds.has(f.question_id))
        err(`${at}: question_id "${f.question_id}" is not in the bank`);
      if (!f.question_id && !f.standard_id) err(`${at}: needs a question_id or a standard_id`);
      if (f.verdict === 'PASS' && !(f.evidence || []).length)
        err(`${at}: PASS with no evidence — that is WARNING (unverified), not PASS`);
      if ((f.verdict === 'WARNING' || f.verdict === 'CRITICAL GAP') && !f.remediation)
        err(`${at}: ${f.verdict} with no remediation`);
      if (f.verdict === 'WARNING' && !f.reason)
        err(`${at}: WARNING with no reason — pick sub-optimal / fragile-under-growth / under-specified / not-observable`);
      if (f.verdict === 'CRITICAL GAP' && f.severity && f.severity !== 'critical' && !f.escalation)
        err(`${at}: CRITICAL GAP on a "${f.severity}" question needs a one-sentence escalation note (rubric.md)`);
    }
  }
}

// ---------------------------------------------------------------- report

const verbose = args.flags.has('verbose');
for (const w of warnings) {
  console.warn(`WARN  ${w.msg}`);
  if (!w.detail?.length) continue;
  const shown = verbose ? w.detail : w.detail.slice(0, 8);
  console.warn(`      ${shown.join(', ')}`);
  if (!verbose && w.detail.length > shown.length)
    console.warn(`      …and ${w.detail.length - shown.length} more (--verbose to list)`);
}
for (const e of errors) console.error(`FAIL  ${e}`);

const overlayNote = overlayPaths.length ? ` + ${overlayIds.size} overlay questions from ${overlayPaths.length} pack(s)` : '';
const strict = args.flags.has('strict');
if (errors.length || (strict && warnings.length)) {
  console.error(
    `\n${errors.length} error(s), ${warnings.length} warning(s) across ${bank.length} questions${overlayNote}.`
  );
  process.exit(1);
}
console.log(`OK    ${bank.length} questions valid${overlayNote}, ${tagCounts.size} tags, ${warnings.length} warning(s).`);
