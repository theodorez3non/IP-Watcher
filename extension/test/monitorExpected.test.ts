import { Monitor } from '../src/core/monitor';
import type { ProbeConfig } from '../src/core/monitor';
import { MemoryStateStore } from '../src/core/store';
import type { HttpGet } from '../src/core/types';

const A = 'http://a/trace';
const B = 'http://b/trace';
const C = 'http://c/trace';

function setup(initial: ProbeConfig[]) {
  const answers: Record<string, string | Error> = {};
  const calls: string[] = [];
  const get: HttpGet = async (url) => {
    calls.push(url);
    const a = answers[url];
    if (a === undefined) throw new Error(`no answer for ${url}`);
    if (a instanceof Error) throw a;
    return a;
  };
  let t = 0;
  let probes = initial;
  const monitor = new Monitor({
    get,
    store: new MemoryStateStore(),
    now: () => ++t,
    config: () => ({ ipv4Providers: ['http://v4a', 'http://v4b'], ipv6Providers: ['http://v6a'], nodeNames: {}, probes }),
  });
  answers['http://v4a'] = '1.1.1.1';
  answers['http://v4b'] = '1.1.1.1';
  answers['http://v6a'] = new Error('no ipv6');
  answers['https://ipwho.is/1.1.1.1'] = JSON.stringify({ success: true, country: 'Germany', country_code: 'DE', city: 'Frankfurt' });
  const seen = (url: string, ip: string, loc = 'NL') => { answers[url] = `ip=${ip}\nloc=${loc}\n`; };
  return { monitor, seen, calls, setProbes: (p: ProbeConfig[]) => { probes = p; } };
}

describe('startup check', () => {
  test('the first check queries every configured location', async () => {
    const w = setup([{ name: 'A', url: A }, { name: 'B', url: B }, { name: 'C', url: C }]);
    w.seen(A, '10.0.0.1'); w.seen(B, '10.0.0.2'); w.seen(C, '10.0.0.3');
    await w.monitor.check('manual');
    expect(new Set(w.calls.filter((u) => u.endsWith('/trace')))).toEqual(new Set([A, B, C]));
  });
});

describe('expected IP', () => {
  test('a matching expected IP gives no alarm at startup', async () => {
    const w = setup([{ name: 'A', url: A, expectedIp: '10.0.0.1' }]);
    w.seen(A, '10.0.0.1');
    const r = await w.monitor.check('manual');
    expect(r.newChanges).toEqual([]);
    expect(r.state.status).toBe('ok');
  });

  test('a different address than expected alarms immediately, already on the first check', async () => {
    const w = setup([{ name: 'A', url: A, expectedIp: '10.0.0.1' }]);
    w.seen(A, '10.0.0.99');
    const r = await w.monitor.check('manual');
    expect(r.newChanges).toHaveLength(1);
    expect(r.newChanges[0]).toMatchObject({ probe: 'A', severity: 'critical' });
    expect(r.newChanges[0].from?.ip).toBe('10.0.0.1');
    expect(r.state.status).toBe('critical');
    expect(r.state.history).toHaveLength(1);
  });

  test('the alarm clears by itself when the service sees the expected address again', async () => {
    const w = setup([{ name: 'A', url: A, expectedIp: '10.0.0.1' }]);
    w.seen(A, '10.0.0.99');
    await w.monitor.check('manual');
    w.seen(A, '10.0.0.1');
    const r = await w.monitor.check('timer');
    expect(r.state.pending).toEqual([]);
    expect(r.state.status).toBe('ok');
  });

  test('a pinned location cannot be accepted, and accept() keeps its expectation', async () => {
    const w = setup([{ name: 'A', url: A, expectedIp: '10.0.0.1' }]);
    w.seen(A, '10.0.0.99');
    const change = (await w.monitor.check('manual')).newChanges[0];
    expect(w.monitor.isPinned(change)).toBe(true);
    expect(w.monitor.acceptChange(change)).toBe(false);
    w.monitor.accept();
    const r = await w.monitor.check('timer');
    expect(r.state.status).toBe('critical');
  });

  test('a location without an expected IP is not pinned', async () => {
    const w = setup([{ name: 'A', url: A }]);
    w.seen(A, '10.0.0.1');
    await w.monitor.check('manual');
    w.seen(A, '10.0.0.2');
    const change = (await w.monitor.check('timer')).newChanges[0];
    expect(w.monitor.isPinned(change)).toBe(false);
  });

  test('clearing the expected IP makes the location learn its address again', async () => {
    const w = setup([{ name: 'A', url: A, expectedIp: '10.0.0.1' }]);
    w.seen(A, '10.0.0.99');
    await w.monitor.check('manual');
    w.setProbes([{ name: 'A', url: A }]);
    const r = await w.monitor.check('timer');
    expect(r.state.pending).toEqual([]);
    expect(r.state.probes.A.baseline?.ip).toBe('10.0.0.99');
    expect(r.state.status).toBe('ok');
  });
});
