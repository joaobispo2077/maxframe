import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function readSource(path) {
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch (error) {
    return {
      path,
      sha256: null,
      input: null,
      error: error.code ?? 'unreadable input',
    };
  }
  const digest = sha256(bytes);
  try {
    const input = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    return { path, sha256: digest, input, error: null };
  } catch {
    return { path, sha256: digest, input: null, error: 'invalid JSON' };
  }
}

export function writeDependencyEvidence({
  sources,
  evaluate,
  summarize,
  evidencePath,
  includeSourceReport = false,
}) {
  const graphs = Object.fromEntries(
    Object.entries(sources).map(([scope, path]) => {
      const { input, ...source } = readSource(path);
      const { status, value, floor, metrics } = evaluate(input);
      const graph = { status, value, floor, metrics, source };
      if (includeSourceReport) graph.report = input;
      return [scope, graph];
    }),
  );
  const all = Object.values(graphs);
  const status = all.some((graph) => graph.status === 'FAIL')
    ? 'FAIL'
    : all.every((graph) => graph.status === 'PASS')
      ? 'PASS'
      : 'UNKNOWN';
  const value = Object.entries(graphs)
    .map(([scope, graph]) => `${scope} ${summarize(graph)}`)
    .join(' · ');
  for (const [scope, graph] of Object.entries(graphs))
    console.log(scope, graph.value);
  const evidence = `${JSON.stringify({ status, graphs }, null, 2)}\n`;
  mkdirSync(dirname(evidencePath), { recursive: true });
  writeFileSync(evidencePath, evidence);
  const metrics = Object.fromEntries(
    Object.entries(graphs).map(([scope, graph]) => [
      scope,
      { status: graph.status, ...graph.metrics },
    ]),
  );
  return {
    status,
    value,
    floor: `${all[0].floor} in each graph`,
    metrics: { graphs: metrics },
    evidencePath,
    evidenceSha256: sha256(evidence),
  };
}
