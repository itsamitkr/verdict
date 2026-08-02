#!/usr/bin/env node
// node --test scripts/select-questions.test.mjs
//
// The selector is a CLI with top-level side effects, so it is exercised as a child process —
// that also means these tests cover argument parsing and exit codes, not just the filtering.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SELECTOR = join(HERE, 'select-questions.mjs');
const BANK = JSON.parse(readFileSync(join(HERE, '..', 'questions.json'), 'utf8'));

const run = (...args) => {
  const r = spawnSync(process.execPath, [SELECTOR, ...args], { encoding: 'utf8' });
  return { stdout: r.stdout, stderr: r.stderr, code: r.status };
};
const runJson = (...args) => {
  const r = run(...args, '--json');
  assert.equal(r.code, 0, `selector exited ${r.code}: ${r.stderr}`);
  return JSON.parse(r.stdout);
};

test('--cloud OR-matches the named cloud and always includes "any"', () => {
  const got = runJson('--cloud', 'aws');
  assert.ok(got.length > 0);
  for (const q of got)
    assert.ok(
      q.cloud.includes('aws') || q.cloud.includes('any'),
      `${q.id} has cloud ${q.cloud.join('/')} but matched --cloud aws`
    );

  const expected = BANK.filter((q) => q.cloud.includes('aws') || q.cloud.includes('any')).length;
  assert.equal(got.length, expected);

  // and it genuinely excludes something — azure/gcp/onprem-only questions
  const azureOnly = BANK.filter((q) => q.cloud.includes('azure') && !q.cloud.includes('aws'));
  assert.ok(azureOnly.length > 0, 'fixture assumption: bank has azure-only questions');
  for (const q of azureOnly) assert.ok(!got.some((g) => g.id === q.id), `${q.id} leaked into --cloud aws`);
});

test('--cloud accepts multiple values as OR', () => {
  const aws = runJson('--cloud', 'aws').map((q) => q.id);
  const both = runJson('--cloud', 'aws,azure').map((q) => q.id);
  assert.ok(both.length >= aws.length);
  for (const id of aws) assert.ok(both.includes(id));
});

test('filters AND across flags', () => {
  const got = runJson('--cloud', 'aws', '--category', 'security', '--severity', 'critical');
  assert.ok(got.length > 0);
  for (const q of got) {
    assert.equal(q.category, 'security');
    assert.equal(q.severity, 'critical');
    assert.ok(q.cloud.includes('aws') || q.cloud.includes('any'));
  }
  const expected = BANK.filter(
    (q) =>
      (q.cloud.includes('aws') || q.cloud.includes('any')) &&
      q.category === 'security' &&
      q.severity === 'critical'
  ).length;
  assert.equal(got.length, expected);
});

test('--layer and --tags filter OR-within, AND-across', () => {
  const got = runJson('--layer', 'identity,network', '--tags', 'iam');
  for (const q of got) {
    assert.ok(['identity', 'network'].includes(q.layer));
    assert.ok(q.tags.includes('iam'));
  }
});

test('--limit keeps the highest-severity questions first', () => {
  const all = runJson('--category', 'security');
  const limited = runJson('--category', 'security', '--limit', '5');
  assert.equal(limited.length, 5);

  const rank = { critical: 0, high: 1, medium: 2 };
  for (let i = 1; i < limited.length; i++)
    assert.ok(rank[limited[i].severity] >= rank[limited[i - 1].severity], 'not severity-ordered');

  // nothing kept may outrank something dropped
  const keptIds = new Set(limited.map((q) => q.id));
  const worstKept = Math.max(...limited.map((q) => rank[q.severity]));
  const droppedBetter = all.filter((q) => !keptIds.has(q.id) && rank[q.severity] < worstKept);
  assert.equal(droppedBetter.length, 0, `dropped higher-severity: ${droppedBetter.map((q) => q.id)}`);
});

test('--limit prints a truncation note in markdown mode', () => {
  const r = run('--category', 'security', '--limit', '5');
  assert.equal(r.code, 0);
  assert.match(r.stdout, /Truncated:/);
  assert.match(r.stdout, /of \d+ matched \(limited\)/);
});

test('--id matches exactly and ignores other filters', () => {
  const got = runJson('--id', 'SEC-001,REL-005', '--category', 'cost');
  assert.deepEqual(
    got.map((q) => q.id).sort(),
    ['REL-005', 'SEC-001']
  );
});

test('--id is case-insensitive', () => {
  const got = runJson('--id', 'sec-001');
  assert.deepEqual(got.map((q) => q.id), ['SEC-001']);
});

test('--id warns about ids that are not in the bank and exits non-zero', () => {
  const r = run('--id', 'SEC-001,NOPE-999', '--json');
  assert.equal(r.code, 1, 'unknown ids must fail the run, not just warn');
  assert.match(r.stderr, /no such id\(s\).*nope-999/i);
  assert.deepEqual(JSON.parse(r.stdout).map((q) => q.id), ['SEC-001']);
});

test('no matches produces a hint rather than an empty document', () => {
  const r = run('--tags', 'definitely-not-a-real-tag');
  assert.equal(r.code, 0);
  assert.match(r.stdout, /No questions matched/);
});

