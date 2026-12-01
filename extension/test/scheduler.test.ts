import { afterEach, beforeEach, vi } from 'vitest';
import * as os from 'os';
import { Scheduler } from '../src/core/scheduler';
import { fingerprint } from '../src/core/netFingerprint';
import type { CheckReason } from '../src/core/monitor';

const INTERVAL = 10000;

function setup(opts: { leader?: boolean; recheckOnFirst?: number } = {}) {
  let t = 0;
  let fp = 'a';
  let leader = opts.leader ?? true;
  const reasons: CheckReason[] = [];
  let first = true;
  const scheduler = new Scheduler({
    intervalMs: () => INTERVAL,
    readFingerprint: () => fp,
    run: async (reason) => {
      reasons.push(reason);
      if (first) {
        first = false;
        return opts.recheckOnFirst ?? null;
      }
      return null;
    },
    now: () => t,
    isLeader: () => leader,
  });
  const step = async (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      t += 1000;
      await vi.advanceTimersByTimeAsync(1000);
    }
  };
  return {
    scheduler, reasons, step,
    setFp: (v: string) => { fp = v; },
    jumpClock: (ms: number) => { t += ms; },
    setLeader: (v: boolean) => { leader = v; },
  };
}

describe('Scheduler', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  test('runs a manual check at start', () => {
    const s = setup();
    s.scheduler.start();
    expect(s.reasons).toEqual(['manual']);
    s.scheduler.stop();
  });

  test('runs a timer check after one interval', async () => {
    const s = setup();
    s.scheduler.start();
    await s.step(9);
    expect(s.reasons).toEqual(['manual']);
    await s.step(1);
    expect(s.reasons).toEqual(['manual', 'timer']);
    s.scheduler.stop();
  });

  test('a changed network fingerprint triggers a network check within 3 seconds', async () => {
    const s = setup();
    s.scheduler.start();
    s.setFp('b');
    await s.step(3);
    expect(s.reasons).toContain('network');
    s.scheduler.stop();
  });

  test('a long clock jump triggers a wake check', async () => {
    const s = setup();
    s.scheduler.start();
    s.jumpClock(10 * INTERVAL);
    await s.step(1);
    expect(s.reasons).toContain('wake');
    s.scheduler.stop();
  });

  test('a returned recheck delay triggers a recheck check', async () => {
    const s = setup({ recheckOnFirst: 2000 });
    s.scheduler.start();
    await s.step(1);
    expect(s.reasons).toEqual(['manual']);
    await s.step(1);
    expect(s.reasons).toEqual(['manual', 'recheck']);
    s.scheduler.stop();
  });

  test('a window that is not the leader checks once at startup and then never again', async () => {
    const s = setup({ leader: false });
    s.scheduler.start();
    s.setFp('b');
    await s.step(30);
    expect(s.reasons).toEqual(['manual']);
    s.scheduler.stop();
  });

  test('stop() cancels future checks', async () => {
    const s = setup();
    s.scheduler.start();
    s.scheduler.stop();
    await s.step(30);
    expect(s.reasons).toEqual(['manual']);
  });
});

describe('fingerprint', () => {
  const addr = (address: string, internal: boolean) => ({ address, internal, family: 'IPv4', netmask: '', mac: '', cidr: null }) as os.NetworkInterfaceInfo;

  test('ignores internal interfaces', () => {
    expect(fingerprint({ lo: [addr('127.0.0.1', true)], eth0: [addr('10.0.0.2', false)] })).toBe('eth0|10.0.0.2');
  });

  test('does not depend on key order', () => {
    const a = fingerprint({ eth0: [addr('10.0.0.2', false)], tun0: [addr('10.8.0.2', false)] });
    const b = fingerprint({ tun0: [addr('10.8.0.2', false)], eth0: [addr('10.0.0.2', false)] });
    expect(a).toBe(b);
  });
});
