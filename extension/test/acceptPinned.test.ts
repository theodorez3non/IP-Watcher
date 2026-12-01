import { Monitor } from '../src/core/monitor';
import type { ProbeConfig } from '../src/core/monitor';
import { setExpectedIp } from '../src/core/settingsModel';
import { MemoryStateStore } from '../src/core/store';
import type { HttpGet } from '../src/core/types';

const OPENAI = 'http://openai/trace';

function setup(initial: ProbeConfig[]) {
  const answers: Record<string, string | Error> = {
    'http://v4a': '1.1.1.1', 'http://v4b': '1.1.1.1', 'http://v6a': new Error('no ipv6'),
  };
  const get: HttpGet = async (url) => {
    const a = answers[url];
    if (a === undefined) throw new Error(`no answer for ${url}`);
    if (a instanceof Error) throw a;
    return a;
  };
  let t = 0;
  let probes = initial;
  const monitor = new Monitor({
    get, store: new MemoryStateStore(), now: () => ++t,
    config: () => ({ ipv4Providers: ['http://v4a', 'http://v4b'], ipv6Providers: ['http://v6a'], nodeNames: {}, probes }),
  });
  answers[OPENAI] = 'ip=198.51.100.167\nloc=NL\n';
  return { monitor, setProbes: (p: ProbeConfig[]) => { probes = p; } };
}

describe('accepting a service that has an expected IP (the reported bug)', () => {
  test('reproduction: expected 42.x, the service sees 91.x, accept is refused while the expectation stands', async () => {
    const w = setup([{ name: 'OpenAI / Codex', url: OPENAI, expectedIp: '203.0.113.227' }]);
    const change = (await w.monitor.check('manual')).newChanges[0];
    expect(change.to?.ip).toBe('198.51.100.167');
    expect(w.monitor.isPinned(change)).toBe(true);
    expect(w.monitor.acceptChange(change)).toBe(false);
  });

  test('once the expected IP is updated to the new address, the same change is accepted and the alarm is gone', async () => {
    const w = setup([{ name: 'OpenAI / Codex', url: OPENAI, expectedIp: '203.0.113.227' }]);
    const change = (await w.monitor.check('manual')).newChanges[0];
    w.setProbes([{ name: 'OpenAI / Codex', url: OPENAI, expectedIp: '198.51.100.167' }]);
    expect(w.monitor.isPinned(change)).toBe(false);
    expect(w.monitor.acceptChange(change)).toBe(true);
    const r = await w.monitor.check('timer');
    expect(r.state.pending).toEqual([]);
    expect(r.state.status).toBe('ok');
    expect(r.newChanges).toEqual([]);
  });
});

describe('setExpectedIp', () => {
  const list: ProbeConfig[] = [
    { name: 'Claude', url: 'https://a/t', expectedIp: '203.0.113.227' },
    { name: 'OpenAI / Codex', url: 'https://b/t', expectedIp: '203.0.113.227' },
  ];

  test('changes only the named service', () => {
    expect(setExpectedIp(list, 'OpenAI / Codex', '198.51.100.167')).toEqual([
      { name: 'Claude', url: 'https://a/t', expectedIp: '203.0.113.227' },
      { name: 'OpenAI / Codex', url: 'https://b/t', expectedIp: '198.51.100.167' },
    ]);
  });

  test('does not modify the input list', () => {
    setExpectedIp(list, 'Claude', '1.2.3.4');
    expect(list[0].expectedIp).toBe('203.0.113.227');
  });

  test('an unknown name leaves the list as is', () => {
    expect(setExpectedIp(list, 'Nope', '1.2.3.4')).toEqual(list);
  });
});
