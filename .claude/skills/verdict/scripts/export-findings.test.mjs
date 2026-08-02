#!/usr/bin/env node
// node --test scripts/export-findings.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'export-findings.mjs');
const EXAMPLES = join(HERE, '..', '..', '..', '..', 'examples');

const run = (...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  return { out: r.stdout ?? '', err: r.stderr ?? '', code: r.status };
};

const doc = (findings) => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-export-'));
  const path = join(dir, 'findings.json');
  writeFileSync(path, JSON.stringify({ meta: { date: '2026-01-01', target: 't', tier: 1, question_set: { count: findings.length } }, findings }));
  return path;
};

const CRITICAL = {
  id: 'F-001', question_id: 'SEC-014', title: 'Public bucket', category: 'security',
  verdict: 'CRITICAL GAP', severity: 'critical', impact: 'Data exposed.', remediation: 'Block public access.',
  evidence: [{ file: 'a.tf', line: 8, excerpt: 'public = true' }],
};
const WARNING_ON_CRITICAL_Q = {
  id: 'F-002', question_id: 'REL-001', title: 'Single AZ', category: 'reliability',
  verdict: 'WARNING', severity: 'critical', reason: 'fragile-under-growth', impact: 'AZ loss takes it down.',
  remediation: 'Enable multi-AZ.', evidence: [{ file: 'b.tf' }],
};
const WARNING_ON_MEDIUM_Q = {
  id: 'F-003', question_id: 'OPS-007', title: 'Short retention', category: 'operations',
  verdict: 'WARNING', severity: 'medium', reason: 'under-specified', impact: 'Logs age out.',
  remediation: 'Extend retention.', evidence: [{ file: 'c.tf' }],
};
const PASS = {
  id: 'F-004', question_id: 'SEC-011', title: 'Encrypted at rest', category: 'security',
  verdict: 'PASS', severity: 'high', evidence: [{ file: 'd.tf', line: 3 }],
};

test('excludes PASS/N/A by default, includes with --include-pass', () => {
  const path = doc([CRITICAL, PASS]);
  const withoutFlag = run('--input', path, '--format', 'json');
  assert.equal(withoutFlag.code, 0, withoutFlag.err);
  assert.equal(JSON.parse(withoutFlag.out).length, 1);

  const withFlag = run('--input', path, '--format', 'json', '--include-pass');
  assert.equal(JSON.parse(withFlag.out).length, 2);
});

test('priority: CRITICAL GAP is Highest, WARNING is Medium unless the question is critical severity', () => {
  const r = run('--input', doc([CRITICAL, WARNING_ON_CRITICAL_Q, WARNING_ON_MEDIUM_Q]), '--format', 'json');
  const byId = Object.fromEntries(JSON.parse(r.out).map((f) => [f.id, f.priority]));
  assert.equal(byId['F-001'], 'Highest');
  assert.equal(byId['F-002'], 'High');
  assert.equal(byId['F-003'], 'Medium');
});

test('labels include verdict, category, and sanitised mapping ids', () => {
  const withMappings = { ...CRITICAL, mappings: { 'nist-800-53': ['AC-6'], soc2: ['CC6.1'] } };
  const r = run('--input', doc([withMappings]), '--format', 'json');
  const labels = JSON.parse(r.out)[0].labels;
  assert.ok(labels.includes('verdict'));
  assert.ok(labels.includes('security'));
  assert.ok(labels.includes('nist-800-53-ac-6'));
  assert.ok(labels.includes('soc2-cc6-1'));
});

test('jira-csv produces the expected header row and quotes multi-line descriptions', () => {
  const r = run('--input', doc([CRITICAL]), '--format', 'jira-csv');
  assert.equal(r.code, 0, r.err);
  const [header, ...rest] = r.out.trim().split('\n');
  assert.equal(header, 'Summary,Description,Priority,Labels,Component/s,Issue Type');
  assert.match(rest.join('\n'), /\[CRITICAL GAP\] Public bucket — a\.tf/);
  assert.match(rest.join('\n'), /h4\. Impact/);
});

test('csv format is a flat, generic export with severity and priority columns', () => {
  const r = run('--input', doc([CRITICAL]), '--format', 'csv');
  const [header] = r.out.trim().split('\n');
  assert.equal(header, 'ID,Question/Control ID,Title,Category,Verdict,Severity,Priority,Resource,Impact,Remediation,Owner,Labels');
});

test('defaults to jira-csv when --format is omitted', () => {
  const r = run('--input', doc([CRITICAL]));
  assert.match(r.out, /^Summary,Description,Priority,Labels,Component\/s,Issue Type/);
});

test('no actionable findings prints a message and exits 0 rather than an empty file', () => {
  const r = run('--input', doc([PASS]), '--format', 'json');
  assert.equal(r.code, 0);
  assert.equal(r.out, '');
  assert.match(r.err, /No WARNING\/CRITICAL GAP findings/);
});

test('--output writes to a file instead of stdout', () => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-export-out-'));
  const outPath = join(dir, 'backlog.csv');
  const r = run('--input', doc([CRITICAL]), '--format', 'csv', '--output', outPath);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, '');
  assert.match(r.err, /Wrote 1 item/);
});

test('rejects a findings file with no "findings" array', () => {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-export-bad-'));
  const path = join(dir, 'bad.json');
  writeFileSync(path, JSON.stringify({ hello: 'world' }));
  const r = run('--input', path);
  assert.equal(r.code, 1);
  assert.match(r.err, /no "findings" array/);
});

test('runs against the shipped example fixture', () => {
  const r = run('--input', join(EXAMPLES, 'verdict-2026-08-01.json'), '--format', 'csv');
  assert.equal(r.code, 0, r.err);
  assert.ok(r.out.split('\n').length > 1);
});
