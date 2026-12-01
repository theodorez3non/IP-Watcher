import * as fs from 'fs';
import * as path from 'path';
import { JSDOM } from 'jsdom';
import { notifiable } from '../src/core/notify';
import { readServices, toDraft, validateSettings } from '../src/core/settingsModel';
import type { SettingsDraft } from '../src/core/settingsModel';
import type { AddrInfo, Change } from '../src/core/types';
import { settingsHtml } from '../src/vscode/settingsHtml';

const addr = (ip: string): AddrInfo => ({ ip, geo: null });
const change = (probe?: string): Change => ({
  family: 'v4', from: addr('1.1.1.1'), to: addr('2.2.2.2'), severity: 'critical', vpnOffSuspected: false, at: 0, ...(probe ? { probe } : {}),
});

describe('notifiable', () => {
  const probes = [
    { name: 'Claude', url: 'https://a/t' },
    { name: 'OpenAI', url: 'https://b/t', notify: false },
  ];

  test('the main IP follows notifyMain', () => {
    expect(notifiable([change()], { notifyMain: true, probes })).toHaveLength(1);
    expect(notifiable([change()], { notifyMain: false, probes })).toEqual([]);
  });

  test('a service follows its own switch, on by default', () => {
    const r = notifiable([change('Claude'), change('OpenAI')], { notifyMain: true, probes });
    expect(r.map((c) => c.probe)).toEqual(['Claude']);
  });

  test('switches are independent of each other', () => {
    const r = notifiable([change(), change('Claude'), change('OpenAI')], { notifyMain: false, probes });
    expect(r.map((c) => c.probe)).toEqual(['Claude']);
  });

  test('a service that is no longer configured still notifies', () => {
    expect(notifiable([change('Gone')], { notifyMain: true, probes })).toHaveLength(1);
  });
});

describe('notification switches in the settings model', () => {
  const base: SettingsDraft = {
    display: { location: true, ipv4: true, ipv6: false },
    services: [{ name: 'Claude', url: 'https://a.example/t', expectedIp: '' }],
    intervalSeconds: 10, sound: true, nodeNames: [],
  };

  test('on by default: nothing extra is stored', () => {
    const v = validateSettings(base).value;
    expect(v?.notifyMain).toBe(true);
    expect(v?.services[0]).toEqual({ name: 'Claude', url: 'https://a.example/t' });
  });

  test('a switched-off main IP and service are stored as false', () => {
    const v = validateSettings({ ...base, notifyMain: false, services: [{ ...base.services[0], notify: false }] }).value;
    expect(v?.notifyMain).toBe(false);
    expect(v?.services[0]).toEqual({ name: 'Claude', url: 'https://a.example/t', notify: false });
  });

  test('readServices keeps only an explicit false', () => {
    expect(readServices([
      { name: 'A', url: 'https://a.example/t', notify: false },
      { name: 'B', url: 'https://b.example/t', notify: true },
      { name: 'C', url: 'https://c.example/t', notify: 'no' },
    ])).toEqual([
      { name: 'A', url: 'https://a.example/t', notify: false },
      { name: 'B', url: 'https://b.example/t' },
      { name: 'C', url: 'https://c.example/t' },
    ]);
  });

  test('toDraft shows missing as on', () => {
    const d = toDraft({
      display: base.display, intervalSeconds: 10, sound: true, nodeNames: {}, notifyMain: false,
      services: [{ name: 'A', url: 'https://a.example/t' }, { name: 'B', url: 'https://b.example/t', notify: false }],
    });
    expect(d.notifyMain).toBe(false);
    expect(d.services.map((s) => s.notify)).toEqual([true, false]);
  });
});

