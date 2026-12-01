import type { CheckReason } from './monitor';

const TICK_MS = 1000;
const FINGERPRINT_EVERY_MS = 3000;

export interface SchedulerOptions {
  intervalMs: () => number;
  readFingerprint: () => string;
  /** Runs one check; returns the delay for a follow-up recheck, or null. */
  run: (reason: CheckReason) => Promise<number | null>;
  now: () => number;
  isLeader: () => boolean;
}

export class Scheduler {
  private timer: ReturnType<typeof setInterval> | undefined;
  private recheckTimer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private queued: CheckReason | null = null;
  private lastRunAt = -Infinity;
  private lastTickAt = 0;
  private lastFingerprintAt = 0;
  private lastFingerprint = '';

  constructor(private readonly opts: SchedulerOptions) {}

  start(): void {
    this.lastTickAt = this.opts.now();
    this.lastFingerprintAt = this.lastTickAt;
    this.lastFingerprint = this.opts.readFingerprint();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.trigger('manual'); // every window checks everything once at startup
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    if (this.recheckTimer !== undefined) clearTimeout(this.recheckTimer);
    this.timer = undefined;
    this.recheckTimer = undefined;
  }

  trigger(reason: CheckReason): void {
    if (this.running) {
      this.queued = reason;
      return;
    }
    this.running = true;
    this.lastRunAt = this.opts.now();
    this.opts.run(reason)
      .then((recheckInMs) => {
        if (recheckInMs !== null && this.timer !== undefined) {
          this.recheckTimer = setTimeout(() => this.trigger('recheck'), recheckInMs);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        this.running = false;
        const next = this.queued;
        this.queued = null;
        if (next !== null && this.timer !== undefined) this.trigger(next);
      });
  }

  private tick(): void {
    const now = this.opts.now();
    const interval = this.opts.intervalMs();
    const slept = now - this.lastTickAt > 3 * interval;
    this.lastTickAt = now;
    if (!this.opts.isLeader()) return;

    if (now - this.lastFingerprintAt >= FINGERPRINT_EVERY_MS) {
      this.lastFingerprintAt = now;
      const fp = this.opts.readFingerprint();
      if (fp !== this.lastFingerprint) {
        this.lastFingerprint = fp;
        this.trigger('network');
        return;
      }
    }
    if (slept) {
      this.trigger('wake');
      return;
    }
    if (now - this.lastRunAt >= interval) this.trigger('timer');
  }
}
