#!/usr/bin/env node
// node --test scripts/score.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'score.mjs');
const EXAMPLES = join(HERE, '..', '..', '..', '..', 'examples');

const run = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { out: r.stdout ?? '', err: r.stderr ?? '', code: r.status };
};

const doc = (findings) => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-score-'));
  const path = join(dir, 'findings.json');
  writeFileSync(path, JSON.stringify({ meta: { date: '2026-01-01', target: 't', tier: 1, question_set: { count: findings.length } }, findings }));
  return path;
};

const f = (category, verdict, severity, extra = {}) => ({
  id: `F-${Math.random().toString(36).slice(2, 6)}`, title: 't', category, verdict, severity, ...extra,
});

test('N/A findings are excluded from both numerator and denominator', () => {
  const withNA = run('--input', doc([f('security', 'PASS', 'medium'), f('security', 'N/A', 'critical')]), '--format', 'json');
  const withoutNA = run('--input', doc([f('security', 'PASS', 'medium')]), '--format', 'json');
  const a = JSON.parse(withNA.out).categories[0];
  const b = JSON.parse(withoutNA.out).categories[0];
  assert.equal(a.score, b.score);
  assert.equal(a.applicable, 1);
});

test('a single PASS scores 100%, a single CRITICAL GAP scores 0%', () => {
  const pass = JSON.parse(run('--input', doc([f('security', 'PASS', 'high')]), '--format', 'json').out);
  assert.equal(pass.categories[0].score, 100);

  const gap = JSON.parse(run('--input', doc([f('security', 'CRITICAL GAP', 'high')]), '--format', 'json').out);
  assert.equal(gap.categories[0].score, 0);
});

test('WARNING contributes half credit, weighted by severity', () => {
  // one critical WARNING (weight 5, value 0.5 = 2.5) alongside one critical PASS (weight 5, value 5)
  // => (2.5 + 5) / (5 + 5) = 75%
  const r = JSON.parse(
    run('--input', doc([f('security', 'WARNING', 'critical', { reason: 'under-specified' }), f('security', 'PASS', 'critical')]), '--format', 'json').out
  );
  assert.equal(r.categories[0].score, 75);
});

test('higher severity weighs more heavily than lower severity', () => {
  // one critical CRITICAL GAP (weight 5) outweighs one medium PASS (weight 1): mostly 0
  const r = JSON.parse(
    run('--input', doc([f('security', 'CRITICAL GAP', 'critical'), f('security', 'PASS', 'medium')]), '--format', 'json').out
  );
  // (5*0 + 1*1) / (5+1) = 16.67% -> 17%
  assert.equal(r.categories[0].score, 17);
});

test('an open CRITICAL GAP caps the category at 79% even if the weighted score would be higher', () => {
  // nine critical PASSes and one medium CRITICAL GAP: weighted score is in the high 90s
  const findings = [
    ...Array.from({ length: 9 }, () => f('security', 'PASS', 'critical')),
    f('security', 'CRITICAL GAP', 'medium'),
  ];
  const r = JSON.parse(run('--input', doc(findings), '--format', 'json').out);
  assert.ok(r.categories[0].hasOpenCriticalGap);
  assert.equal(r.categories[0].score, 79);
});

test('a category with only N/A findings scores null, not 0 or 100', () => {
  const r = JSON.parse(run('--input', doc([f('cost', 'N/A', 'medium')]), '--format', 'json').out);
  assert.equal(r.categories[0].score, null);
});

test('a finding missing severity falls back to weight 1', () => {
  const withSev = JSON.parse(run('--input', doc([f('security', 'PASS', 'medium')]), '--format', 'json').out);
  const noSev = JSON.parse(run('--input', doc([{ id: 'F-1', title: 't', category: 'security', verdict: 'PASS' }]), '--format', 'json').out);
  assert.equal(withSev.categories[0].score, noSev.categories[0].score);
});

test('overall aggregates across all categories', () => {
  const r = JSON.parse(
    run('--input', doc([f('security', 'PASS', 'high'), f('reliability', 'CRITICAL GAP', 'high')]), '--format', 'json').out
  );
  assert.equal(r.overall.applicable, 2);
  assert.equal(r.overall.score, 50); // (3*1 + 3*0) / 6
});

test('table format renders a markdown table with the standing caveat', () => {
  const r = run('--input', doc([f('security', 'PASS', 'high')]));
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /\| Category \| Score \|/);
  assert.match(r.out, /\| security \| \d+% \|/);
  assert.match(r.out, /\| overall \| \d+% \|/);
  assert.match(r.out, /compares this system to itself over time/i);
});

test('runs against the shipped example fixture', () => {
  const r = run('--input', join(EXAMPLES, 'verdict-2026-08-01.json'));
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /\| overall \|/);
});

test('rejects a findings file with no "findings" array', () => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-score-bad-'));
  const path = join(dir, 'bad.json');
  writeFileSync(path, JSON.stringify({ hello: 'world' }));
  const r = run('--input', path);
  assert.equal(r.code, 1);
  assert.match(r.err, /no "findings" array/);
});
