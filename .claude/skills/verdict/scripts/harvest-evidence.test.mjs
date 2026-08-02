#!/usr/bin/env node
// node --test scripts/harvest-evidence.test.mjs
//
// The harvester has two search backends (ripgrep and a pure-Node walk) that must agree.
// Every behavioural test runs against both, with ripgrep forced out of PATH for the second.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const HARVESTER = join(HERE, 'harvest-evidence.mjs');

const rgAvailable = spawnSync('rg', ['--version'], { encoding: 'utf8' }).status === 0;
// PATH is emptied to force the fallback; node itself is invoked by absolute path.
const BACKENDS = [...(rgAvailable ? [['ripgrep', {}]] : []), ['node', { PATH: '', Path: '' }]];

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-harvest-'));
  mkdirSync(join(dir, 'iam'));
  mkdirSync(join(dir, 'generated'));
  mkdirSync(join(dir, 'node_modules'));
  writeFileSync(
    join(dir, 'iam', 'role.tf'),
    ['data "aws_iam_policy_document" "x" {', '  statement {', '    actions = ["*"]', '  }', '}', '', 'resource "aws_iam_user" "legacy" {}'].join('\n')
  );
  writeFileSync(join(dir, 'node_modules', 'dep.tf'), 'resource "aws_iam_user" "vendored" {}');
  writeFileSync(join(dir, 'generated', 'dep.tf'), 'resource "aws_iam_user" "generated" {}');
  writeFileSync(join(dir, '.gitignore'), 'generated/\n');
  return dir;
}

const run = (target, env, ...args) => {
  const r = spawnSync(process.execPath, [HARVESTER, '--target', target, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { out: r.stdout ?? '', err: r.stderr ?? '', code: r.status };
};

const harvestJson = (target, env, ...args) => {
  const r = run(target, env, '--format', 'json', ...args);
  assert.equal(r.code, 0, r.err);
  return JSON.parse(r.out);
};
const hitFiles = (q) => q.patterns.flatMap((p) => p.terms.flatMap((t) => t.hits.map((h) => h.file)));

for (const [name, env] of BACKENDS) {
  test(`[${name}] finds a signal and reports it as file:line`, () => {
    const doc = harvestJson(fixture(), env, '--id', 'SEC-002');
    const q = doc.questions.find((x) => x.id === 'SEC-002');
    assert.ok(q.hit_count > 0, 'aws_iam_user should have been found');
    const hit = q.patterns.flatMap((p) => p.terms).find((t) => t.term === 'aws_iam_user').hits[0];
    assert.equal(hit.file, 'iam/role.tf');
    assert.equal(hit.line, 7);
    assert.match(hit.excerpt, /aws_iam_user/);
  });

  test(`[${name}] skips node_modules and .gitignored directories`, () => {
    const doc = harvestJson(fixture(), env, '--id', 'SEC-002');
    const files = hitFiles(doc.questions[0]);
    assert.ok(files.length > 0);
    for (const f of files) {
      assert.ok(!f.includes('node_modules'), `${f} should have been skipped`);
      assert.ok(!f.includes('generated'), `${f} is .gitignored and should have been skipped`);
    }
  });

  test(`[${name}] separates hits, no-signal, and non-greppable questions`, () => {
    const md = run(fixture(), env, '--category', 'security', '--severity', 'critical', '--limit', '8');
    assert.equal(md.code, 0, md.err);
    assert.match(md.out, /## Questions with candidate evidence \(\d+\)/);
    assert.match(md.out, /## No signal found \(\d+\)/);
    assert.match(md.out, /lead\*\*, not a verdict/);
  });
}

test('the two backends agree on which files matched', { skip: !rgAvailable }, () => {
  const dir = fixture();
  const rg = harvestJson(dir, {}, '--id', 'SEC-001,SEC-002');
  const node = harvestJson(dir, { PATH: '', Path: '' }, '--id', 'SEC-001,SEC-002');
  assert.equal(rg.tool, 'ripgrep');
  assert.equal(node.tool, 'node');
  const files = (doc) => [...new Set(doc.questions.flatMap(hitFiles))].sort();
  assert.deepEqual(files(rg), files(node));
});

test('--from-selection accepts selector JSON on stdin', () => {
  const dir = fixture();
  const sel = spawnSync(process.execPath, [join(HERE, 'select-questions.mjs'), '--id', 'SEC-002', '--json'], {
    encoding: 'utf8',
  });
  const r = spawnSync(
    process.execPath,
    [HARVESTER, '--target', dir, '--from-selection', '-', '--format', 'json'],
    { encoding: 'utf8', input: sel.stdout }
  );
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(
    JSON.parse(r.stdout).questions.map((q) => q.id),
    ['SEC-002']
  );
});

test('--max-hits caps how much lands in context', () => {
  const dir = fixture();
  const doc = harvestJson(dir, {}, '--id', 'SEC-001', '--max-hits', '1');
  for (const p of doc.questions[0].patterns)
    for (const t of p.terms) assert.ok(t.hits.length <= 1, `${t.term} returned ${t.hits.length} hits`);
});

test('a missing --target fails loudly', () => {
  const r = spawnSync(process.execPath, [HARVESTER, '--target', join(tmpdir(), 'definitely-not-here')], {
    encoding: 'utf8',
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--target is required/);
});
