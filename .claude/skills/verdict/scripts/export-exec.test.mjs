#!/usr/bin/env node
// node --test scripts/export-exec.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'export-exec.mjs');
const EXAMPLES = join(HERE, '..', '..', '..', '..', 'examples');

const run = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { out: r.stdout ?? '', err: r.stderr ?? '', code: r.status };
};

const doc = (findings, meta = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-exec-'));
  const path = join(dir, 'findings.json');
  writeFileSync(
    path,
    JSON.stringify({
      meta: { date: '2026-08-01', target: 'acme/payments', tier: 1, question_set: { count: findings.length }, ...meta },
      findings,
    })
  );
  return path;
};

const f = (verdict, severity, impact) => ({
  id: `F-${Math.random().toString(36).slice(2, 6)}`, title: 't', category: 'security', verdict, severity, impact,
});

test('produces self-contained HTML with no scripts or external requests', () => {
  const r = run('--input', doc([f('CRITICAL GAP', 'critical', 'Bad thing happens.')]));
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^<!doctype html>/i);
  assert.doesNotMatch(r.out, /<script/i);
  assert.doesNotMatch(r.out, /https?:\/\//i);
  assert.doesNotMatch(r.out, /cdn\./i);
});

test('severity cards count each verdict correctly', () => {
  const r = run(
    '--input',
    doc([f('CRITICAL GAP', 'critical', 'x'), f('CRITICAL GAP', 'high', 'y'), f('WARNING', 'medium', 'z'), f('PASS', 'high', null), f('N/A', 'medium', null)])
  );
  assert.match(r.out, /<div class="card-count">2<\/div>\s*<div class="card-label">Critical Gap/);
  assert.match(r.out, /<div class="card-count">1<\/div>\s*<div class="card-label">Warning/);
  assert.match(r.out, /<div class="card-count">1<\/div>\s*<div class="card-label">Pass/);
  assert.match(r.out, /<div class="card-count">1<\/div>\s*<div class="card-label">N\/A/);
});

test('top risks are CRITICAL GAP first, ordered before WARNING, capped at 3', () => {
  const findings = [
    f('WARNING', 'critical', 'warn one'),
    f('CRITICAL GAP', 'high', 'critical one'),
    f('CRITICAL GAP', 'critical', 'critical two'),
    f('CRITICAL GAP', 'medium', 'critical three'),
    f('CRITICAL GAP', 'high', 'critical four - should be cut'),
  ];
  const r = run('--input', doc(findings));
  const risksBlock = r.out.split('<h2>Top risks</h2>')[1].split('</ol>')[0];
  const items = [...risksBlock.matchAll(/<li>.*?<\/li>/gs)];
  assert.equal(items.length, 3);
  for (const item of items) assert.match(item[0], /CRITICAL GAP/);
  assert.doesNotMatch(risksBlock, /warn one/);
});

test('findings with no impact statement are skipped from top risks', () => {
  const r = run('--input', doc([f('CRITICAL GAP', 'critical', null)]));
  assert.match(r.out, /No CRITICAL GAP or WARNING findings carried an impact statement/);
});

test('--baseline adds a delta summary with correct regressed/resolved/new counts', () => {
  const baseline = doc([{ ...f('PASS', 'critical', null), question_id: 'SEC-001' }, { ...f('WARNING', 'high', 'x'), question_id: 'REL-005' }], { date: '2026-07-01' });
  const current = doc([{ ...f('CRITICAL GAP', 'critical', 'regressed'), question_id: 'SEC-001' }, { ...f('PASS', 'high', null), question_id: 'REL-005' }, { ...f('WARNING', 'medium', 'new one'), question_id: 'OPS-001' }]);
  const r = run('--input', current, '--baseline', baseline);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Delta since 2026-07-01/);
  assert.match(r.out, /<strong>1<\/strong> regressed/);
  assert.match(r.out, /<strong>1<\/strong> resolved/);
  assert.match(r.out, /<strong>1<\/strong> new/);
});

test('no --baseline omits the delta section entirely', () => {
  const r = run('--input', doc([f('PASS', 'high', null)]));
  assert.doesNotMatch(r.out, /class="delta"/);
});

test('HTML-escapes finding text so a malicious impact string cannot inject markup', () => {
  const r = run('--input', doc([f('CRITICAL GAP', 'critical', '<img src=x onerror=alert(1)>')]));
  assert.doesNotMatch(r.out, /<img/);
  assert.match(r.out, /&lt;img/);
});

test('--format other than html is rejected', () => {
  const r = run('--input', doc([f('PASS', 'high', null)]), '--format', 'pptx');
  assert.equal(r.code, 1);
  assert.match(r.err, /not implemented/);
});

test('--output writes to a file instead of stdout', () => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-exec-out-'));
  const outPath = join(dir, 'exec.html');
  const r = run('--input', doc([f('PASS', 'high', null)]), '--output', outPath);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, '');
  assert.match(r.err, /Wrote/);
});

test('runs against the shipped example pair', () => {
  const r = run(
    '--input',
    join(EXAMPLES, 'verdict-2026-08-01.json'),
    '--baseline',
    join(EXAMPLES, 'verdict-2026-07-01.json')
  );
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Verdict — examples\/payments-platform/);
});

test('rejects a findings file with no "findings" array', () => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-exec-bad-'));
  const path = join(dir, 'bad.json');
  writeFileSync(path, JSON.stringify({ hello: 'world' }));
  const r = run('--input', path);
  assert.equal(r.code, 1);
  assert.match(r.err, /no "findings" array/);
});
