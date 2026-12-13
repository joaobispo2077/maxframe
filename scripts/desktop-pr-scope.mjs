import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

let applicable = true;
if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  const { PR_BASE_SHA: base, PR_HEAD_SHA: head } = process.env;
  if (
    !/^[a-f0-9]{40}$/iu.test(base ?? '') ||
    !/^[a-f0-9]{40}$/iu.test(head ?? '')
  ) {
    throw new Error('Pull request scope needs the base and head revisions');
  }
  const files = execFileSync(
    'git',
    ['diff', '--no-renames', '--name-only', '-z', `${base}...${head}`],
    {
      encoding: 'utf8',
    },
  )
    .split('\0')
    .filter(Boolean);
  applicable = files.some(
    (file) =>
      /^(?:src|src-tauri|packages|buildResources|tests|scripts|types|\.github\/workflows|\.github\/actions)\//u.test(
        file,
      ) ||
      /^(?:package(?:-lock)?\.json|wdio\.desktop\.conf\.mjs|tsconfig\.json)$/u.test(
        file,
      ),
  );
}
const result = `applicable=${applicable}\n`;
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, result);
console.log(result.trim());