test('--stats and --list-tags succeed and cover the whole bank', () => {
  const stats = run('--stats');
  assert.equal(stats.code, 0);
  assert.match(stats.stdout, new RegExp(`Total questions: ${BANK.length}`));
  assert.match(stats.stdout, /By cloud:/);
  // I6: cloud is an array field — the flattened tally must count occurrences, not stringify arrays
  const cloudBlock = stats.stdout.split('By cloud:')[1];
  assert.match(cloudBlock, /\bany\s+\d+/);
  assert.doesNotMatch(cloudBlock, /\[/, '--stats printed a raw array instead of a flattened tally');

  const tags = run('--list-tags');
  assert.equal(tags.code, 0);
  const uniqueTags = new Set(BANK.flatMap((q) => q.tags));
  assert.match(tags.stdout, new RegExp(`^${uniqueTags.size} tags:`, 'm'));
});

test('resolves the bank relative to itself, not to the working directory', () => {
  // I1: installed as a user skill the CWD is never the repo root
  const r = spawnSync(process.execPath, [SELECTOR, '--id', 'SEC-001', '--json'], {
    encoding: 'utf8',
    cwd: tmpdir(),
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout)[0].id, 'SEC-001');
});

// ---------------------------------------------------------------- I2: per-cloud signals

test('markdown only shows the matched cloud keys (plus any) when --cloud is given', () => {
  const r = run('--id', 'SEC-001', '--cloud', 'aws');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /_look for \(aws\):_/);
  assert.doesNotMatch(r.stdout, /_look for \(azure\):_/);
  assert.doesNotMatch(r.stdout, /_look for \(gcp\):_/);
});

test('markdown shows every signals key when --cloud is not given', () => {
  const r = run('--id', 'SEC-001');
  assert.equal(r.code, 0, r.stderr);
  for (const cloud of ['aws', 'azure', 'gcp']) assert.match(r.stdout, new RegExp(`_look for \\(${cloud}\\):_`));
});

test('--json carries the full per-cloud signals object untouched', () => {
  const [q] = runJson('--id', 'SEC-001');
  assert.equal(typeof q.signals, 'object');
  assert.ok(q.signals.aws && q.signals.azure && q.signals.gcp);
});

// ---------------------------------------------------------------- I6: polish

test('--exclude-tags drops questions carrying any of the excluded tags (AND-NOT)', () => {
  const withTag = runJson('--tags', 'landing-zone');
  assert.ok(withTag.length > 0, 'fixture assumption: some questions are tagged landing-zone');
  const excluded = runJson('--exclude-tags', 'landing-zone');
  for (const q of withTag) assert.ok(!excluded.some((e) => e.id === q.id), `${q.id} should have been excluded`);
});

test('--min-severity keeps the floor and everything more severe, drops the rest', () => {
  const got = runJson('--category', 'security', '--min-severity', 'high');
  assert.ok(got.length > 0);
  for (const q of got) assert.ok(['critical', 'high'].includes(q.severity), `${q.id} is ${q.severity}`);
  const mediums = BANK.filter((q) => q.category === 'security' && q.severity === 'medium');
  for (const q of mediums) assert.ok(!got.some((g) => g.id === q.id), `${q.id} (medium) leaked past the floor`);
});

test('--min-severity applies before --limit, so limit never drops something the floor kept implicitly', () => {
  const r = run('--category', 'security', '--min-severity', 'critical', '--limit', '2');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Truncated: \d+ matching questions were dropped by --limit 2 \(\d+ critical\)/);
});

test('an invalid --min-severity value fails loudly', () => {
  const r = run('--min-severity', 'nonsense', '--json');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--min-severity must be one of/);
});

test('truncation note reports which severities were dropped', () => {
  const r = run('--category', 'security', '--limit', '3');
  assert.match(r.stdout, /Truncated: \d+ matching questions were dropped by --limit 3 \([^)]+\)/);
});

// ---------------------------------------------------------------- F3: profiles

test('--profile loads its filters as defaults', () => {
  const got = runJson('--profile', 'quick-security');
  assert.ok(got.length > 0);
  for (const q of got) {
    assert.equal(q.category, 'security');
    assert.ok(['critical', 'high'].includes(q.severity));
  }
});

test('an explicit CLI flag overrides the profile default for that flag', () => {
  const got = runJson('--profile', 'quick-security', '--category', 'reliability');
  assert.ok(got.length > 0);
  for (const q of got) assert.equal(q.category, 'reliability');
});

test('an unknown profile lists the available ones and fails', () => {
  const r = run('--profile', 'not-a-real-profile', '--json');
  assert.equal(r.code, 1);
  assert.match(r.stderr, /Unknown profile/);
  assert.match(r.stderr, /quick-security/);
});

// ---------------------------------------------------------------- F6: overlays

test('--overlay merges the org overlay pack into the selectable bank', () => {
  const overlay = join(HERE, '..', '..', '..', '..', 'examples', 'overlay-example.json');
  const got = runJson('--overlay', overlay, '--tags', 'org-standard');
  assert.equal(got.length, 4);
  assert.ok(got.every((q) => q.id.startsWith('ORG-')));
});

test('--overlay id colliding with a bank id is skipped with a warning, not silently merged', () => {
  const overlay = join(HERE, '..', '..', '..', '..', 'examples', 'overlay-example.json');
  const r = run('--overlay', overlay, '--id', 'SEC-001', '--json');
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'SEC-001');
});

// ---------------------------------------------------------------- F5: mappings

test('mappings are hidden by default and included with --with-mappings', () => {
  const withoutFlag = runJson('--id', 'SEC-001');
  assert.equal(withoutFlag[0].mappings, undefined);

  const withFlag = runJson('--id', 'SEC-001', '--with-mappings');
  assert.ok(withFlag[0].mappings);

  const md = run('--id', 'SEC-001', '--with-mappings');
  assert.match(md.stdout, /_mappings:_/);
});
