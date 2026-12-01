import { Monitor } from '../src/core/monitor';
import { MemoryStateStore } from '../src/core/store';
import type { HttpGet } from '../src/core/types';

const V4 = ['http://v4a', 'http://v4b'];
const V6 = ['http://v6a', 'http://v6b'];

function geoJson(cc: string, country: string, city: string): string {
  return JSON.stringify({ success: true, country, country_code: cc, city });
}

function setup(nodeNames: Record<string, string> = {}) {
  const answers: Record<string, string | Error> = {};
  const get: HttpGet = async (url) => {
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
    config: () => ({ ipv4Providers: V4, ipv6Providers: V6, nodeNames }),
  });
  const setV4 = (ip: string | Error, second: string | Error = ip) => {
    answers['http://v4a'] = ip;
    answers['http://v4b'] = second;
  };
  const geo = (ip: string, cc: string, country: string, city: string) => {
    answers[`https://ipwho.is/${ip}`] = geoJson(cc, country, city);
  };
  const v6Off = () => {
    answers['http://v6a'] = new Error('no ipv6');
    answers['http://v6b'] = new Error('no ipv6');
  };
  return { monitor, answers, setV4, geo, v6Off };
}

describe('Monitor', () => {
  test('first run records the baseline without alarms', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    const r = await w.monitor.check('manual');
    expect(r.state.status).toBe('ok');
    expect(r.state.baseline?.v4?.ip).toBe('1.1.1.1');
    expect(r.newChanges).toEqual([]);
  });

  test('a confirmed change to another country raises one critical alarm', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Finland', 'Helsinki');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toHaveLength(1);
    expect(r.newChanges[0]).toMatchObject({ family: 'v4', severity: 'critical' });
    expect(r.state.status).toBe('critical');
  });

  test('the same new address on the next check does not alarm again', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Finland', 'Helsinki');
    await w.monitor.check('timer');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toEqual([]);
    expect(r.state.status).toBe('critical');
  });

  test('accept moves the baseline and marks history as accepted', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Finland', 'Helsinki');
    await w.monitor.check('timer');
    const s = w.monitor.accept();
    expect(s.status).toBe('ok');
    expect(s.baseline?.v4?.ip).toBe('2.2.2.2');
    expect(s.pending).toEqual([]);
    expect(s.history[0].accepted).toBe(true);
  });

  test('disagreeing providers cause a recheck, and the third disagreement in a row alarms', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4('2.2.2.2', '1.1.1.1'); w.geo('2.2.2.2', 'FI', 'Finland', 'Helsinki');
    const r1 = await w.monitor.check('timer');
    expect(r1.recheckInMs).toBe(2000);
    expect(r1.newChanges).toEqual([]);
    const r2 = await w.monitor.check('recheck');
    expect(r2.recheckInMs).toBe(2000);
    const r3 = await w.monitor.check('recheck');
    expect(r3.recheckInMs).toBeNull();
    expect(r3.newChanges).toHaveLength(1);
  });

  test('all IPv4 providers down gives offline without alarm; recovery with the same IP is silent', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4(new Error('down'));
    const off = await w.monitor.check('timer');
    expect(off.state.status).toBe('offline');
    expect(off.newChanges).toEqual([]);
    w.setV4('1.1.1.1');
    const back = await w.monitor.check('timer');
    expect(back.state.status).toBe('ok');
    expect(back.newChanges).toEqual([]);
  });

  test('IPv6 appearing when the baseline had none is critical', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.answers['http://v6a'] = '2a01:4f8::1';
    w.geo('2a01:4f8::1', 'DE', 'Germany', 'Frankfurt');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toHaveLength(1);
    expect(r.newChanges[0]).toMatchObject({ family: 'v6', severity: 'critical' });
  });

  test('unavailable geo services still produce a critical alarm without geo', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4('2.2.2.2');
    const r = await w.monitor.check('timer');
    expect(r.newChanges[0].severity).toBe('critical');
    expect(r.newChanges[0].to?.geo).toBeNull();
  });

  test('an unknown Russian address suspects that the VPN is off', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4('5.5.5.5'); w.geo('5.5.5.5', 'RU', 'Russia', 'Moscow');
    const r = await w.monitor.check('timer');
    expect(r.newChanges[0].vpnOffSuspected).toBe(true);
  });

  test('returning to the baseline address clears the pending alarm silently', async () => {
    const w = setup();
    w.setV4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Germany', 'Frankfurt'); w.v6Off();
    await w.monitor.check('manual');
    w.setV4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Finland', 'Helsinki');
    await w.monitor.check('timer');
    w.setV4('1.1.1.1');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toEqual([]);
    expect(r.state.pending).toEqual([]);
    expect(r.state.status).toBe('ok');
  });
});
