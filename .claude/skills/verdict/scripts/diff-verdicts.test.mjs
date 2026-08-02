#!/usr/bin/env node
// node --test scripts/diff-verdicts.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIFF = join(HERE, 'diff-verdicts.mjs');
const EXAMPLES = join(HERE, '..', '..', '..', '..', 'examples');

const run = (...args) => {
  const r = spawnSync(process.execPath, [DIFF, ...args], { encoding: 'utf8' });
  return { out: r.stdout ?? '', err: r.stderr ?? '', code: r.status };
};

const doc = (findings, meta = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-diff-'));
  const path = join(dir, 'findings.json');
  writeFileSync(
    path,
    JSON.stringify({
      meta: { date: '2026-01-01', target: 't', tier: 1, question_set: { count: findings.length }, ...meta },
      findings,
    })
  );
  return path;
};

const f = (question_id, verdict, extra = {}) => ({
  id: `F-${String(Math.abs(question_id.split('-')[1])).padStart(3, '0')}`,
  question_id,
  title: `${question_id} finding`,
  category: 'security',
  verdict,
  ...extra,
});

const diffJson = (before, after) => {
  const r = run('--baseline', doc(before), '--current', doc(after), '--format', 'json');
  assert.equal(r.code, 0, r.err);
  return JSON.parse(r.out);
};

test('classifies each kind of movement', () => {
  const d = diffJson(
    [f('SEC-001', 'PASS'), f('SEC-002', 'CRITICAL GAP'), f('SEC-003', 'WARNING'), f('SEC-004', 'CRITICAL GAP'), f('SEC-005', 'WARNING'), f('SEC-006', 'PASS')],
    [f('SEC-001', 'CRITICAL GAP'), f('SEC-002', 'PASS'), f('SEC-003', 'CRITICAL GAP'), f('SEC-004', 'WARNING'), f('SEC-005', 'WARNING'), f('SEC-007', 'WARNING')]
  );
  const by = Object.fromEntries(d.changes.map((c) => [c.key, c.change]));
  assert.equal(by['SEC-001'], 'regressed');
  assert.equal(by['SEC-002'], 'resolved');
  assert.equal(by['SEC-003'], 'worsened');
  assert.equal(by['SEC-004'], 'improved');
  assert.equal(by['SEC-007'], 'new');
  assert.equal(by['SEC-006'], 'not-reassessed');
  assert.equal(d.counts.unchanged, 1); // SEC-005
  assert.ok(!('SEC-005' in by), 'unchanged findings are omitted unless asked for');
});

test('N/A counts as passing, so WARNING → N/A is resolved, not a regression', () => {
  const d = diffJson([f('SEC-001', 'WARNING')], [f('SEC-001', 'N/A')]);
  assert.equal(d.changes[0].change, 'resolved');
});

test('pairs multiple findings on one question by evidence file', () => {
  const ev = (file) => ({ evidence: [{ file }] });
  const d = diffJson(
    [f('SEC-001', 'CRITICAL GAP', ev('a.tf')), f('SEC-001', 'PASS', ev('b.tf'))],
    [f('SEC-001', 'PASS', ev('a.tf')), f('SEC-001', 'CRITICAL GAP', ev('b.tf'))]
  );
  const byResource = Object.fromEntries(d.changes.map((c) => [c.resource, c.change]));
  assert.equal(byResource['a.tf'], 'resolved');
  assert.equal(byResource['b.tf'], 'regressed');
});

test('markdown output leads with regressions and warns on a tier change', () => {
  const r = run(
    '--baseline',
    doc([f('SEC-001', 'PASS'), f('SEC-002', 'CRITICAL GAP')], { tier: 3, date: '2026-07-01' }),
    '--current',
    doc([f('SEC-001', 'CRITICAL GAP'), f('SEC-002', 'PASS')], { tier: 1 })
  );
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /## Delta since 2026-07-01/);
  assert.match(r.out, /Criticality tier changed \(Tier 3 → Tier 1\)/);
  const [regressed, resolved] = ['### 🔴 Regressed (1)', '### ✅ Resolved (1)'].map((h) => r.out.indexOf(h));
  assert.ok(regressed > -1 && resolved > -1, 'both sections should render');
  assert.ok(regressed < resolved, 'regressions must come before resolutions');
  assert.match(r.out, /moved in the wrong direction/);
});

test('runs against the shipped example pair', () => {
  const r = run(
    '--baseline',
    join(EXAMPLES, 'verdict-2026-07-01.json'),
    '--current',
    join(EXAMPLES, 'verdict-2026-08-01.json')
  );
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Regressed \(1\)/);
  assert.match(r.out, /Not re-assessed \(1\)/);
});

test('missing arguments exit non-zero', () => {
  assert.equal(run('--baseline', 'only-one.json').code, 1);
});

test('a file with no findings array is rejected rather than silently diffed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-diff-'));
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, JSON.stringify({ hello: 'world' }));
  const r = run('--baseline', bad, '--current', doc([f('SEC-001', 'PASS')]));
  assert.equal(r.code, 1);
  assert.match(r.err, /no "findings" array/);
});
