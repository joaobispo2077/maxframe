import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { gateFailures } from './check-ci-readiness.mjs';
import {
  collectDesktopCases,
  DESKTOP_CASES,
  desktopCaseDecision,
} from './desktop-gate-policy.mjs';

const IDENTITY = [
  '--revision',
  'candidate',
  '--run-id',
  '100',
  '--attempt',
  '1',
];

function scenarioDirectory(context, prefix) {
  const tempRoot = realpathSync(tmpdir());
  const directory = mkdtempSync(join(tempRoot, prefix));
  context.after(() => {
    const target = realpathSync(directory);
    assert.equal(dirname(target), tempRoot);
    rmSync(target, { recursive: true, force: true });
  });
  return directory;
}

function run(file, args, cwd = process.cwd()) {
  return spawnSync(
    process.execPath,
    [fileURLToPath(new URL(file, import.meta.url)), ...args],
    {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
    },
  );
}

function writeReceipt(
  root,
  gate,
  { input = null, revision = IDENTITY[1], reason } = {},
) {
  const dir = join(root, 'receipts', gate);
  mkdirSync(dir, { recursive: true });
  const inputPath = join(dir, 'observed.json');
  const output = join(dir, 'gate.json');
  if (input) writeFileSync(inputPath, JSON.stringify(input));
  const result = run('desktop-evidence.mjs', [
    '--gate',
    gate,
    '--status',
    reason ? 'info' : 'pass',
    '--output',
    output,
    '--revision',
    revision,
    ...IDENTITY.slice(2),
    ...(input ? ['--input', inputPath] : []),
    ...(reason ? ['--reason', reason] : []),
  ]);
  assert.equal(result.status, 0, result.stderr);
}

function runReport(root, stage, readiness = null) {
  const dir = join(root, 'report');
  const result = run('desktop-quality-report.mjs', [
    '--stage',
    stage,
    '--receipts',
    join(root, 'receipts'),
    '--output',
    dir,
    ...(readiness ? ['--readiness', readiness] : []),
    ...IDENTITY,
  ]);
  return {
    ...result,
    report: JSON.parse(readFileSync(join(dir, 'quality-report.json'), 'utf8')),
    markdown: readFileSync(join(dir, 'quality-report.md'), 'utf8'),
  };
}

test('retry evidence cannot turn a required desktop case green', () => {
  const cases = collectDesktopCases([
    {
      cases: [
        { id: 'UI-01', status: 'pass', retries: 1 },
        { id: 'UI-02', status: 'pass' },
      ],
    },
  ]);
  const result = desktopCaseDecision('desktop-core', cases, 'PASS');
  assert.equal(result.status, 'FAIL');
  assert.deepEqual(result.failed, ['UI-01']);
  assert.deepEqual(result.missing, ['UI-05', 'UI-06']);
});

test('CI readiness requires a desktop scope reason or measured cases', () => {
  const core = {
    schemaVersion: 1,
    job: 'desktop-core',
    sha: 'candidate',
    result: 'success',
    exitCode: 0,
  };
  assert.deepEqual(
    gateFailures(
      'desktop-core',
      {
        ...core,
        status: 'INFO',
        scope: { applicable: false, reason: 'Documentation only' },
      },
      'candidate',
    ),
    [],
  );
  assert.match(
    gateFailures(
      'desktop-core',
      { ...core, status: 'INFO' },
      'candidate',
    ).join(),
    /INFO/,
  );
  assert.match(
    gateFailures(
      'desktop-core',
      { ...core, status: 'PASS' },
      'candidate',
    ).join(),
    /missing required cases/,
  );
});

test('full release report blocks a portable receipt from another revision', (context) => {
  const root = scenarioDirectory(context, 'maxframe-desktop-gates-');
  for (const gate of [
    'desktop-full',
    'windows-installer',
    'windows-portable',
  ]) {
    writeReceipt(root, gate, {
      input: {
        cases: DESKTOP_CASES[gate].map((id) => ({ id, status: 'pass' })),
      },
    });
  }
  assert.equal(runReport(root, 'release').status, 0);
  writeReceipt(root, 'windows-portable', {
    input: { cases: [{ id: 'WIN-05', status: 'pass' }] },
    revision: 'older-revision',
  });
  const blocked = runReport(root, 'release');
  assert.equal(blocked.status, 1);
  assert.equal(blocked.report.evidenceComplete, false);
  assert.equal(
    blocked.report.rows.find((row) => row.job === 'windows-portable').status,
    'UNKNOWN',
  );
  assert.match(
    blocked.markdown,
    /Receipt revision, run or attempt does not match/,
  );
});

test('the mutation floor is enforced at its exact value', (context) => {
  const root = scenarioDirectory(context, 'maxframe-mutation-gate-');
  for (const gate of ['desktop-core', 'rust-checks']) {
    writeReceipt(root, gate, { reason: 'Documentation only' });
  }
  writeReceipt(root, 'mutation', { input: { value: 67.9, tested: 100 } });
  assert.equal(runReport(root, 'pr').status, 1);
  writeReceipt(root, 'mutation', { input: { value: 68, tested: 100 } });
  const passing = runReport(root, 'pr');
  assert.equal(passing.status, 0);
  assert.equal(passing.report.status, 'PASS');
  assert.ok(
    passing.markdown.indexOf('## Desktop E2E') <
      passing.markdown.indexOf('Stryker'),
  );
});

