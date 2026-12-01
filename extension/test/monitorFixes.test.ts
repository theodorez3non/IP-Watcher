import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Monitor } from '../src/core/monitor';
import { FileStateStore, MemoryStateStore } from '../src/core/store';
import type { HttpGet } from '../src/core/types';

const V4 = ['http://v4a', 'http://v4b'];
const V6 = ['http://v6a', 'http://v6b'];

function setup() {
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
    config: () => ({ ipv4Providers: V4, ipv6Providers: V6, nodeNames: {} }),
  });
  const v4 = (ip: string) => { answers['http://v4a'] = ip; answers['http://v4b'] = ip; };
  const v6 = (ip: string | Error) => { answers['http://v6a'] = ip; answers['http://v6b'] = ip; };
  const geo = (ip: string, cc: string, city: string) => {
    answers[`https://ipwho.is/${ip}`] = JSON.stringify({ success: true, country: cc, country_code: cc, city });
  };
  return { monitor, v4, v6, geo };
}

describe('IPv6 transient failure', () => {
  test('two missed IPv6 lookups in a row are not reported', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6('2a01::1'); w.geo('2a01::1', 'DE', 'Frankfurt');
    await w.monitor.check('manual');
    w.v6(new Error('timeout'));
    const r1 = await w.monitor.check('timer');
    const r2 = await w.monitor.check('timer');
    expect(r1.newChanges).toEqual([]);
    expect(r2.newChanges).toEqual([]);
    expect(r2.state.status).toBe('ok');
  });

  test('IPv6 coming back resets the missed counter', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6('2a01::1'); w.geo('2a01::1', 'DE', 'Frankfurt');
    await w.monitor.check('manual');
    w.v6(new Error('timeout'));
    await w.monitor.check('timer');
    await w.monitor.check('timer');
    w.v6('2a01::1');
    await w.monitor.check('timer');
    w.v6(new Error('timeout'));
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toEqual([]);
  });

  test('IPv6 missing for three checks in a row is reported as a warning', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6('2a01::1'); w.geo('2a01::1', 'DE', 'Frankfurt');
    await w.monitor.check('manual');
    w.v6(new Error('gone'));
    await w.monitor.check('timer');
    await w.monitor.check('timer');
    const r = await w.monitor.check('timer');
    expect(r.newChanges).toHaveLength(1);
    expect(r.newChanges[0]).toMatchObject({ family: 'v6', to: null, severity: 'warning' });
  });
});

describe('acceptChange', () => {
  test('accepts the change that was shown', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6(new Error('none'));
    await w.monitor.check('manual');
    w.v4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Helsinki');
    const shown = (await w.monitor.check('timer')).newChanges[0];
    expect(w.monitor.acceptChange(shown)).toBe(true);
    const next = await w.monitor.check('timer');
    expect(next.state.status).toBe('ok');
    expect(next.state.baseline?.v4?.ip).toBe('2.2.2.2');
  });

  test('refuses to accept an address the user has not seen', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6(new Error('none'));
    await w.monitor.check('manual');
    w.v4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Helsinki');
    const shown = (await w.monitor.check('timer')).newChanges[0];
    w.v4('3.3.3.3'); w.geo('3.3.3.3', 'SE', 'Stockholm');
    await w.monitor.check('timer');
    expect(w.monitor.acceptChange(shown)).toBe(false);
    const state = (await w.monitor.check('timer')).state;
    expect(state.status).toBe('critical');
    expect(state.baseline?.v4?.ip).toBe('1.1.1.1');
  });

  test('accepting one family leaves the other family pending', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6(new Error('none'));
    await w.monitor.check('manual');
    w.v4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Helsinki');
    w.v6('2a01::1'); w.geo('2a01::1', 'FI', 'Helsinki');
    const changes = (await w.monitor.check('timer')).newChanges;
    const v4 = changes.find((c) => c.family === 'v4')!;
    expect(w.monitor.acceptChange(v4)).toBe(true);
    const state = (await w.monitor.check('timer')).state;
    expect(state.pending.map((p) => p.family)).toEqual(['v6']);
    expect(state.status).toBe('critical');
  });
});

describe('FileStateStore read errors', () => {
  test('an unreadable state file (not "missing") is an error, never an empty state', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipwatch-err-'));
    expect(() => new FileStateStore(dir).load()).toThrow();
  });
});
