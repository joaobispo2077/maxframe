import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { evaluateAccessibility } from '../../scripts/ci/check-accessibility.mjs';
import { evaluateArchitecture } from '../../scripts/ci/check-architecture.mjs';
import { evaluateAudit } from '../../scripts/ci/check-audit.mjs';
import {
  REQUIRED_JOBS,
  buildReport,
  gateArtifactName,
  selectNamedArtifact,
} from '../../scripts/ci/check-ci-readiness.mjs';
import {
  evaluateCoverage,
  totalsFromSummary,
} from '../../scripts/ci/check-coverage.mjs';
import {
  evaluateDeadcode,
  flattenKnip,
} from '../../scripts/ci/check-deadcode.mjs';
import { evaluateDuplication } from '../../scripts/ci/check-duplication.mjs';
import { evaluateDependencyTree } from '../../scripts/ci/check-find-dupes.mjs';
import {
  allowKey,
  crapScore,
  evaluateComplexity,
} from '../../scripts/ci/crap.mjs';
import { buildStrykerRow } from '../../scripts/ci/gate-metrics.mjs';
import {
  buildMutationScope,
  diffNames,
} from '../../scripts/ci/mutation-scope.mjs';
import {
  COVERAGE_FLOORS,
  MUTATION_BREAK,
} from '../../scripts/ci/quality-floors.mjs';
import {
  mutationOverall,
  renderMutationMarkdown,
} from '../../scripts/ci/render-mutation-report.mjs';
import {
  displayOverall,
  renderQualityMarkdown,
} from '../../scripts/ci/render-quality-report.mjs';
import { buildGateReceipt } from '../../scripts/ci/write-gate-json.mjs';

function summary(pct) {
  const item = { pct, covered: pct, total: 100 };
  return {
    total: {
      statements: item,
      branches: item,
      functions: item,
      lines: item,
    },
  };
}

describe('coverage gate', () => {
  it('returns UNKNOWN when the summary is missing', () => {
    const result = evaluateCoverage(null);
    expect(result.status).toBe('UNKNOWN');
    expect(result.value).toContain('UNKNOWN');
    expect(result.status).not.toBe('PASS');
    expect(totalsFromSummary(null)).toBeNull();
  });

  it('returns FAIL when a metric is below its floor', () => {
    const totals = totalsFromSummary(summary(90));
    totals.lines.pct = COVERAGE_FLOORS.lines - 0.1;
    const result = evaluateCoverage(totals);
    expect(result.status).toBe('FAIL');
    expect(result.value).toContain('lines');
    expect(result.status).not.toBe('PASS');
  });

  it('returns PASS when every metric meets its floor', () => {
    const totals = totalsFromSummary({
      total: {
        statements: { pct: 74, covered: 74, total: 100 },
        branches: { pct: 63, covered: 63, total: 100 },
        functions: { pct: 81, covered: 81, total: 100 },
        lines: { pct: 75, covered: 75, total: 100 },
      },
    });
    expect(evaluateCoverage(totals).status).toBe('PASS');
  });
});

