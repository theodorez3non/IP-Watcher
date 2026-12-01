import * as fs from 'fs';
import * as path from 'path';
import type { Change } from './types';

type Claimed = Record<string, string>;

/**
 * Shared across VS Code windows (one small file). Hands each pending change to exactly one
 * caller, so one IP change produces one alert no matter which window shows it.
 */
export class AlertClaims {
  constructor(private readonly filePath: string) {}

  claim(pending: Change[]): Change[] {
    const stored = this.read();
    const next: Claimed = {};
    const fresh: Change[] = [];
    for (const c of pending) {
      const id = c.probe ? `probe:${c.probe}` : c.family;
      const key = c.to?.ip ?? '-';
      next[id] = key;
      if (stored[id] !== key) fresh.push(c);
    }
    if (JSON.stringify(next) !== JSON.stringify(stored)) this.write(next);
    return fresh;
  }

  private read(): Claimed {
    try {
      const d = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      return d && typeof d === 'object' ? d : {};
    } catch {
      return {};
    }
  }

  private write(c: Claimed): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(c));
      fs.renameSync(tmp, this.filePath);
    } catch {
      // best effort: worst case the alert is shown again
    }
  }
}
