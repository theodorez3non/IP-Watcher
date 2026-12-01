import { afterEach, beforeEach, vi } from 'vitest';
import { withDeadline } from '../src/core/deadline';

describe('withDeadline', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  test('rejects and calls onTimeout when the promise never settles', async () => {
    const onTimeout = vi.fn();
    const p = withDeadline(new Promise<string>(() => undefined), 4000, onTimeout);
    const assertion = expect(p).rejects.toThrow('deadline');
    await vi.advanceTimersByTimeAsync(4000);
    await assertion;
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  test('passes the value through and does not call onTimeout when the promise resolves in time', async () => {
    const onTimeout = vi.fn();
    const result = await withDeadline(Promise.resolve('ok'), 4000, onTimeout);
    await vi.advanceTimersByTimeAsync(10000);
    expect(result).toBe('ok');
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
