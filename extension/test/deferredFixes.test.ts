import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { classify } from '../src/core/classify';
import { Monitor } from '../src/core/monitor';
import { MemoryStateStore } from '../src/core/store';
import { FocusBeacon, decodeForTest, encodePowerShell, noWindowFocused, toastScript } from '../src/core/toast';
import type { AddrInfo, HttpGet } from '../src/core/types';

function setup() {
  const answers: Record<string, string | Error> = {};
  let gate: Promise<void> | null = null;
  let release: () => void = () => undefined;
  const get: HttpGet = async (url) => {
    if (gate && url === 'http://v4a') await gate;
    const a = answers[url];
    if (a === undefined) throw new Error(`no answer for ${url}`);
    if (a instanceof Error) throw a;
    return a;
  };
  let t = 0;
  const monitor = new Monitor({
    get, store: new MemoryStateStore(), now: () => ++t,
    config: () => ({ ipv4Providers: ['http://v4a', 'http://v4b'], ipv6Providers: ['http://v6a', 'http://v6b'], nodeNames: {} }),
  });
  const v4 = (ip: string | Error) => { answers['http://v4a'] = ip; answers['http://v4b'] = ip; };
  const v6 = (ip: string | Error) => { answers['http://v6a'] = ip; answers['http://v6b'] = ip; };
  const geo = (ip: string, cc: string, city: string) => {
    answers[`https://ipwho.is/${ip}`] = JSON.stringify({ success: true, country: cc, country_code: cc, city });
  };
  const pause = () => { gate = new Promise((r) => { release = r; }); };
  const resume = () => { gate = null; release(); };
  return { monitor, v4, v6, geo, pause, resume };
}

describe('accept while a check is in flight', () => {
  test('the check does not bring back the alarm that was just accepted', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6(new Error('none'));
    await w.monitor.check('manual');
    w.v4('2.2.2.2'); w.geo('2.2.2.2', 'FI', 'Helsinki');
    expect((await w.monitor.check('timer')).state.status).toBe('critical');

    w.pause();
    const inFlight = w.monitor.check('timer');
    await new Promise((r) => setTimeout(r, 0));
    w.monitor.accept(); // user clicks "Принять" while the check waits for the network
    w.resume();
    const r = await inFlight;

    expect(r.state.status).toBe('ok');
    expect(r.state.pending).toEqual([]);
    expect(r.state.baseline?.v4?.ip).toBe('2.2.2.2');
    expect(r.newChanges).toEqual([]);
  });
});

describe('IPv4 lost while IPv6 still works', () => {
  test('is a critical change, not "no connection"', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt');
    w.v6('2a01::1'); w.geo('2a01::1', 'DE', 'Frankfurt');
    await w.monitor.check('manual');
    w.v4(new Error('v4 broken'));
    const r = await w.monitor.check('timer');
    expect(r.state.status).toBe('critical');
    expect(r.newChanges).toHaveLength(1);
    expect(r.newChanges[0]).toMatchObject({ family: 'v4', to: null, severity: 'critical' });
  });

  test('IPv6 appearing at the same time is reported too', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6(new Error('none'));
    await w.monitor.check('manual');
    w.v4(new Error('v4 broken'));
    w.v6('2a01::1'); w.geo('2a01::1', 'NL', 'Amsterdam');
    const r = await w.monitor.check('timer');
    expect(r.newChanges.map((c) => [c.family, c.severity])).toEqual([['v4', 'critical'], ['v6', 'critical']]);
  });

  test('no IPv4 and no IPv6 is still "no connection" without alarm', async () => {
    const w = setup();
    w.v4('1.1.1.1'); w.geo('1.1.1.1', 'DE', 'Frankfurt'); w.v6(new Error('none'));
    await w.monitor.check('manual');
    w.v4(new Error('down'));
    const r = await w.monitor.check('timer');
    expect(r.state.status).toBe('offline');
    expect(r.newChanges).toEqual([]);
  });

  test('classify: IPv4 disappearing is critical, IPv6 disappearing stays a warning', () => {
    const de: AddrInfo = { ip: '1.1.1.1', geo: { country: 'Germany', countryCode: 'DE', city: 'Frankfurt' } };
    expect(classify('v4', de, null, {})).toEqual({ severity: 'critical', vpnOffSuspected: false });
    expect(classify('v6', de, null, {}).severity).toBe('warning');
  });
});

describe('Windows notification when no VS Code window is focused', () => {
  test('no window focused for more than 5 seconds', () => {
    expect(noWindowFocused(10_000, 14_000)).toBe(false);
    expect(noWindowFocused(10_000, 15_001)).toBe(true);
    expect(noWindowFocused(0, 1_000_000)).toBe(true);
  });

  test('the focus beacon is shared through a file', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ipwatch-focus-')), 'sub', 'focus.json');
    let now = 1234;
    const a = new FocusBeacon(file, () => now);
    const b = new FocusBeacon(file, () => now);
    expect(b.lastFocusedAt()).toBe(0);
    a.mark();
    now = 9999;
    expect(b.lastFocusedAt()).toBe(1234);
  });

  test('the toast text is XML-escaped and the PowerShell literal is safe', () => {
    const s = toastScript("IP <Watch> & 'co'", 'Claude: VN (1.1.1.1) → NL (2.2.2.2)');
    expect(s).toContain('IP &lt;Watch&gt; &amp; &apos;co&apos;');
    expect(s).toContain('Claude: VN (1.1.1.1) → NL (2.2.2.2)');
    expect(s).not.toContain("<Watch>");
    // the XML sits in a single-quoted PowerShell string: a raw quote would end it
    const xml = s.slice(s.indexOf("LoadXml('") + 9, s.indexOf("')"));
    expect(xml.includes("'")).toBe(false);
  });

  test('the script is passed as -EncodedCommand (UTF-16LE base64), not through the shell', () => {
    const script = "Write-Output 'тест'";
    expect(decodeForTest(encodePowerShell(script))).toBe(script);
  });
});