describe('other blocking gates', () => {
  it('fails duplication above the ceiling and passes on the ceiling', () => {
    const over = evaluateDuplication({
      statistics: {
        total: { percentage: 2.1, duplicatedLines: 21, lines: 1000 },
      },
    });
    expect(over.status).toBe('FAIL');
    const onLine = evaluateDuplication({
      statistics: {
        total: { percentage: 2, duplicatedLines: 20, lines: 1000 },
      },
    });
    expect(onLine.status).toBe('PASS');
    expect(evaluateDuplication(null).status).toBe('UNKNOWN');
  });

  it('fails unwaived dead code and passes an allowlisted set', () => {
    const report = {
      issues: [
        {
          file: 'src/a.ts',
          files: [{ name: 'src/a.ts' }],
        },
      ],
    };
    const findings = flattenKnip(report);
    expect(evaluateDeadcode(null, new Set()).status).toBe('UNKNOWN');
    expect(evaluateDeadcode(findings, new Set()).status).toBe('FAIL');
    expect(evaluateDeadcode(findings, new Set(findings)).status).toBe('PASS');
  });

  it('fails architecture violations and missing summaries', () => {
    expect(evaluateArchitecture({}).status).toBe('UNKNOWN');
    expect(
      evaluateArchitecture({ summary: { error: 1 }, modules: [] }).status,
    ).toBe('FAIL');
    expect(
      evaluateArchitecture({ summary: { error: 0 }, modules: [] }).status,
    ).toBe('PASS');
  });

  it('fails any critical audit finding and keeps high on its own ceiling', () => {
    expect(evaluateAudit({}).status).toBe('UNKNOWN');
    const critical = evaluateAudit({
      metadata: {
        vulnerabilities: { high: 40, critical: 2, moderate: 1, low: 0 },
      },
    });
    expect(critical.status).toBe('FAIL');
    expect(critical.floor).toBe('0 critical, <= 40 high');
    expect(critical.value).toContain('2 critical is above 0');
    expect(
      evaluateAudit({
        metadata: { vulnerabilities: { high: 40, critical: 0 } },
      }).status,
    ).toBe('PASS');
    const overHigh = evaluateAudit({
      metadata: { vulnerabilities: { high: 41, critical: 0 } },
    });
    expect(overHigh.status).toBe('FAIL');
    expect(overHigh.value).toContain('41 high is above 40');
  });

  it('fails accessibility when a critical or serious node is over the ceiling', () => {
    const scans = ['analyze', 'analyze-results', 'queue', 'settings'].map(
      (screen) => ({
        screen,
        violations:
          screen === 'analyze'
            ? [
                {
                  id: 'image-alt',
                  impact: 'critical',
                  nodes: [{ impact: 'critical' }],
                },
              ]
            : [],
      }),
    );
    const failed = evaluateAccessibility({ scans }, 0, 0);
    expect(failed.status).toBe('FAIL');
    expect(failed.value).toContain('1 critical is above 0');
    expect(failed.value).toContain('image-alt on analyze');
    expect(failed.status).not.toBe('PASS');
    expect(evaluateAccessibility({ scans: [] }, 0, 0).status).toBe('UNKNOWN');
    const moderate = {
      scans: ['analyze', 'analyze-results', 'queue', 'settings'].map(
        (screen) => ({
          screen,
          violations:
            screen === 'settings'
              ? [
                  {
                    id: 'region',
                    impact: 'moderate',
                    nodes: [{ impact: 'moderate' }],
                  },
                ]
              : [],
        }),
      ),
    };
    expect(evaluateAccessibility(moderate, 0, 0).status).toBe('PASS');
  });

  it('fails a dependency tree over the duplicate package ceiling', () => {
    const one = [{ name: 'semver', versions: ['6.0.0', '7.0.0'] }];
    expect(evaluateDependencyTree(one, 1).status).toBe('PASS');
    const over = evaluateDependencyTree(
      [...one, { name: 'once', versions: ['1.0.0', '2.0.0'] }],
      1,
    );
    expect(over.status).toBe('FAIL');
    expect(over.value).toContain(
      '2 packages resolved at more than one version is above 1',
    );
    expect(over.status).not.toBe('PASS');
    expect(evaluateDependencyTree(null).status).toBe('UNKNOWN');
  });

  it('rejects remote access to the Tauri main window', () => {
    const root = mkdtempSync(join(tmpdir(), 'tauri-boundary-'));
    const dir = join(root, 'src-tauri');
    mkdirSync(join(dir, 'capabilities'), { recursive: true });
    const capability = 'capabilities/main.json';
    for (const name of ['tauri.conf.json', 'tauri.bundle.json', capability])
      writeFileSync(join(dir, name), readFileSync(join('src-tauri', name)));
    const run = () =>
      execFileSync(
        process.execPath,
        [join(process.cwd(), 'scripts/ci/check-tauri-boundary.mjs')],
        { cwd: root, stdio: 'pipe' },
      );
    expect(run().toString()).toContain('Tauri boundary:');
    const path = join(dir, capability);
    const settings = JSON.parse(readFileSync(path, 'utf8'));
    settings.remote = { urls: ['https://example.invalid'] };
    writeFileSync(path, JSON.stringify(settings));
    expect(run).toThrow(/local main-window content/);
  });

  it('fails a new function over the CRAP line and passes an allowlisted one', () => {
    const item = {
      file: 'src/a.ts',
      name: 'hot',
      line: 4,
      complexity: 8,
      coveragePct: 0,
      crap: crapScore(8, 0),
    };
    const measurement = {
      functions: [item],
      parseErrors: [],
      coveragePresent: true,
    };
    expect(evaluateComplexity(measurement, new Set()).status).toBe('FAIL');
    expect(
      evaluateComplexity(measurement, new Set([allowKey(item)])).status,
    ).toBe('PASS');
    expect(
      evaluateComplexity(
        { functions: [], parseErrors: [], coveragePresent: false },
        new Set(),
      ).status,
    ).toBe('UNKNOWN');
  });
});

