import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

import {
  DESKTOP_CASES,
  DESKTOP_GATE_NAMES,
  desktopCaseDecision,
  desktopScopeInfo,
} from './desktop-gate-policy.mjs';
import { MUTATION_BREAK } from './quality-floors.mjs';

const REQUIRED = {
  pr: ['desktop-core', 'rust-checks', 'mutation-tests'],
  release: ['desktop-full', 'windows-installer', 'windows-portable'],
};

function gateFiles(path) {
  if (!path) return [];
  try {
    const info = lstatSync(path);
    if (info.isFile()) return path.endsWith('.json') ? [path] : [];
    if (!info.isDirectory()) return [];
    return readdirSync(path, { withFileTypes: true }).flatMap((item) => {
      if (
        item.isDirectory() ||
        (item.isFile() && /^(?:gate|receipt).*\.json$/.test(item.name))
      ) {
        return gateFiles(join(path, item.name));
      }
      return [];
    });
  } catch {
    return [];
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

function expectedIdentity(options, env) {
  return {
    sha: options.revision || env.GITHUB_SHA || null,
    runId: options['run-id'] || env.GITHUB_RUN_ID || null,
    runAttempt: options.attempt || env.GITHUB_RUN_ATTEMPT || null,
  };
}

function sameIdentity(receipt, expected) {
  return Object.entries(expected).every(
    ([key, value]) => String(value ?? '') === String(receipt[key] ?? ''),
  );
}

function reportScopeInfo(receipt) {
  if (desktopScopeInfo(receipt.job, receipt)) return true;
  return (
    receipt.job === 'mutation-tests' &&
    receipt.mutationScope?.mutableSourceChanged === false &&
    String(receipt.value).includes('no mutable source changed')
  );
}

function receiptRow(job, receipt, required, problem = null) {
  const fallback = DESKTOP_GATE_NAMES[job] ?? job;
  if (!receipt) {
    return {
      job,
      gate: fallback,
      required,
      status: 'UNKNOWN',
      reason: problem ?? 'No receipt for this candidate.',
    };
  }
  const { status, missing, failed } = desktopCaseDecision(
    job,
    receipt.cases,
    receipt.status,
  );
  let verdict = status;
  let reason = receipt.reason ?? null;
  if (missing.length && verdict !== 'INFO')
    reason ??= `Required cases missing: ${missing.join(', ')}.`;
  if (failed.length)
    reason ??= `Required cases did not pass: ${failed.join(', ')}.`;
  if (!['PASS', 'FAIL', 'UNKNOWN', 'INFO'].includes(verdict)) {
    verdict = 'UNKNOWN';
    reason = 'Receipt status is unavailable.';
  }
  if (
    (verdict === 'INFO' && !reportScopeInfo(receipt)) ||
    (verdict === 'PASS' &&
      (!receipt.evidenceSha256 ||
        receipt.result !== 'success' ||
        receipt.exitCode !== 0))
  ) {
    verdict = 'UNKNOWN';
    reason =
      'The receipt does not contain the evidence needed for its decision.';
  }
  if (job === 'mutation-tests' && verdict === 'PASS') {
    const score =
      receipt.stryker?.detectedScore ?? Number.parseFloat(receipt.value);
    if (!Number.isFinite(score)) {
      verdict = 'UNKNOWN';
      reason = 'The applicable mutation score is unavailable.';
    } else if (score < MUTATION_BREAK) {
      verdict = 'FAIL';
      reason = `The measured mutation score is below ${MUTATION_BREAK}.`;
    }
  }
  return {
    ...receipt,
    gate: receipt.name ?? fallback,
    required,
    status: verdict,
    reason,
    missingCases: missing,
  };
}

function localReceipts(path, expected) {
  const accepted = new Map();
  const problems = new Map();
  for (const file of gateFiles(path)) {
    let receipt;
    try {
      receipt = readJson(file);
    } catch {
      problems.set(basename(file), 'Unreadable receipt.');
      continue;
    }
    if (receipt?.schemaVersion !== 1 || typeof receipt.job !== 'string')
      continue;
    if (!sameIdentity(receipt, expected)) {
      problems.set(
        receipt.job,
        'Receipt revision, run or attempt does not match this candidate.',
      );
      continue;
    }
    if (
      accepted.has(receipt.job) ||
      problems.get(receipt.job) === 'Multiple receipts match this candidate.'
    ) {
      accepted.delete(receipt.job);
      problems.set(receipt.job, 'Multiple receipts match this candidate.');
      continue;
    }
    accepted.set(receipt.job, receipt);
  }
  return { accepted, problems };
}

function sourceReadiness(path, expected) {
  if (!path) return { report: null, problem: null };
  try {
    const report = readJson(path);
    if (
      report.schemaVersion === 1 &&
      report.gate === 'ci-readiness' &&
      sameIdentity(report, expected) &&
      Array.isArray(report.rows) &&
      Array.isArray(report.requiredJobs)
    ) {
      return { report, problem: null };
    }
    return {
      report: null,
      problem: 'The CI readiness report belongs to another candidate or run.',
    };
  } catch {
    return {
      report: null,
      problem: 'The CI readiness report is missing or unreadable.',
    };
  }
}

function assessment(options, env) {
  const stage = options.stage;
  const expected = expectedIdentity(options, env);
  const { accepted, problems } = localReceipts(options.receipts, expected);
  const upstream = sourceReadiness(options.readiness, expected);
  const extra = (options.require ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const needed = new Set([
    ...REQUIRED[stage],
    ...extra,
    ...(upstream.report?.requiredJobs ?? []),
  ]);
  const upstreamRows = new Map(
    (upstream.report?.rows ?? []).map((row) => [row.job, row]),
  );
  const upstreamReceipts = upstream.report?.desktopReceipts ?? {};
  const rows = [
    ...new Set([...needed, ...upstreamRows.keys(), ...accepted.keys()]),
  ].map((job) => {
    const required = needed.has(job);
    const raw = upstreamReceipts[job] ?? accepted.get(job);
    if (raw) return receiptRow(job, raw, required);
    const source = upstreamRows.get(job);
    if (source) return { ...source, required };
    return receiptRow(job, null, required, problems.get(job));
  });
  const gaps = [
    ...rows
      .filter(
        (row) =>
          row.required &&
          row.status !== 'INFO' &&
          (row.status === 'UNKNOWN' ||
            row.missingCases?.length ||
            upstream.report?.jobs?.[row.job]?.gate === null),
      )
      .map((row) => row.job),
    ...(upstream.problem ? ['ci-readiness'] : []),
  ];
  const failed = rows.some(
    (row) => row.required && !['PASS', 'INFO'].includes(row.status),
  );
  const passed =
    !failed &&
    !upstream.problem &&
    (!upstream.report || upstream.report.status === 'PASS');
  return {
    schemaVersion: 1,
    stage,
    ...expected,
    headSha: upstream.report?.headSha || env.PR_HEAD_SHA || null,
    baseSha: upstream.report?.pullRequest?.baseSha || env.PR_BASE_SHA || null,
    runUrl:
      upstream.report?.runUrl ||
      (env.GITHUB_REPOSITORY && expected.runId
        ? `${env.GITHUB_SERVER_URL || 'https://github.com'}/${env.GITHUB_REPOSITORY}/actions/runs/${expected.runId}`
        : null),
    reportedAt: new Date().toISOString(),
    status: passed ? 'PASS' : 'BLOCKED',
    evidenceComplete: gaps.length === 0,
    evidenceGaps: gaps,
    notes: [
      ...(upstream.report?.failures ?? []).map(String),
      ...[upstream.problem].filter(Boolean),
    ],
    rows,
  };
}

function cell(value) {
  return String(value ?? '—')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[|<>\[\]`]/g, (character) => `\\${character}`);
}

function link(label, url) {
  if (!url) return '—';
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) return '—';
    return `[${label}](${parsed.href.replaceAll('(', '%28').replaceAll(')', '%29')})`;
  } catch {
    return '—';
  }
}

function desktopLines(row) {
  const statuses = ['pass', 'fail', 'flaky', 'skipped', 'unrun'];
  const required = DESKTOP_CASES[row.job];
  const recorded = new Map(
    (Array.isArray(row.cases) ? row.cases : [])
      .filter(Boolean)
      .map((item) => [item.id, item]),
  );
  const ids = [...new Set([...required, ...recorded.keys()])];
  const counts = Object.fromEntries(statuses.map((status) => [status, 0]));
  const cases = ids.map((id) => {
    const result = recorded.get(id);
    const status = result?.status ?? 'unrun';
    if (Object.hasOwn(counts, status)) counts[status] += 1;
    return `| ${cell(id)} | ${required.includes(id) ? 'Yes' : 'No'} | ${cell(status)} | ${cell(result?.title ?? result?.assertions?.join(', '))} |`;
  });
  const summary = statuses
    .map((status) => `${counts[status]} ${status}`)
    .join(', ');
  const heading = [`### ${cell(row.gate)}`, ''];
  if (row.status === 'INFO')
    return [...heading, cell(row.value ?? row.reason), ''];
  return [
    ...heading,
    `${required.length} required of ${ids.length} eligible cases. ${ids.length - counts.unrun - counts.skipped} executed. ${summary}.`,
    '',
    '| Case | Required | Result | Evidence |',
    '| --- | --- | --- | --- |',
    ...cases,
    '',
  ];
}

function render(report) {
  const desktopRows = report.rows.filter((row) =>
    Object.hasOwn(DESKTOP_CASES, row.job),
  );
  const video = desktopRows.find((row) => row.video?.url)?.video;
  const reportRows = report.rows.map((row) => {
    const proof = link('Artifact', row.artifactUrl);
    const job = link('Job', row.runUrl);
    return `| ${cell(row.gate)} | ${row.required ? 'Required' : 'Advisory'} | ${cell(row.status)} | ${cell(row.value ?? row.reason)} | ${cell(row.floor)} | ${proof === '—' ? job : proof} |`;
  });
  const reportDetails = [
    ...report.notes.map((note) => `- ${cell(note)}`),
    ...report.rows
      .filter((row) => row.reason)
      .map((row) => `- ${cell(row.job)}: ${cell(row.reason)}`),
  ];
  return [
    '# Maxframe quality report',
    '',
    `**Verdict** ${report.status} · **Stage** ${report.stage} · **Evidence** ${report.evidenceComplete ? 'Complete' : 'Incomplete'}`,
    '',
    `- Tested revision: ${cell(report.sha)}`,
    `- Head / base: ${cell(report.headSha)} / ${cell(report.baseSha)}`,
    `- Run / attempt: ${cell(report.runId)} / ${cell(report.runAttempt)} · ${link('Actions run', report.runUrl)}`,
    `- Report time: ${report.reportedAt}`,
    ...(video
      ? [
          `- UI recording: ${link('Desktop video', video.url)} · retained for ${cell(video.retentionDays)} days`,
        ]
      : desktopRows.some((row) => row.status !== 'INFO')
        ? ['- UI recording: unavailable for this run.']
        : []),
    '',
    '## Desktop E2E',
    '',
    ...desktopRows.flatMap(desktopLines),
    '## Quality gates',
    '',
    '| Gate | Policy | Result | Measurement | Rule | Evidence |',
    '| --- | --- | --- | --- | --- | --- |',
    ...reportRows,
    '',
    ...(reportDetails.length
      ? ['## Evidence notes', '', ...reportDetails, '']
      : []),
  ].join('\n');
}

try {
  const { values } = parseArgs({
    options: {
      stage: { type: 'string' },
      output: { type: 'string' },
      receipts: { type: 'string' },
      readiness: { type: 'string' },
      require: { type: 'string' },
      revision: { type: 'string' },
      'run-id': { type: 'string' },
      attempt: { type: 'string' },
    },
  });
  if (!Object.hasOwn(REQUIRED, values.stage) || !values.output) {
    throw new Error('Supply --stage pr|release and --output <directory>.');
  }
  const report = assessment(values, process.env);
  const markdown = render(report);
  mkdirSync(values.output, { recursive: true });
  writeFileSync(join(values.output, 'quality-report.md'), markdown);
  writeFileSync(
    join(values.output, 'quality-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${markdown}`);
  }
  console.log(`Desktop quality report: ${report.status}`);
  if (report.status !== 'PASS') process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
