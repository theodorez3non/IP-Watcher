import { Monitor } from '../src/core/monitor';
import { MemoryStateStore } from '../src/core/store';
import type { HttpGet } from '../src/core/types';

const V4 = ['http://v4a', 'http://v4b'];
const V6 = ['http://v6a'];
const CLAUDE = { name: 'Claude', url: 'http://claude/trace' };
const OPENAI = { name: 'OpenAI', url: 'http://openai/trace' };

function setup(initialProbes = [CLAUDE, OPENAI]) {
  const answers: Record<string, string | Error> = {};
  const get: HttpGet = async (url) => {
    const a = answers[url];
    if (a === undefined) throw new Error(`no answer for ${url}`);
    if (a instanceof Error) throw a;
    return a;
  };
  let t = 0;
  let probes = initialProbes;
  const monitor = new Monitor({
    get,
    store: new MemoryStateStore(),
    now: () => ++t,
    config: () => ({ ipv4Providers: V4, ipv6Providers: V6, nodeNames: {}, probes }),
  });
  answers['http://v4a'] = '1.1.1.1';
  answers['http://v4b'] = '1.1.1.1';
  answers['http://v6a'] = new Error('no ipv6');
  answers['https://ipwho.is/1.1.1.1'] = JSON.stringify({ success: true, country: 'Germany', country_code: 'DE', city: 'Frankfurt' });
  const probe = (url: string, ip: string, loc: string) => { answers[url] = `ip=${ip}\nloc=${loc}\n`; };
  return { monitor, answers, probe, setProbes: (p: typeof probes) => { probes = p; } };
}

describe('probe targets', () => {
  test('first run records probe baselines without alarms', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    const r = await w.monitor.check('manual');
    expect(r.newChanges).toEqual([]);
    expect(r.state.status).toBe('ok');
    expect(r.state.probes.Claude.current?.ip).toBe('42.0.0.1');
    expect(r.state.probes.OpenAI.baseline?.ip).toBe('91.0.0.1');
  });

  test('a probe seeing another country raises a critical alarm named after the probe, the main IP is untouched', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    await w.monitor.check('manual');
    w.probe(CLAUDE.url, '65.0.0.9', 'FI');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toHaveLength(1);
    expect(r.newChanges[0]).toMatchObject({ probe: 'Claude', severity: 'critical' });
    expect(r.state.status).toBe('critical');
    expect(r.state.pending.filter((p) => !p.probe)).toEqual([]);
  });

  test('a new address in the same country is only a warning', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    await w.monitor.check('manual');
    w.probe(OPENAI.url, '91.0.0.2', 'NL');
    const r = await w.monitor.check('timer');
    expect(r.newChanges[0]).toMatchObject({ probe: 'OpenAI', severity: 'warning' });
    expect(r.state.status).toBe('warning');
  });

  test('an unreachable probe is not a change', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    await w.monitor.check('manual');
    w.answers[CLAUDE.url] = new Error('blocked');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toEqual([]);
    expect(r.state.status).toBe('ok');
  });

  test('the same new probe address does not alarm twice', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    await w.monitor.check('manual');
    w.probe(CLAUDE.url, '65.0.0.9', 'FI');
    await w.monitor.check('timer');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toEqual([]);
    expect(r.state.status).toBe('critical');
  });

  test('acceptChange on a probe change clears only that probe', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    await w.monitor.check('manual');
    w.probe(CLAUDE.url, '65.0.0.9', 'FI');
    w.answers['http://v4a'] = '2.2.2.2'; w.answers['http://v4b'] = '2.2.2.2';
    w.answers['https://ipwho.is/2.2.2.2'] = JSON.stringify({ success: true, country: 'Finland', country_code: 'FI', city: 'Helsinki' });
    const changes = (await w.monitor.check('timer')).newChanges;
    const probeChange = changes.find((c) => c.probe === 'Claude')!;
    expect(w.monitor.acceptChange(probeChange)).toBe(true);
    const state = (await w.monitor.check('timer')).state;
    expect(state.pending.map((p) => p.probe ?? p.family)).toEqual(['v4']);
    expect(state.probes.Claude.baseline?.ip).toBe('65.0.0.9');
    expect(state.status).toBe('critical');
  });

  test('accept() resets every probe baseline', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    await w.monitor.check('manual');
    w.probe(CLAUDE.url, '65.0.0.9', 'FI');
    await w.monitor.check('timer');
    const s = w.monitor.accept();
    expect(s.status).toBe('ok');
    expect(s.pending).toEqual([]);
    expect(s.probes.Claude.baseline?.ip).toBe('65.0.0.9');
  });

  test('removing a probe from the settings drops its pending change', async () => {
    const w = setup();
    w.probe(CLAUDE.url, '42.0.0.1', 'VN'); w.probe(OPENAI.url, '91.0.0.1', 'NL');
    await w.monitor.check('manual');
    w.probe(CLAUDE.url, '65.0.0.9', 'FI');
    await w.monitor.check('timer');
    w.setProbes([OPENAI]);
    const r = await w.monitor.check('timer');
    expect(r.state.pending).toEqual([]);
    expect(r.state.status).toBe('ok');
    expect(Object.keys(r.state.probes)).toEqual(['OpenAI']);
  });
});