function measuredMutation(score) {
  return {
    profile: 'fresh',
    killed: 8,
    survived: 2,
    timeout: 0,
    noCoverage: 0,
    scored: 10,
    detectedScore: score,
    killedOnlyScore: score,
    timeoutPct: 0,
    timeoutAbove2: false,
    zeroMutants: false,
    countsUnknown: false,
    tested: 10,
    cached: 0,
  };
}

describe('mutation scope', () => {
  it('does not read INFO for a tests-only diff', () => {
    const scope = buildMutationScope({
      baseRef: 'develop',
      names: ['tests/domain/video-url.test.ts'],
    });
    expect(scope.mutableSourceChanged).toBe(true);
    expect(scope.runProfile).toBe('fresh');
    expect(scope.mode).toBe('pr-profile');
    const row = buildStrykerRow({
      metrics: measuredMutation(80),
      jobResult: 'success',
      mutationScope: scope,
    });
    expect(row.status).toBe('PASS');
    expect(row.status).not.toBe('INFO');
    expect(row.mode).toBe('BLOCK');
  });

  it('does not read INFO for a config-only diff', () => {
    for (const name of [
      'vitest.config.ts',
      'vitest.stryker.config.ts',
      'stryker.config.pr.mjs',
      'scripts/ci/quality-floors.mjs',
      'scripts/ci/mutation-scope.mjs',
      'scripts/ci/gate-metrics.mjs',
      'scripts/ci/accept-stryker-cache.mjs',
      'package.json',
      'package-lock.json',
    ]) {
      const scope = buildMutationScope({ baseRef: 'develop', names: [name] });
      expect(scope.mutableSourceChanged, name).toBe(true);
      expect(scope.runProfile, name).toBe('fresh');
      const row = buildStrykerRow({
        metrics: measuredMutation(MUTATION_BREAK - 1),
        jobResult: 'success',
        mutationScope: scope,
      });
      expect(row.status, name).toBe('FAIL');
      expect(row.status, name).not.toBe('INFO');
    }
  });

  it('does not read INFO when a relevant test file is renamed out of tests', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mutation-rename-'));
    const git = (args) =>
      execFileSync(
        'git',
        ['-c', 'user.email=test@example.com', '-c', 'user.name=test', ...args],
        { cwd: dir, encoding: 'utf8' },
      );
    git(['init', '-b', 'main']);
    mkdirSync(join(dir, 'tests', 'domain'), { recursive: true });
    writeFileSync(
      join(dir, 'tests', 'domain', 'x.test.ts'),
      'export const value = 1;\n',
    );
    git(['add', '.']);
    git(['commit', '-m', 'add test']);
    mkdirSync(join(dir, 'archive'), { recursive: true });
    git(['mv', 'tests/domain/x.test.ts', 'archive/x.test.ts']);
    git(['commit', '-m', 'move test out of tests']);
    const names = diffNames('main', { cwd: dir, range: 'HEAD~1...HEAD' });
    expect(names).toContain('tests/domain/x.test.ts');
    expect(names).toContain('archive/x.test.ts');
    const scope = buildMutationScope({ baseRef: 'main', names });
    expect(scope.mutableSourceChanged).toBe(true);
    expect(scope.runProfile).toBe('fresh');
    const row = buildStrykerRow({
      metrics: measuredMutation(80),
      jobResult: 'success',
      mutationScope: scope,
    });
    expect(row.status).not.toBe('INFO');
    expect(row.mode).toBe('BLOCK');
  });

  it('returns FAIL when buildMutationScope is given a diff error', () => {
    const scope = buildMutationScope({
      baseRef: 'develop',
      names: ['src/domain/video/youtubeVideoId.ts'],
      diffError: 'missing base',
    });
    expect(scope.mutableSourceChanged).toBeNull();
    expect(scope.runProfile).toBe('unavailable');
    const row = buildStrykerRow({
      metrics: measuredMutation(80),
      jobResult: 'success',
      mutationScope: scope,
    });
    expect(row.status).toBe('FAIL');
    expect(row.status).not.toBe('INFO');
    expect(row.value).toBe(
      'Mutation: FAIL. Diff against the mutate set is unavailable.',
    );
  });

  it('stays INFO when the diff touches no mutation-relevant path', () => {
    const scope = buildMutationScope({
      baseRef: 'develop',
      names: [
        'docs/maxframe-quality-gates.md',
        'packages/main/src/modules/WindowManager.ts',
        'src/infrastructure/youtube/InMemoryVideoMetadataGateway.ts',
      ],
    });
    expect(scope.mutableSourceChanged).toBe(false);
    expect(scope.runProfile).toBe('skip');
    const row = buildStrykerRow({
      metrics: null,
      jobResult: 'success',
      mutationScope: scope,
    });
    expect(row.status).toBe('INFO');
    expect(row.value).toBe('Mutation: INFO. no mutable source changed.');
  });
});

