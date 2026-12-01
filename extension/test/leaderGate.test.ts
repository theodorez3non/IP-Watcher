import { LeaderGate } from '../src/core/leader';

describe('LeaderGate', () => {
  test('re-acquires only after the renew period and always reflects the lock result', () => {
    let now = 0;
    let result = true;
    let calls = 0;
    const gate = new LeaderGate({ tryAcquire: () => { calls++; return result; } }, () => now, 5000);

    expect(gate.isLeader()).toBe(true);
    expect(calls).toBe(1);

    now = 4000;
    result = false;
    expect(gate.isLeader()).toBe(true); // cached, lock not asked yet
    expect(calls).toBe(1);

    now = 5000;
    expect(gate.isLeader()).toBe(false); // renew period passed, lock asked again
    expect(calls).toBe(2);
  });

  test('a window that slept past the renew period must ask the lock before acting', () => {
    let now = 0;
    let result = true;
    const gate = new LeaderGate({ tryAcquire: () => result }, () => now, 5000);
    gate.isLeader();
    now = 120000; // slept
    result = false; // another window took over
    expect(gate.isLeader()).toBe(false);
  });
});
