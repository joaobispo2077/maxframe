/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'domain-does-not-import-infrastructure',
      comment: 'Domain stays free of infrastructure adapters.',
      severity: 'error',
      from: { path: '^src/domain/' },
      to: { path: '^src/infrastructure/' },
    },
    {
      name: 'renderer-uses-tauri-bridge',
      comment: 'Native commands and events go through the Tauri adapter.',
      severity: 'error',
      from: {
        path: '^packages/renderer/src/',
        pathNot: '^packages/renderer/src/lib/tauriApi[.]ts$',
      },
      to: { path: '(^|/)@tauri-apps/' },
    },
    {
      name: 'renderer-does-not-import-node',
      comment: 'Renderer source does not import Node built-ins.',
      severity: 'error',
      from: { path: '^packages/renderer/src/' },
      to: { dependencyTypes: ['core'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
    },
  },
};
