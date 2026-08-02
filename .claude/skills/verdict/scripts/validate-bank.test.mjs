#!/usr/bin/env node
// node --test scripts/validate-bank.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const VALIDATOR = join(HERE, 'validate-bank.mjs');
const EXAMPLES = join(HERE, '..', '..', '..', '..', 'examples');

const run = (...args) => {
  const r = spawnSync(process.execPath, [VALIDATOR, ...args], { encoding: 'utf8' });
  return { out: r.stdout ?? '', err: r.stderr ?? '', code: r.status };
};

const GOOD = {
  id: 'SEC-901',
  category: 'security',
  cloud: ['any'],
  layer: 'identity',
  tags: ['iam', 'least-privilege'],
  question: 'Is this a well-formed question about scoping?',
  signals: { aws: 'aws_iam_policy, "Action": "*"' },
  severity: 'critical',
};

const tmpBank = (questions) => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-bank-'));
  const path = join(dir, 'questions.json');
  writeFileSync(path, JSON.stringify(questions, null, 2));
  return path;
};

test('the shipped bank is valid', () => {
  const r = run();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^OK/m);
});

test('--strict turns warnings into a failure', () => {
  // orphan tag "solitary" — a warning, not an error
  const bank = tmpBank([GOOD, { ...GOOD, id: 'SEC-902', tags: ['solitary'], severity: 'high' }]);
  assert.equal(run('--bank', bank).code, 0);
  assert.equal(run('--bank', bank, '--strict').code, 1);
});

test('rejects a duplicate id', () => {
  const r = run('--bank', tmpBank([GOOD, { ...GOOD }]));
  assert.equal(r.code, 1);
  assert.match(r.err, /duplicate id/);
});

test('rejects an id prefix that contradicts the category', () => {
  const r = run('--bank', tmpBank([{ ...GOOD, id: 'REL-901' }]));
  assert.equal(r.code, 1);
  assert.match(r.err, /prefix "REL" implies category "reliability"/);
});

test('rejects values outside the documented enums', () => {
  const r = run(
    '--bank',
    tmpBank([{ ...GOOD, layer: 'quantum', severity: 'catastrophic', cloud: ['oracle'] }])
  );
  assert.equal(r.code, 1);
  assert.match(r.err, /layer "quantum"/);
  assert.match(r.err, /severity "catastrophic"/);
  assert.match(r.err, /cloud "oracle"/);
});

test('rejects extra and missing fields', () => {
  const { signals, ...noSignals } = GOOD;
  const r = run('--bank', tmpBank([{ ...noSignals, owner: 'platform' }]));
  assert.equal(r.code, 1);
  assert.match(r.err, /missing field "signals"/);
  assert.match(r.err, /unexpected field "owner"/);
});

test('rejects "any" mixed with a specific cloud', () => {
  const r = run('--bank', tmpBank([{ ...GOOD, cloud: ['aws', 'any'] }]));
  assert.equal(r.code, 1);
  assert.match(r.err, /"any" is redundant/);
});

test('rejects signals that is a string rather than a per-cloud map', () => {
  const r = run('--bank', tmpBank([{ ...GOOD, signals: 'aws_iam_policy' }]));
  assert.equal(r.code, 1);
  assert.match(r.err, /"signals" must be an object keyed by cloud/);
});

test('rejects an unknown signals key and an empty signals value', () => {
  const r = run('--bank', tmpBank([{ ...GOOD, signals: { oracle: 'x', aws: '  ' } }]));
  assert.equal(r.code, 1);
  assert.match(r.err, /signals key "oracle" not in/);
  assert.match(r.err, /signals\.aws must be a non-trivial string/);
});

test('warns when a single-cloud question has no matching or "any" signals key', () => {
  const r = run('--bank', tmpBank([{ ...GOOD, cloud: ['aws'], signals: { azure: 'azurerm_thing' } }]));
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /cloud is \["aws"\] but signals has no "aws" or "any" key/);
});

test('accepts a valid mappings field and rejects malformed ones', () => {
  const ok = run('--bank', tmpBank([{ ...GOOD, mappings: { 'nist-800-53': ['AC-6'], soc2: ['CC6.1'] } }]));
  assert.equal(ok.code, 0, ok.err);

  const bad = run(
    '--bank',
    tmpBank([{ ...GOOD, mappings: { 'nist-800-53': ['not-a-control'], wibble: ['X'] } }])
  );
  assert.equal(bad.code, 1);
  assert.match(bad.err, /does not match the expected format for nist-800-53/);
  assert.match(bad.err, /mappings key "wibble" not in/);
});

