import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import {
  collectDesktopCases,
  DESKTOP_CASES,
  DESKTOP_GATE_NAMES,
  desktopCaseDecision,
  desktopScopeInfo,
} from './desktop-gate-policy.mjs';
import { mutationMetrics, sha256File } from './gate-metrics.mjs';
import { MUTATION_BREAK } from './quality-floors.mjs';

const STATUS = {
  pass: 'PASS',
  success: 'PASS',
  fail: 'FAIL',
  failure: 'FAIL',
  skipped: 'FAIL',
  cancelled: 'FAIL',
  unknown: 'UNKNOWN',
  info: 'INFO',
};

function runUrl(env) {
  if (!env.GITHUB_REPOSITORY || !env.GITHUB_RUN_ID) return null;
  const server = env.GITHUB_SERVER_URL || 'https://github.com';
  return `${server}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
}

function stageEvidence(sources, output, errors) {
  return [...new Set(sources.map((source) => resolve(source)))].flatMap(
    (source, index) => {
      const file = `evidence-${index + 1}-${basename(source)}`;
      const destination = join(dirname(output), file);
      try {
        if (destination !== source) copyFileSync(source, destination);
        return [{ file, sha256: sha256File(destination) }];
      } catch (error) {
        errors.push(
          `Could not stage ${basename(source)} (${error.code ?? 'unreadable file'}).`,
        );
        return [];
      }
    },
  );
}

function mutationResult(inputs, logText) {
  const report = inputs.find((input) => input?.files);
  if (report) {
    const metrics = mutationMetrics({ report, logText });
    return { value: metrics?.detectedScore, tested: metrics?.tested, metrics };
  }
  const reportResult = inputs.find((input) => Number.isFinite(input?.value));
  return {
    value: reportResult?.value,
    tested: reportResult?.tested,
    metrics: reportResult?.summary ?? null,
  };
}

function mutationDecision(inputs, status, logText, reasons) {
  const measurement = mutationResult(inputs, logText);
  if (status === 'PASS') {
    if (measurement.tested === 0) {
      status = 'FAIL';
      reasons.push('The mutation run did not exercise any fresh mutants.');
    } else if (
      !Number.isFinite(measurement.value) ||
      !Number.isFinite(measurement.tested)
    ) {
      status = 'UNKNOWN';
      reasons.push('The mutation score or fresh mutant count is unavailable.');
    } else if (measurement.value < MUTATION_BREAK) {
      status = 'FAIL';
      reasons.push(`The measured mutation score is below ${MUTATION_BREAK}.`);
    }
  }
  return { ...measurement, status };
}

function floorFor(job) {
  if (job === 'mutation-tests') return `break ${MUTATION_BREAK}`;
  if (job === 'rust-checks')
    return 'Format, Clippy, tests, build and Tauri configuration pass';
  if (job === 'cypress-renderer') return 'Cypress renderer checks pass';
  return 'All required desktop cases pass';
}

function writeReceipt(options, env) {
  const gate = options.gate === 'mutation-tests' ? 'mutation' : options.gate;
  const name =
    Object.hasOwn(DESKTOP_GATE_NAMES, gate) && DESKTOP_GATE_NAMES[gate];
  const statusKey = String(options.status).toLowerCase();
  let status = Object.hasOwn(STATUS, statusKey) && STATUS[statusKey];
  if (!name || !status || !options.output) {
    throw new Error(
      'Supply --gate, --status and --output for a known desktop check.',
    );
  }
  const job = options.gate === 'mutation' ? 'mutation-tests' : options.gate;
  mkdirSync(dirname(options.output), { recursive: true });

  const reasons = [options.reason].filter(Boolean);
  const evidenceErrors = [];
  const inputs = (options.input ?? []).flatMap((file) => {
    try {
      return [JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))];
    } catch (error) {
      evidenceErrors.push(
        `Could not read ${basename(file)} (${error.code ?? 'invalid JSON'}).`,
      );
      return [];
    }
  });
  const evidence = stageEvidence(
    [...(options.input ?? []), ...(options.evidence ?? [])],
    options.output,
    evidenceErrors,
  );
  const cases = collectDesktopCases(inputs);
  const scope = {
    applicable: status !== 'INFO',
    reason: options.reason?.trim() || null,
  };
  if (
    status === 'INFO' &&
    !desktopScopeInfo(job, { scope }) &&
    !(job === 'mutation-tests' && scope.reason)
  ) {
    status = 'UNKNOWN';
    reasons.push('No applicable-scope decision is available.');
  }
  if (status === 'PASS' && evidence.length === 0) {
    status = 'UNKNOWN';
    reasons.push('No measured evidence was provided.');
  }

  const decision = desktopCaseDecision(job, cases, status);
  status = decision.status;
  if (status !== 'INFO' && decision.missing.length) {
    reasons.push(
      `Required cases without a completed result: ${decision.missing.join(', ')}.`,
    );
  }
  if (decision.failed.length) {
    reasons.push(
      `Required cases that failed or were flaky: ${decision.failed.join(', ')}.`,
    );
  }
  let mutationLog = '';
  if (job === 'mutation-tests' && env.STRYKER_LOG) {
    try {
      mutationLog = readFileSync(env.STRYKER_LOG, 'utf8');
    } catch {
      evidenceErrors.push('The mutation log is unreadable.');
    }
  }
  const measurement =
    job === 'mutation-tests'
      ? mutationDecision(inputs, status, mutationLog, reasons)
      : null;
  if (measurement) status = measurement.status;
  if (evidenceErrors.length) {
    reasons.push(...evidenceErrors);
    if (status === 'PASS') status = 'UNKNOWN';
  }
  const ok = status === 'PASS' || status === 'INFO';
  const explicitValue = inputs.find(
    (input) =>
      typeof input?.value === 'string' || Number.isFinite(input?.value),
  )?.value;
  let value =
    explicitValue ??
    (reasons.length
      ? reasons.join(' ')
      : status === 'PASS'
        ? 'All configured checks passed'
        : null);
  if (status === 'INFO' && job === 'mutation-tests')
    value = 'no mutable source changed';
  if (Number.isFinite(measurement?.value))
    value = `${measurement.value.toFixed(2)}%`;
  if (DESKTOP_CASES[job] && status !== 'INFO') {
    const passed = decision.required.filter((id) =>
      cases.some((test) => test.id === id && test.status === 'pass'),
    ).length;
    value = `${passed} / ${decision.required.length} required cases passed`;
  }
  const videoDays = Number(options['video-retention-days'] ?? 7);
  const receipt = {
    schemaVersion: 1,
    job,
    gate: job,
    name,
    sha: options.revision || env.GITHUB_SHA || null,
    runId: options['run-id'] || env.GITHUB_RUN_ID || null,
    runAttempt: options.attempt || env.GITHUB_RUN_ATTEMPT || null,
    runUrl: runUrl(env),
    artifactUrl: options['evidence-url'] ?? null,
    runner: env.RUNNER_OS || process.platform,
    status,
    result: ok ? 'success' : 'failure',
    exitCode: ok ? 0 : 1,
    value: value || null,
    floor: floorFor(job),
    scope,
    reason: reasons.join(' ') || null,
    cases,
    evidence,
    evidenceFile: evidence[0]?.file ?? null,
    evidenceSha256: evidence[0]?.sha256 ?? null,
    metrics:
      measurement?.metrics ??
      inputs.find((input) => input?.summary)?.summary ??
      null,
    stryker: measurement?.metrics ?? null,
    mutationScope:
      job === 'mutation-tests'
        ? { mutableSourceChanged: status === 'INFO' ? false : true }
        : null,
    video: options['video-url']
      ? {
          url: options['video-url'],
          retentionDays:
            Number.isInteger(videoDays) && videoDays > 0 ? videoDays : 7,
        }
      : null,
  };
  writeFileSync(options.output, `${JSON.stringify(receipt, null, 2)}\n`);
  console.log(`Wrote ${options.output} (${receipt.job}: ${receipt.status})`);
}

try {
  const { values } = parseArgs({
    options: {
      gate: { type: 'string' },
      status: { type: 'string' },
      output: { type: 'string' },
      reason: { type: 'string' },
      evidence: { type: 'string', multiple: true },
      input: { type: 'string', multiple: true },
      revision: { type: 'string' },
      'run-id': { type: 'string' },
      attempt: { type: 'string' },
      'evidence-url': { type: 'string' },
      'video-url': { type: 'string' },
      'video-retention-days': { type: 'string' },
    },
  });
  writeReceipt(values, process.env);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
