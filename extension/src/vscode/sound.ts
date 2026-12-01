import { spawn } from 'child_process';
import { encodePowerShell, toastScript } from '../core/toast';

const SCRIPT = '[System.Media.SystemSounds]::Exclamation.Play(); Start-Sleep -Milliseconds 700';

export function playAlert(): void {
  if (process.platform !== 'win32') return;
  try {
    const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      windowsHide: true,
      stdio: 'ignore',
    });
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // sound is optional
  }
}

/** Windows toast, visible over any program and without taking focus. Text is escaped in toastScript. */
export function showToast(title: string, body: string): void {
  if (process.platform !== 'win32') return;
  try {
    const child = spawn(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodePowerShell(toastScript(title, body))],
      { windowsHide: true, stdio: 'ignore' },
    );
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // the modal in VS Code still shows when the user comes back
  }
}