describe('notification switches in package.json and the extension', () => {
  const root = path.resolve(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const props = Object.assign({}, ...pkg.contributes.configuration.map((g: { properties: object }) => g.properties));
  const src = fs.readFileSync(path.join(root, 'src', 'extension.ts'), 'utf8');

  test('ipWatch.notifyMain is a boolean, on by default', () => {
    expect(props['ipWatch.notifyMain']).toMatchObject({ type: 'boolean', default: true });
  });

  test('a service may carry a notify flag', () => {
    expect(props['ipWatch.services'].items.properties.notify.type).toBe('boolean');
  });

  test('both the modal/sound path and the toast path filter through notifiable()', () => {
    expect(src.match(/notifiable\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(src).toContain("'notifyMain'");
  });
});

describe('notification buttons on the settings page', () => {
  async function open(draftOver: Record<string, unknown> = {}) {
    const posted: { type: string; draft?: SettingsDraft }[] = [];
    const dom = new JSDOM(settingsHtml('N', 'csp:'), {
      runScripts: 'dangerously',
      beforeParse(window) {
        (window as unknown as { acquireVsCodeApi: unknown }).acquireVsCodeApi = () => ({ postMessage: (m: never) => posted.push(m) });
      },
    });
    const { window } = dom;
    const send = async (msg: unknown) => {
      window.dispatchEvent(new window.MessageEvent('message', { data: JSON.parse(JSON.stringify(msg)) }));
      await new Promise((r) => setTimeout(r, 0));
    };
    await send({
      type: 'init',
      draft: {
        display: { location: true, ipv4: true, ipv6: false },
        services: [
          { name: 'Claude', url: 'https://api.anthropic.com/cdn-cgi/trace', expectedIp: '', notify: true },
          { name: 'OpenAI', url: 'https://api.openai.com/cdn-cgi/trace', expectedIp: '', notify: false },
        ],
        intervalSeconds: 10, sound: true, nodeNames: [], notifyMain: true, ...draftOver,
      },
      seen: {}, presets: [{ name: 'ChatGPT', url: 'https://chatgpt.com/cdn-cgi/trace' }],
    });
    const doc = window.document;
    const saved = () => {
      (doc.getElementById('save') as HTMLElement).click();
      return posted.filter((m) => m.type === 'save').pop()?.draft as SettingsDraft;
    };
    return { doc, send, saved };
  }

  const pressed = (el: Element | null) => (el as HTMLElement).getAttribute('aria-pressed');

  test('the main IP has a "Включить уведомления" button, active when notifications are on', async () => {
    const p = await open();
    const btn = p.doc.getElementById('notifyMain') as HTMLElement;
    expect(btn.textContent).toContain('Включить уведомления');
    expect(pressed(btn)).toBe('true');
    expect(btn.classList.contains('on')).toBe(true);
  });

  test('clicking it switches the main IP off and the draft is saved that way', async () => {
    const p = await open();
    (p.doc.getElementById('notifyMain') as HTMLElement).click();
    expect(pressed(p.doc.getElementById('notifyMain'))).toBe('false');
    expect(p.doc.getElementById('notifyMain')?.classList.contains('on')).toBe(false);
    expect(p.saved().notifyMain).toBe(false);
  });

  test('each service card has its own button reflecting its state', async () => {
    const p = await open();
    const buttons = [...p.doc.querySelectorAll('.svc .notify')];
    expect(buttons).toHaveLength(2);
    expect(buttons.map(pressed)).toEqual(['true', 'false']);
    expect(buttons[0].textContent).toContain('Включить уведомления');
  });

  test('toggling a service changes only that service', async () => {
    const p = await open();
    (p.doc.querySelectorAll('.svc .notify')[1] as HTMLElement).click();
    (p.doc.querySelectorAll('.svc .notify')[0] as HTMLElement).click();
    const d = p.saved();
    expect(d.services.map((s) => s.notify)).toEqual([false, true]);
    expect(d.notifyMain).toBe(true);
  });

  test('a service without the field counts as on', async () => {
    const p = await open({ services: [{ name: 'Old', url: 'https://old.example/t', expectedIp: '' }] });
    expect(pressed(p.doc.querySelector('.svc .notify'))).toBe('true');
  });

  test('a new service and a preset start with notifications on', async () => {
    const p = await open();
    (p.doc.getElementById('addService') as HTMLElement).click();
    (p.doc.querySelector('#presets .chip') as HTMLElement).click();
    const d = p.saved();
    expect(d.services.slice(2).map((s) => s.notify)).toEqual([true, true]);
  });
});
