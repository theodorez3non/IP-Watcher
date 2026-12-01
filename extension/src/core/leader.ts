import * as fs from 'fs';
import * as path from 'path';

interface LockData { id: string; at: number; }

export class LeaderLock {
  constructor(
    private readonly lockPath: string,
    private readonly id: string,
    private readonly now: () => number,
    private readonly staleMs = 30000,
  ) {}

  tryAcquire(): boolean {
    const current = this.read();
    const free = current === null || current.id === this.id || this.now() - current.at > this.staleMs;
    if (!free) return false;
    try {
      fs.mkdirSync(path.dirname(this.lockPath), { recursive: true });
      fs.writeFileSync(this.lockPath, JSON.stringify({ id: this.id, at: this.now() } satisfies LockData));
    } catch {
      return false;
    }
    return this.read()?.id === this.id;
  }

  release(): void {
    if (this.read()?.id !== this.id) return;
    try {
      fs.unlinkSync(this.lockPath);
    } catch {
      // already gone
    }
  }

  private read(): LockData | null {
    try {
      const d = JSON.parse(fs.readFileSync(this.lockPath, 'utf8'));
      return typeof d?.id === 'string' && typeof d?.at === 'number' ? d : null;
    } catch {
      return null;
    }
  }
}

/**
 * Asks the lock again when the renew period has passed, so a window that slept
 * or lost the lock stops acting as leader at its very next tick.
 */
export class LeaderGate {
  private cached = false;
  private lastAt = -Infinity;

  constructor(
    private readonly lock: { tryAcquire(): boolean },
    private readonly now: () => number,
    private readonly renewMs = 5000,
  ) {}

  isLeader(): boolean {
    const n = this.now();
    if (n - this.lastAt >= this.renewMs) {
      this.cached = this.lock.tryAcquire();
      this.lastAt = n;
    }
    return this.cached;
  }
}
