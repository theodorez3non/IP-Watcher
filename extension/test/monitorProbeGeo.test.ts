import { Monitor } from '../src/core/monitor';
import { MemoryStateStore } from '../src/core/store';
import type { HttpGet } from '../src/core/types';

const CLAUDE = { name: 'Claude', url: 'http://claude/trace' };

function setup() {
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
  const monitor = new Monitor({
    get,
    store: new MemoryStateStore(),
    now: () => ++t,
    config: () => ({ ipv4Providers: ['http://v4a', 'http://v4b'], ipv6Providers: ['http://v6a'], nodeNames: {}, probes: [CLAUDE] }),
  });
  answers['http://v4a'] = '1.1.1.1';
  answers['http://v4b'] = '1.1.1.1';
  answers['http://v6a'] = new Error('no ipv6');
  answers['https://ipwho.is/1.1.1.1'] = JSON.stringify({ success: true, country: 'Germany', country_code: 'DE', city: 'Frankfurt' });
  const trace = (ip: string, loc: string) => { answers[CLAUDE.url] = `ip=${ip}\nloc=${loc}\n`; };
  const city = (ip: string, country: string, cc: string, name: string) => {
    answers[`https://ipwho.is/${ip}`] = JSON.stringify({ success: true, country, country_code: cc, city: name });
  };
  return { monitor, answers, calls, trace, city };
}

describe('city for the address a service sees', () => {
  test('the city is looked up like for the main IP', async () => {
    const w = setup();
    w.trace('203.0.113.227', 'VN');
    w.city('203.0.113.227', 'Vietnam', 'VN', 'Hanoi');
    const r = await w.monitor.check('manual');
    expect(r.state.probes.Claude.current?.geo).toEqual({ country: 'Vietnam', countryCode: 'VN', city: 'Hanoi' });
  });

  test('the same address is not looked up again', async () => {
    const w = setup();
    w.trace('203.0.113.227', 'VN');
    w.city('203.0.113.227', 'Vietnam', 'VN', 'Hanoi');
    await w.monitor.check('manual');
    await w.monitor.check('timer');
    await w.monitor.check('timer');
    expect(w.calls.filter((u) => u === 'https://ipwho.is/203.0.113.227')).toHaveLength(1);
  });

  test('without geo services the country from the service itself is kept', async () => {
    const w = setup();
    w.trace('203.0.113.227', 'VN');
    const r = await w.monitor.check('manual');
    expect(r.state.probes.Claude.current?.geo).toEqual({ country: null, countryCode: 'VN', city: null });
  });

  test('a new address in another city of the same country is critical', async () => {
    const w = setup();
    w.trace('203.0.113.227', 'VN');
    w.city('203.0.113.227', 'Vietnam', 'VN', 'Hanoi');
    await w.monitor.check('manual');
    w.trace('203.0.113.99', 'VN');
    w.city('203.0.113.99', 'Vietnam', 'VN', 'Ho Chi Minh City');
    const r = await w.monitor.check('timer');
    expect(r.newChanges[0]).toMatchObject({ probe: 'Claude', severity: 'critical' });
    expect(r.newChanges[0].to?.geo?.city).toBe('Ho Chi Minh City');
  });

  test('a new address in the same city is only a warning', async () => {
    const w = setup();
    w.trace('203.0.113.227', 'VN');
    w.city('203.0.113.227', 'Vietnam', 'VN', 'Hanoi');
    await w.monitor.check('manual');
    w.trace('203.0.113.228', 'VN');
    w.city('203.0.113.228', 'Vietnam', 'VN', 'Hanoi');
    const r = await w.monitor.check('timer');
    expect(r.newChanges[0]).toMatchObject({ probe: 'Claude', severity: 'warning' });
  });
});