test('upstream source readiness stays required in the combined PR report', (context) => {
  const root = scenarioDirectory(context, 'maxframe-source-gates-');
  for (const gate of ['desktop-core', 'rust-checks']) {
    writeReceipt(root, gate, { reason: 'Documentation only' });
  }
  writeReceipt(root, 'mutation', { reason: 'No mutable source changed' });
  const readiness = join(root, 'ci-readiness.json');
  writeFileSync(
    readiness,
    JSON.stringify({
      schemaVersion: 1,
      gate: 'ci-readiness',
      status: 'FAIL',
      sha: 'candidate',
      runId: '100',
      runAttempt: '1',
      requiredJobs: ['audit'],
      failures: ['audit: critical findings exceed the threshold'],
      rows: [{ job: 'audit', gate: 'Dependency audit', status: 'FAIL' }],
    }),
  );
  const result = runReport(root, 'pr', readiness);
  assert.equal(result.status, 1);
  assert.equal(result.report.status, 'BLOCKED');
  assert.match(result.markdown, /critical findings exceed the threshold/);
});

function writeFixture(root, name, data) {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data));
}

function lockfile(duplicateCount) {
  const packages = {};
  for (let index = 0; index < duplicateCount; index += 1) {
    const name = `package-${index}`;
    packages[`node_modules/${name}`] = { version: '1.0.0' };
    packages[`node_modules/parent/node_modules/${name}`] = { version: '2.0.0' };
  }
  return { lockfileVersion: 3, packages };
}

function dependencyEvidence(root, file) {
  return JSON.parse(
    readFileSync(join(root, 'reports/quality/evidence', file), 'utf8'),
  );
}

test('both lock graphs must meet the same duplication ceiling', (context) => {
  const root = scenarioDirectory(context, 'maxframe-dependency-tree-');
  writeFixture(root, 'package-lock.json', lockfile(134));
  writeFixture(root, 'tests/desktop/package-lock.json', lockfile(134));
  assert.equal(run('check-find-dupes.mjs', [], root).status, 0);
  writeFixture(root, 'tests/desktop/package-lock.json', lockfile(135));
  assert.equal(run('check-find-dupes.mjs', [], root).status, 1);
  const { graphs } = dependencyEvidence(root, 'lockfile-duplicates.json');
  assert.equal(graphs.root.metrics.duplicatePackages, 134);
  assert.equal(graphs.desktop.metrics.duplicatePackages, 135);
  assert.match(graphs.desktop.source.sha256, /^[a-f\d]{64}$/);
});

test('both audit reports are required and use the current severity limits', (context) => {
  const root = scenarioDirectory(context, 'maxframe-dependency-audit-');
  const rootInput = 'reports/quality/evidence/npm-audit-root.json';
  const desktopInput = 'reports/quality/evidence/npm-audit-desktop.json';
  const audit = (high, critical = 0) => ({
    metadata: { vulnerabilities: { high, critical } },
  });
  writeFixture(root, rootInput, audit(40));
  assert.equal(run('check-audit.mjs', [], root).status, 1);
  assert.equal(
    dependencyEvidence(root, 'npm-audit-scoped.json').graphs.desktop.status,
    'UNKNOWN',
  );
  writeFixture(root, desktopInput, audit(40));
  assert.equal(run('check-audit.mjs', [], root).status, 0);
  writeFixture(root, desktopInput, audit(41));
  assert.equal(run('check-audit.mjs', [], root).status, 1);
  assert.equal(
    dependencyEvidence(root, 'npm-audit-scoped.json').graphs.desktop.metrics
      .high,
    41,
  );
  writeFixture(root, desktopInput, audit(0, 1));
  assert.equal(run('check-audit.mjs', [], root).status, 1);
  assert.equal(
    dependencyEvidence(root, 'npm-audit-scoped.json').graphs.desktop.metrics
      .critical,
    1,
  );
});

test('CRAP retains callback coverage when the mapped range includes the next line', (context) => {
  const root = scenarioDirectory(context, 'maxframe-crap-coverage-');
  const source = join(root, 'src', 'callbacks.ts');
  mkdirSync(dirname(source));
  writeFileSync(
    source,
    [
      'const callbacks = [',
      '  (value: number) => {',
      '    if (value > 0) return value;',
      '    return 0;',
      '  },',
      '];',
      '',
    ].join('\n'),
  );
  writeFixture(root, 'coverage/coverage-final.json', {
    [source]: {
      fnMap: {
        0: {
          decl: { start: { line: 2 } },
          loc: { start: { line: 2 }, end: { line: 6 } },
        },
      },
      statementMap: { 0: { start: { line: 3 } }, 1: { start: { line: 4 } } },
      s: { 0: 1, 1: 1 },
    },
  });

  const result = run('check-crap.mjs', [], root);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const { functions } = dependencyEvidence(root, 'crap.json');
  assert.equal(functions.length, 1);
  assert.equal(functions[0].coverage, 100);
  assert.equal(functions[0].complexity, 2);
  assert.equal(functions[0].crap, 2);
});
