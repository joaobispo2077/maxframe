import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

export const debugPort = Number(
  process.env.MAXFRAME_NATIVE_DRIVER_PORT ??
    Number(process.env.MAXFRAME_WEBDRIVER_PORT ?? 4444) + 100,
);
export const debuggerAddress = '127.0.0.1:' + debugPort;
let app;

export async function stopApp() {
  if (!app || app.exitCode !== null || app.signalCode) return;
  const closed = once(app, 'exit');
  app.kill();
  await closed;
}

export async function launchApp() {
  await stopApp();
  const env = {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
      '--remote-debugging-port=' + debugPort,
  };
  if (env.MAXFRAME_WEBVIEW_PROFILE)
    env.WEBVIEW2_USER_DATA_FOLDER = env.MAXFRAME_WEBVIEW_PROFILE;
  app = spawn(env.MAXFRAME_TEST_APP, [], { env, stdio: 'inherit' });
  await once(app, 'spawn');
  for (let i = 0; i < 150; i++) {
    if (app.exitCode !== null)
      throw new Error('Maxframe exited during startup: ' + app.exitCode);
    const pages = await fetch('http://' + debuggerAddress + '/json/list', {
      signal: AbortSignal.timeout(1000),
    })
      .then((response) => response.json())
      .catch(() => []);
    if (
      pages.some(
        (page) =>
          page.type === 'page' &&
          /^(https?:\/\/(tauri\.localhost|127\.0\.0\.1:1420)|tauri:\/\/localhost)\//u.test(
            page.url,
          ),
      )
    )
      return;
    await delay(200);
  }
  await stopApp();
  throw new Error(
    'The Maxframe WebView2 page did not start on ' + debuggerAddress,
  );
}
