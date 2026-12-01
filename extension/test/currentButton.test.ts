import { JSDOM } from 'jsdom';
import { checkServiceNow, normalizeServiceUrl } from '../src/core/probes';
import { readServices, validateSettings } from '../src/core/settingsModel';
import type { HttpGet } from '../src/core/types';
import { settingsHtml } from '../src/vscode/settingsHtml';

describe('normalizeServiceUrl', () => {
  test('a bare domain gets the trace page path', () => {
    expect(normalizeServiceUrl('https://chatgpt.com')).toBe('https://chatgpt.com/cdn-cgi/trace');
    expect(normalizeServiceUrl('https://chatgpt.com/')).toBe('https://chatgpt.com/cdn-cgi/trace');
    expect(normalizeServiceUrl('  https://chatgpt.com/  ')).toBe('https://chatgpt.com/cdn-cgi/trace');
  });
  test('a domain without the scheme gets https:// too', () => {
    expect(normalizeServiceUrl('chatgpt.com')).toBe('https://chatgpt.com/cdn-cgi/trace');
    expect(normalizeServiceUrl('Not a url')).toBe('Not a url');
  });
  test('an explicit path is kept', () => {
    expect(normalizeServiceUrl('https://example.com/my/ip')).toBe('https://example.com/my/ip');
    expect(normalizeServiceUrl('https://api.openai.com/cdn-cgi/trace')).toBe('https://api.openai.com/cdn-cgi/trace');
  });
  test('saving and reading settings apply it', () => {
    const r = validateSettings({
      display: { location: true, ipv4: true, ipv6: false },
      services: [{ name: 'ChatGPT', url: 'https://chatgpt.com', expectedIp: '' }],
      intervalSeconds: 10, sound: true, nodeNames: [],
    });
    expect(r.value?.services[0].url).toBe('https://chatgpt.com/cdn-cgi/trace');
    expect(readServices([{ name: 'ChatGPT', url: 'https://chatgpt.com' }])[0].url).toBe('https://chatgpt.com/cdn-cgi/trace');
  });
});

describe('checkServiceNow', () => {
  const answers: Record<string, string> = {
    'https://chatgpt.com/cdn-cgi/trace': 'ip=198.51.100.167\nloc=NL\n',
    'https://ipwho.is/198.51.100.167': JSON.stringify({ success: true, country: 'Netherlands', country_code: 'NL', city: 'Amsterdam' }),
    'https://broken.example/cdn-cgi/trace': '<html>not a trace</html>',
  };
  const get: HttpGet = async (url) => {
    if (!(url in answers)) throw new Error('down');
    return answers[url];
  };

  test('asks the service directly (normalizing the url) and adds the city', async () => {
    expect(await checkServiceNow('https://chatgpt.com', get)).toEqual({ ip: '198.51.100.167', loc: 'NL Amsterdam' });
  });
  test('a page that is not a trace gives null', async () => {
    expect(await checkServiceNow('https://broken.example', get)).toBeNull();
  });
  test('a non-https url gives null without a request', async () => {
    expect(await checkServiceNow('http://chatgpt.com', get)).toBeNull();
  });
});

describe('"текущий" button on the settings page', () => {
  async function open(seen: Record<string, unknown>) {
    const posted: { type: string; index?: number; url?: string }[] = [];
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
        services: [{ name: 'ChatGPT', url: 'https://chatgpt.com', expectedIp: '' }],
        intervalSeconds: 10, sound: true, nodeNames: [],
      },
      seen, presets: [],
    });
    const doc = window.document;
    const button = doc.querySelector('.svc .ipwrap button') as HTMLButtonElement;
    const input = doc.querySelector('.svc .ipwrap input') as HTMLInputElement;
    const hint = () => doc.querySelector('.svc .hint') as HTMLElement;
    return { posted, send, button, input, hint };
  }

  test('without data yet it asks the extension to check this service now', async () => {
    const p = await open({});
    p.button.click();
    expect(p.posted.find((m) => m.type === 'probeNow')).toEqual({ type: 'probeNow', index: 0, url: 'https://chatgpt.com' });
    expect(p.button.disabled).toBe(true);
  });

  test('the answer fills the expected IP and the hint', async () => {
    const p = await open({});
    p.button.click();
    await p.send({ type: 'probeResult', index: 0, ok: true, ip: '198.51.100.167', loc: 'NL Amsterdam' });
    expect(p.input.value).toBe('198.51.100.167');
    expect(p.hint().textContent).toBe('Сейчас видит: NL Amsterdam 198.51.100.167');
    expect(p.button.disabled).toBe(false);
  });

  test('a failed check is explained under the card', async () => {
    const p = await open({});
    p.button.click();
    await p.send({ type: 'probeResult', index: 0, ok: false });
    expect(p.input.value).toBe('');
    expect(p.hint().className).toBe('hint bad');
    expect(p.hint().textContent).toContain('Не удалось узнать IP');
  });

  test('with data already known it fills it right away, no request', async () => {
    const p = await open({ ChatGPT: { ip: '198.51.100.167', loc: 'NL Amsterdam' } });
    p.button.click();
    expect(p.input.value).toBe('198.51.100.167');
    expect(p.posted.some((m) => m.type === 'probeNow')).toBe(false);
  });
});
