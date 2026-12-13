import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const ROOT = 'src-tauri';
const TOOLS = ['yt-dlp.exe', 'ffmpeg.exe'];
const WINDOW_PERMISSIONS = new Set([
  'core:event:allow-listen',
  'core:event:allow-unlisten',
]);

function config(name) {
  return JSON.parse(readFileSync(join(ROOT, name), 'utf8'));
}

function validateWindowCapability(base) {
  const capability = config('capabilities/main.json');
  const capabilities = base.app?.security?.capabilities;
  if (
    !Array.isArray(capabilities) ||
    capabilities.length !== 1 ||
    capabilities[0] !== 'main'
  ) {
    throw new Error('Tauri must activate only the main window capability.');
  }
  if (
    capability.identifier !== 'main' ||
    !Array.isArray(capability.windows) ||
    capability.windows.length !== 1 ||
    capability.windows[0] !== 'main' ||
    capability.remote !== undefined ||
    capability.local === false
  ) {
    throw new Error(
      'The desktop capability must be limited to local main-window content.',
    );
  }
  const permissions = capability.permissions;
  if (
    !Array.isArray(permissions) ||
    permissions.length !== WINDOW_PERMISSIONS.size ||
    new Set(permissions).size !== WINDOW_PERMISSIONS.size ||
    permissions.some((permission) => !WINDOW_PERMISSIONS.has(permission))
  ) {
    throw new Error(
      'The main window may listen and unlisten for progress. Native tool execution belongs to Rust.',
    );
  }
}

function validateContentPolicy(security) {
  if (
    typeof security?.csp !== 'string' ||
    security.dangerousDisableAssetCspModification
  ) {
    throw new Error(
      'The main window must enforce its content security policy.',
    );
  }
  const entries = security.csp
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [directive, ...sources] = entry.split(/\s+/u);
      return [directive.toLowerCase(), sources];
    });
  const directives = new Map(entries);
  if (directives.size !== entries.length) {
    throw new Error('Tauri content security directives must be unique.');
  }
  for (const [directive, expected] of [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'"]],
    ['connect-src', ["'self'", 'http://ipc.localhost', 'ipc:']],
  ]) {
    const sources = directives.get(directive) ?? [];
    if (
      sources.length !== expected.length ||
      !expected.every((source) => sources.includes(source))
    ) {
      throw new Error(`Unexpected source permissions in Tauri ${directive}.`);
    }
  }
  if (directives.has('script-src-elem') || directives.has('script-src-attr')) {
    throw new Error('Tauri script sources must use the common script policy.');
  }
}

function validateMediaResources(bundle, checkFiles) {
  const resources = bundle.bundle?.resources;
  for (const name of TOOLS) {
    const source = `binaries/${name}`;
    if (resources?.[source] !== `media/${name}`) {
      throw new Error(
        `Windows bundling must place ${name} in the app media directory.`,
      );
    }
    if (checkFiles) {
      const executable = readFileSync(join(ROOT, source));
      if (
        executable.length < 64 ||
        executable.subarray(0, 2).toString('ascii') !== 'MZ'
      ) {
        throw new Error(
          `Staged ${name} does not have a Windows executable header.`,
        );
      }
    }
  }
}

try {
  const { values } = parseArgs({ options: { files: { type: 'boolean' } } });
  const base = config('tauri.conf.json');
  validateWindowCapability(base);
  validateContentPolicy(base.app.security);
  validateMediaResources(config('tauri.bundle.json'), values.files);
  console.log(
    `Tauri boundary: local window permissions, content policy, and packaged media paths pass${values.files ? ' with staged Windows binaries' : ''}.`,
  );
} catch (error) {
  console.error(`Tauri boundary: ${error.message}`);
  process.exitCode = 1;
}
