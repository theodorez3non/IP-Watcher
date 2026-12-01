import * as fs from 'fs';
import * as path from 'path';

const FOCUS_GRACE_MS = 5000;

/** True when no VS Code window has reported focus for a while, i.e. the user is in another program. */
export function noWindowFocused(lastFocusedAt: number, now: number): boolean {
  return now - lastFocusedAt > FOCUS_GRACE_MS;
}

/** Every focused VS Code window stamps a shared file; the checking window reads it to decide on a toast. */
export class FocusBeacon {
  constructor(private readonly filePath: string, private readonly now: () => number) {}

  mark(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify({ at: this.now() }));
    } catch {
      // best effort
    }
  }

  lastFocusedAt(): number {
    try {
      const at = JSON.parse(fs.readFileSync(this.filePath, 'utf8'))?.at;
      return typeof at === 'number' ? at : 0;
    } catch {
      return 0;
    }
  }
}

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// PowerShell's own AppUserModelID: always registered, so the toast shows without installing anything.
const APP_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

/** A Windows toast via the built-in WinRT API. All text is XML-escaped, so it cannot break out of the script. */
export function toastScript(title: string, body: string): string {
  const content =
    `<toast scenario="reminder"><visual><binding template="ToastGeneric">` +
    `<text>${xml(title)}</text><text>${xml(body)}</text>` +
    `</binding></visual><audio silent="true"/></toast>`;
  return [
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    '$x = New-Object Windows.Data.Xml.Dom.XmlDocument',
    `$x.LoadXml('${content}')`,
    `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${APP_ID}').Show([Windows.UI.Notifications.ToastNotification]::new($x))`,
  ].join('\n');
}

/** For `powershell -EncodedCommand`: base64 of UTF-16LE, so no quoting through a shell is involved. */
export function encodePowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

export function decodeForTest(encoded: string): string {
  return Buffer.from(encoded, 'base64').toString('utf16le');
}
