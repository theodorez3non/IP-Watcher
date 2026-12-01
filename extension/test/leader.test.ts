import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { LeaderLock } from '../src/core/leader';

function lockPath(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ipwatch-lock-')), 'sub', 'leader.lock');
}

describe('LeaderLock', () => {
  test('the first window acquires, the second cannot', () => {
    const p = lockPath();
    let now = 1000;
    const a = new LeaderLock(p, 'A', () => now);
    const b = new LeaderLock(p, 'B', () => now);
    expect(a.tryAcquire()).toBe(true);
    expect(b.tryAcquire()).toBe(false);
  });

  test('the owner can renew its own lock', () => {
    const p = lockPath();
    const a = new LeaderLock(p, 'A', () => 1000);
    expect(a.tryAcquire()).toBe(true);
    expect(a.tryAcquire()).toBe(true);
  });

  test('after release the other window can acquire', () => {
    const p = lockPath();
    const a = new LeaderLock(p, 'A', () => 1000);
    const b = new LeaderLock(p, 'B', () => 1000);
    a.tryAcquire();
    a.release();
    expect(b.tryAcquire()).toBe(true);
  });

  test('a stale lock (older than 30 s) is taken over', () => {
    const p = lockPath();
    let now = 1000;
    const a = new LeaderLock(p, 'A', () => now);
    const b = new LeaderLock(p, 'B', () => now);
    a.tryAcquire();
    now += 30001;
    expect(b.tryAcquire()).toBe(true);
    expect(a.tryAcquire()).toBe(false);
  });

  test('release does not remove a lock owned by someone else', () => {
    const p = lockPath();
    const a = new LeaderLock(p, 'A', () => 1000);
    const b = new LeaderLock(p, 'B', () => 1000);
    a.tryAcquire();
    b.release();
    expect(b.tryAcquire()).toBe(false);
  });

  test('a corrupt lock file is treated as free', () => {
    const p = lockPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, 'garbage');
    expect(new LeaderLock(p, 'A', () => 1000).tryAcquire()).toBe(true);
  });
});
