import { JSDOM } from 'jsdom';
import { settingsHtml } from '../src/vscode/settingsHtml';

const INIT = {
  type: 'init',
  draft: {
    display: { location: true, ipv4: true, ipv6: false },
    services: [
      { name: 'Claude', url: 'https://api.anthropic.com/cdn-cgi/trace', expectedIp: '' },
      { name: 'OpenAI / Codex', url: 'https://api.openai.com/cdn-cgi/trace', expectedIp: '' },
    ],
    intervalSeconds: 10,
    sound: true,
    nodeNames: [],
  },
  seen: { Claude: { ip: '203.0.113.227', loc: 'VN' } },
  presets: [
    { name: 'Claude', url: 'https://api.anthropic.com/cdn-cgi/trace' },
    { name: 'ChatGPT', url: 'https://chatgpt.com/cdn-cgi/trace' },
  ],
};

async function open() {
  const posted: { type: string; draft?: typeof INIT.draft }[] = [];
  const errors: string[] = [];
  const dom = new JSDOM(settingsHtml('N', 'csp:'), {
    runScripts: 'dangerously',
    beforeParse(window) {
      (window as unknown as { acquireVsCodeApi: unknown }).acquireVsCodeApi = () => ({ postMessage: (m: never) => posted.push(m) });
      window.addEventListener('error', (e) => errors.push(e.message));
    },
  });
  const { window } = dom;
  const send = async (msg: unknown) => {
    window.dispatchEvent(new window.MessageEvent('message', { data: JSON.parse(JSON.stringify(msg)) }));
    await new Promise((r) => setTimeout(r, 0));
  };
  await send(INIT);
  const doc = window.document;
  const click = (el: Element | null) => (el as HTMLElement).click();
  return { doc, posted, errors, send, click };
}

describe('settings page in a real DOM', () => {
  test('asks for its data on load', async () => {
    const p = await open();
    expect(p.posted[0]).toEqual({ type: 'ready' });
  });

  test('renders one card per service without script errors', async () => {
    const p = await open();
    expect(p.errors).toEqual([]);
    expect(p.doc.querySelectorAll('.svc')).toHaveLength(2);
  });

  test('shows what each service sees', async () => {
    const p = await open();
    expect(p.doc.querySelector('.svc .hint')?.textContent).toBe('Сейчас видит: VN 203.0.113.227');
  });

  test('offers only presets that are not in the list yet', async () => {
    const p = await open();
    expect([...p.doc.querySelectorAll('#presets .chip')].map((c) => c.textContent)).toEqual(['+ ChatGPT']);
  });

  test('add, preset and remove change the list', async () => {
    const p = await open();
    p.click(p.doc.getElementById('addService'));
    expect(p.doc.querySelectorAll('.svc')).toHaveLength(3);
    p.click(p.doc.querySelector('#presets .chip'));
    expect(p.doc.querySelectorAll('.svc')).toHaveLength(4);
    p.click(p.doc.querySelector('.svc button.icon'));
    expect(p.doc.querySelectorAll('.svc')).toHaveLength(3);
  });

  test('"текущий" fills the expected IP with what the service sees', async () => {
    const p = await open();
    p.click(p.doc.querySelector('.svc .ipwrap button'));
    expect((p.doc.querySelector('.svc .ipwrap input') as HTMLInputElement).value).toBe('203.0.113.227');
  });

  test('save sends the edited draft', async () => {
    const p = await open();
    p.click(p.doc.querySelector('.svc button.icon'));
    p.click(p.doc.getElementById('save'));
    const save = p.posted.find((m) => m.type === 'save');
    expect(save?.draft?.services.map((s) => s.name)).toEqual(['OpenAI / Codex']);
  });

  test('field errors from the extension appear under the right field', async () => {
    const p = await open();
    await p.send({ type: 'errors', errors: { 'services.1.url': 'Нужен адрес https://…' } });
    const second = p.doc.querySelectorAll('.svc')[1];
    expect(second.querySelector('.err:not(:empty)')?.textContent).toBe('Нужен адрес https://…');
    expect(p.doc.getElementById('status')?.className).toBe('error');
  });
});