test('overlay: accepts a distinct prefix, rejects one colliding with a bank category', () => {
  const good = tmpBank([{ ...GOOD, id: 'ORG-001' }]);
  const okRun = run('--overlay', good);
  assert.equal(okRun.code, 0, okRun.err);
  assert.match(okRun.out, /\+ 1 overlay questions from 1 pack/);

  const collides = tmpBank([{ ...GOOD, id: 'SEC-901' }]);
  const badRun = run('--overlay', collides);
  assert.equal(badRun.code, 1);
  assert.match(badRun.err, /overlay id prefix "SEC" collides with a bank category prefix/);
});

test('overlay: an id colliding with an existing bank id is a duplicate, not a fresh entry', () => {
  const r = run('--overlay', tmpBank([{ ...GOOD, id: 'SEC-001' }]));
  assert.equal(r.code, 1);
  assert.match(r.err, /duplicate id/);
});

test('the shipped overlay example is valid against the bank', () => {
  const r = run('--overlay', join(EXAMPLES, 'overlay-example.json'));
  assert.equal(r.code, 0, r.err);
});

// ---------------------------------------------------------------- I7: standards freshness

test('the shipped standards packs all carry a fresh "Last verified" header', () => {
  const r = run();
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.err, /Last verified/);
});

// ---------------------------------------------------------------- F3: profiles.json

test('the shipped profiles.json is valid', () => {
  const r = run();
  assert.equal(r.code, 0, r.err);
});

const tmpProfiles = (profiles) => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-profiles-'));
  const path = join(dir, 'profiles.json');
  writeFileSync(path, JSON.stringify(profiles, null, 2));
  return path;
};

test('rejects a profile with no description, and an unknown filter key', () => {
  const r = run('--profiles', tmpProfiles({ x: { filters: { wibble: 'y' } } }));
  assert.equal(r.code, 1);
  assert.match(r.err, /missing a non-empty "description"/);
  assert.match(r.err, /unknown filter key "wibble"/);
});

test('rejects filter values that do not resolve against real categories/tags/severities', () => {
  const r = run('--profiles', tmpProfiles({ x: { description: 'd', filters: { severity: 'critical,bogus', tags: 'not-a-real-tag' } } }));
  assert.equal(r.code, 1);
  assert.match(r.err, /filters\.severity: "bogus" does not match any known severity/);
  assert.match(r.err, /filters\.tags: "not-a-real-tag" does not match any known tags/);
});

test('accepts a profile using a tag that only exists in a validated overlay', () => {
  const overlay = tmpBank([{ ...GOOD, id: 'ORG-001', tags: ['org-only-tag'] }]);
  const r = run('--overlay', overlay, '--profiles', tmpProfiles({ x: { description: 'd', filters: { tags: 'org-only-tag' } } }));
  assert.equal(r.code, 0, r.err);
});

test('rejects an out-of-range tier and an unknown target_type/standard', () => {
  const r = run(
    '--profiles',
    tmpProfiles({ x: { description: 'd', tier: 7, target_type: 'nonsense', standards: ['not-real'] } })
  );
  assert.equal(r.code, 1);
  assert.match(r.err, /\.tier: 7 not in 1\|2\|3/);
  assert.match(r.err, /\.target_type: "nonsense" not in/);
  assert.match(r.err, /\.standards: "not-real" not in/);
});

test('warns on a stale or missing "Last verified" header', () => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-standards-'));
  writeFileSync(join(dir, 'old.md'), '# Old pack\n\nVersion: X · Last verified: 2020-01-01\n');
  writeFileSync(join(dir, 'nodate.md'), '# No date\n\nNo header here.\n');
  const r = run('--standards-dir', dir);
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /old\.md: last verified 2020-01-01 \(\d+ days ago\)/);
  assert.match(r.err, /nodate\.md: no "Last verified: YYYY-MM-DD" header/);
});

test('accepts the valid findings fixtures', () => {
  for (const f of ['verdict-2026-07-01.json', 'verdict-2026-08-01.json']) {
    const r = run('--findings', join(EXAMPLES, f));
    assert.equal(r.code, 0, `${f}: ${r.err}`);
  }
});

test('rejects the invalid findings fixture, naming each defect', () => {
  const r = run('--findings', join(EXAMPLES, 'invalid-findings.json'));
  assert.equal(r.code, 1);
  for (const expected of [
    /meta\.date/, // 01-08-2026 fails the date pattern
    /meta\.tier: "4" not in 1\|2\|3/,
    /PASS with no evidence/,
    /duplicate finding id/,
    /question_id "ZZZ-999" is not in the bank/,
    /escalation note/,
    /needs a question_id or a standard_id/,
    /not in PASS\|WARNING\|CRITICAL GAP\|N\/A/,
  ])
    assert.match(r.err, expected);
});
