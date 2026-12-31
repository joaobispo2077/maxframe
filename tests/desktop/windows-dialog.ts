import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

// UI Automation identifies the correct native dialog. Windows sends the
// standard accept or close command to that dialog's HWND.
export async function respondToDialog(
  title: string,
  action: 'accept' | 'cancel',
) {
  const script = String.raw`
$ErrorActionPreference = "Stop"
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MaxframeDialog {
  [DllImport("user32.dll")]
  public static extern IntPtr GetDlgItem(IntPtr window, int id);
  [DllImport("user32.dll", SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $children = [System.Windows.Automation.TreeScope]::Children
  $descendants = [System.Windows.Automation.TreeScope]::Descendants
  $pidPath = Join-Path -Path $env:MAXFRAME_TEST_PROFILE -ChildPath "app.pid"
  $appProcessId = [int](Get-Content -LiteralPath $pidPath -Raw)
  $appProcess = Get-Process -Id $appProcessId -ErrorAction SilentlyContinue
  if ($null -eq $appProcess -or $appProcess.Path -ne $env:MAXFRAME_TEST_APP) {
    throw "The desktop test app does not match its PID"
  }
  $name = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, $env:MAXFRAME_DIALOG_TITLE
  )
  $pidCondition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $appProcessId
  )
  $conditions = [System.Windows.Automation.Condition[]]@($name, $pidCondition)
  $picker = [System.Windows.Automation.AndCondition]::new($conditions)
  $dialog = $null
  for ($tries = 0; $tries -lt 80 -and $null -eq $dialog; $tries++) {
    $dialog = $root.FindFirst($children, $picker)
    if ($null -eq $dialog) {
      foreach ($window in $root.FindAll($children, $pidCondition)) {
        $dialog = $window.FindFirst($descendants, $picker)
        if ($null -ne $dialog) { break }
      }
    }
    if ($null -eq $dialog) { Start-Sleep -Milliseconds 150 }
  }
  if ($null -eq $dialog) { throw "The requested dialog did not open in the exact test app" }
  $handle = [IntPtr]$dialog.Current.NativeWindowHandle
  if ($handle -eq [IntPtr]::Zero) { throw "The dialog does not expose a native window handle" }

  if ($env:MAXFRAME_DIALOG_ACTION -eq "accept") {
    $button = [MaxframeDialog]::GetDlgItem($handle, 1)
    $posted = [MaxframeDialog]::PostMessage($handle, 0x0111, [IntPtr]1, $button)
  } else {
    $posted = [MaxframeDialog]::PostMessage($handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
  }
  if (!$posted) { throw "Windows rejected the native dialog command" }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
`;
  try {
    await run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Sta', '-Command', script],
      {
        env: {
          ...process.env,
          MAXFRAME_DIALOG_ACTION: action,
          MAXFRAME_DIALOG_TITLE: title,
        },
        timeout: 22_000,
        windowsHide: true,
      },
    );
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Error(
      `Windows could not ${action} the "${title}" dialog: ${stderr || 'the automation command timed out'}`,
    );
  }
}
