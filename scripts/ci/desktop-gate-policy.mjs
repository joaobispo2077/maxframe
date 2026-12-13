export const DESKTOP_CASES = Object.freeze({
  'desktop-core': Object.freeze(['UI-01', 'UI-02', 'UI-05', 'UI-06']),
  'desktop-full': Object.freeze([
    ...Array.from(
      { length: 11 },
      (_, index) => `UI-${String(index + 1).padStart(2, '0')}`,
    ),
    'WIN-02',
    'WIN-03',
    'WIN-04',
  ]),
  'windows-installer': Object.freeze(['WIN-01']),
  'windows-portable': Object.freeze(['WIN-05']),
});

export const DESKTOP_GATE_NAMES = Object.freeze({
  'desktop-core': 'Desktop E2E (Tauri core)',
  'desktop-full': 'Desktop E2E (Tauri full)',
  'windows-installer': 'Windows installer',
  'windows-portable': 'Windows portable',
  'rust-checks': 'Rust checks',
  'cypress-renderer': 'Cypress renderer',
  mutation: 'Mutation Tests (Stryker)',
});

const CASE_STATUS = {
  pass: 'pass',
  passed: 'pass',
  fail: 'fail',
  failed: 'fail',
  flaky: 'flaky',
  skipped: 'skipped',
  pending: 'skipped',
  unrun: 'unrun',
};

function testStatus(test) {
  const status =
    CASE_STATUS[String(test.status ?? test.state ?? '').toLowerCase()];
  if (
    status === 'pass' &&
    Number(test.retries?.attempts ?? test.retryCount ?? test.retries ?? 0) > 0
  ) {
    return 'flaky';
  }
  return status ?? (test.error ? 'fail' : 'unrun');
}

function desktopCase(test) {
  if (!test || typeof test !== 'object') return null;
  const title = typeof test.title === 'string' ? test.title : (test.name ?? '');
  const match = `${test.id ?? ''} ${title}`.match(/\b(?:UI|WIN)-\d{2}\b/);
  const id = match?.[0];
  if (!id) return null;
  return {
    id,
    title: String(title || id),
    status: testStatus(test),
    assertions: Array.isArray(test.assertions)
      ? test.assertions.filter((value) => typeof value === 'string')
      : [],
  };
}

function testResults(report) {
  if (!report || typeof report !== 'object') return [];
  if (Array.isArray(report)) return report.flatMap(testResults);
  if (Array.isArray(report.cases))
    return report.cases.map(desktopCase).filter(Boolean);
  const results = [];
  for (const key of ['results', 'suites', 'specs']) {
    if (Array.isArray(report[key]))
      results.push(...report[key].flatMap(testResults));
  }
  if (Array.isArray(report.tests)) {
    results.push(
      ...report.tests.map((test) => desktopCase(test)).filter(Boolean),
    );
  }
  return results;
}

export function collectDesktopCases(reports) {
  const cases = new Map();
  for (const result of reports.flatMap(testResults)) {
    const previous = cases.get(result.id);
    if (!previous) {
      cases.set(result.id, result);
      continue;
    }
    const statuses = [previous.status, result.status];
    let status = previous.status;
    if (statuses.includes('fail')) status = 'fail';
    else if (statuses.includes('flaky')) status = 'flaky';
    else if (statuses.includes('pass')) status = 'pass';
    cases.set(result.id, {
      ...result,
      status,
      assertions: [...new Set([...previous.assertions, ...result.assertions])],
    });
  }
  return [...cases.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function desktopCaseDecision(job, cases, status) {
  const required = DESKTOP_CASES[job] ?? [];
  const missing = [];
  const failed = [];
  for (const id of required) {
    const result =
      Array.isArray(cases) && cases.find((test) => test?.id === id);
    if (!result || result.status === 'unrun' || result.status === 'skipped') {
      missing.push(id);
    } else if (result.status !== 'pass') {
      failed.push(id);
    }
  }
  if (status === 'PASS') {
    if (failed.length) status = 'FAIL';
    else if (missing.length) status = 'UNKNOWN';
  }
  return { status, required, missing, failed };
}

export function desktopScopeInfo(job, receipt) {
  return (
    ['desktop-core', 'rust-checks'].includes(job) &&
    receipt?.scope?.applicable === false &&
    typeof receipt.scope.reason === 'string' &&
    receipt.scope.reason.trim().length > 0
  );
}