describe('mutation sticky and attempt artifacts', () => {
  it('covers INFO, cache-only FAIL, a missing diff, and the score floor', () => {
    const changed = {
      mutableSourceChanged: true,
      scopeLabel: 'changed files: src/a.ts',
    };
    const measured = {
      profile: 'incremental',
      killed: 8,
      survived: 2,
      timeout: 0,
      noCoverage: 0,
      scored: 10,
      detectedScore: 80,
      killedOnlyScore: 80,
      timeoutPct: 0,
      timeoutAbove2: false,
      zeroMutants: false,
      countsUnknown: false,
      tested: 10,
      cached: 0,
    };
    const info = buildStrykerRow({
      metrics: null,
      jobResult: 'success',
      mutationScope: {
        mutableSourceChanged: false,
        scopeLabel: 'No mutable source changed.',
      },
    });
    expect(info.mode).toBe('INFO');
    expect(info.status).toBe('INFO');
    expect(info.value).toBe('Mutation: INFO. no mutable source changed.');

    const missingCounts = buildStrykerRow({
      metrics: null,
      jobResult: 'success',
      mutationScope: changed,
    });
    expect(missingCounts.status).toBe('UNKNOWN');
    expect(missingCounts.mode).toBe('BLOCK');

    const low = buildStrykerRow({
      metrics: {
        ...measured,
        killed: 1,
        survived: 9,
        detectedScore: MUTATION_BREAK - 1,
        killedOnlyScore: MUTATION_BREAK - 1,
      },
      jobResult: 'success',
      mutationScope: changed,
    });
    expect(low.status).toBe('FAIL');
    expect(low.mode).toBe('BLOCK');
    expect(low.floor).toBe(`break ${MUTATION_BREAK}`);

    const high = buildStrykerRow({
      metrics: measured,
      jobResult: 'success',
      mutationScope: changed,
    });
    expect(high.status).toBe('PASS');
    expect(high.value).not.toContain('no mutable source changed');

    const cached = buildStrykerRow({
      metrics: {
        ...measured,
        killed: 865,
        survived: 293,
        timeout: 18,
        noCoverage: 88,
        scored: 1264,
        detectedScore: 69.86,
        killedOnlyScore: 68.43,
        timeoutPct: 1.42,
        tested: 0,
        cached: 1264,
      },
      jobResult: 'success',
      mutationScope: changed,
    });
    expect(cached.status).toBe('FAIL');
    expect(cached.value).toContain(
      'Mutation: FAIL. Mutable source changed, but 0 mutants tested this run. Score is cache-only.',
    );
    expect(cached.value).toContain('0 tested this run');
    expect(cached.value).toContain('1264 cached');
    expect(cached.status).not.toBe('PASS');
    expect(cached.status).not.toBe('INFO');

    const unavailable = buildStrykerRow({
      metrics: measured,
      jobResult: 'success',
      mutationScope: { mutableSourceChanged: null },
    });
    expect(unavailable.status).toBe('FAIL');
    expect(unavailable.status).not.toBe('INFO');
    expect(unavailable.value).toBe(
      'Mutation: FAIL. Diff against the mutate set is unavailable.',
    );
  });

  it('picks the artifact from the current attempt and ignores a stale one', () => {
    const artifacts = [
      {
        name: 'gate-lint-attempt-1',
        expired: false,
        updated_at: '2026-10-01T00:00:00Z',
        id: 1,
      },
      {
        name: 'gate-lint-attempt-2',
        expired: false,
        updated_at: '2026-10-02T00:00:00Z',
        id: 2,
      },
      {
        name: 'gate-lint',
        expired: false,
        updated_at: '2026-10-03T00:00:00Z',
        id: 3,
      },
    ];
    expect(gateArtifactName('lint', '2')).toBe('gate-lint-attempt-2');
    expect(
      selectNamedArtifact(artifacts, gateArtifactName('lint', '2')).id,
    ).toBe(2);
    expect(
      selectNamedArtifact(artifacts, gateArtifactName('lint', '3')),
    ).toBeNull();
  });

  it('keeps the chart overall equal to the software metrics overall', () => {
    const needs = Object.fromEntries(
      REQUIRED_JOBS.map((job) => [job, { result: 'success' }]),
    );
    const gates = Object.fromEntries(
      REQUIRED_JOBS.map((job) => [
        job,
        buildGateReceipt({
          job,
          outcome: 'success',
          sha: 'abc',
          extra:
            job === 'mutation-tests'
              ? {
                  value: 'score',
                  stryker: {
                    profile: 'incremental',
                    killed: 8,
                    survived: 2,
                    timeout: 0,
                    noCoverage: 0,
                    scored: 10,
                    detectedScore: 80,
                    killedOnlyScore: 80,
                    timeoutPct: 0,
                    timeoutAbove2: false,
                    zeroMutants: false,
                    countsUnknown: false,
                    tested: 4,
                    cached: 6,
                  },
                  survivors: [{ file: 'src/a.ts', survived: 2 }],
                  mutationScope: {
                    mutableSourceChanged: true,
                    scopeLabel: 'changed files: src/a.ts',
                  },
                }
              : { value: `${job} ok`, metrics: { lines: 80, percent: 1 } },
        }),
      ]),
    );
    const report = buildReport({
      needs,
      gates,
      failures: [],
      env: { GITHUB_SHA: 'abc', GITHUB_RUN_ATTEMPT: '2' },
    });
    const markdown = renderQualityMarkdown(report);
    expect(displayOverall(report)).toBe('PASS');
    expect(markdown).toContain('## Software metrics');
    expect(markdown).toContain('| Gate | Value | Floor | Result |');
    expect(markdown).toContain('<!-- chart-overall:PASS -->');
    expect(
      markdown.match(/<!-- chart-overall:(PASS|FAIL|UNKNOWN) -->/)[1],
    ).toBe(displayOverall(report));
    expect(markdown).not.toContain('](charts/');
    expect(markdown).not.toContain('flowchart');
    const gateStatus = markdown
      .split('### Gate status')[1]
      .split('### Coverage')[0];
    expect(gateStatus).toContain('pie showData');
    expect(gateStatus).toContain(
      `PASS ${report.rows.length}, FAIL 0, UNKNOWN 0`,
    );
    for (const row of report.rows) {
      expect(gateStatus).toContain(row.gate);
      expect(gateStatus).toContain(row.status);
    }
    const mutation = renderMutationMarkdown(report, {
      htmlReportUrl: 'https://github.com/example/actions/runs/1/artifacts/2',
    });
    expect(mutationOverall(report)).toBe('PASS');
    expect(mutation).toContain('## Mutation tests');
    expect(mutation).toContain('changed files: src/a.ts');
    expect(mutation).toContain('src/a.ts');
    expect(mutation).toContain('HTML report artifact');
    expect(mutation).toContain('<!-- chart-overall:PASS -->');
  });

  it('renders a missing readiness file as UNKNOWN for both stickies', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sticky-missing-'));
    writeFileSync(join(dir, 'note.txt'), 'x');
    const software = renderQualityMarkdown(null);
    const mutation = renderMutationMarkdown(null);
    expect(software).toContain('Overall: UNKNOWN');
    expect(software).toContain('<!-- chart-overall:UNKNOWN -->');
    expect(mutation).toContain('Overall: UNKNOWN');
    expect(mutation).not.toContain('Overall: PASS');
    expect(readFileSync(join(dir, 'note.txt'), 'utf8')).toBe('x');
  });
});
