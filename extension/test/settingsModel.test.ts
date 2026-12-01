import * as fs from 'fs';
import * as path from 'path';
import { DEFAULT_PROBES } from '../src/core/defaults';
import { readServices, SERVICE_PRESETS, validateSettings } from '../src/core/settingsModel';
import type { SettingsDraft } from '../src/core/settingsModel';

function draft(over: Partial<SettingsDraft> = {}): SettingsDraft {
  return {
    display: { location: true, ipv4: true, ipv6: false },
    services: [{ name: 'Claude', url: 'https://api.anthropic.com/cdn-cgi/trace', expectedIp: '' }],
    intervalSeconds: 10,
    sound: true,
    nodeNames: [],
    ...over,
  };
}

describe('validateSettings', () => {
  test('a valid draft becomes clean settings', () => {
    const r = validateSettings(draft({ nodeNames: [{ ip: '192.0.2.156', name: 'Germany-1' }] }));
    expect(r.errors).toEqual({});
    expect(r.value).toEqual({
      display: { location: true, ipv4: true, ipv6: false },
      services: [{ name: 'Claude', url: 'https://api.anthropic.com/cdn-cgi/trace' }],
      intervalSeconds: 10,
      sound: true,
      nodeNames: { '192.0.2.156': 'Germany-1' },
      notifyMain: true,
    });
  });

  test('any number of services, including none', () => {
    expect(validateSettings(draft({ services: [] })).value?.services).toEqual([]);
    const many = Array.from({ length: 7 }, (_, i) => ({ name: `S${i}`, url: `https://s${i}.example/cdn-cgi/trace`, expectedIp: '' }));
    expect(validateSettings(draft({ services: many })).value?.services).toHaveLength(7);
  });

  test('fully empty rows are dropped silently', () => {
    const r = validateSettings(draft({
      services: [{ name: ' ', url: '', expectedIp: '' }],
      nodeNames: [{ ip: '', name: '' }],
    }));
    expect(r.errors).toEqual({});
    expect(r.value?.services).toEqual([]);
    expect(r.value?.nodeNames).toEqual({});
  });

  test('an expected IP is kept, trimmed', () => {
    const r = validateSettings(draft({ services: [{ name: 'A', url: 'https://a.example/t', expectedIp: ' 10.0.0.1 ' }] }));
    expect(r.value?.services).toEqual([{ name: 'A', url: 'https://a.example/t', expectedIp: '10.0.0.1' }]);
  });

  test('field errors are keyed by row and field', () => {
    const r = validateSettings(draft({
      services: [
        { name: '', url: 'https://a.example/t', expectedIp: '' },
        { name: 'B', url: 'http://b.example/t', expectedIp: 'nope' },
        { name: 'B', url: 'https://c.example/t', expectedIp: '' },
      ],
      intervalSeconds: 2,
      nodeNames: [{ ip: '1.2.3', name: 'X' }, { ip: '5.5.5.5', name: '' }],
    }));
    expect(r.value).toBeNull();
    expect(r.errors).toEqual({
      'services.0.name': 'Укажите название',
      'services.1.url': 'Нужен адрес https://…',
      'services.1.expectedIp': 'Неверный IP-адрес',
      'services.2.name': 'Такое название уже есть',
      intervalSeconds: 'От 5 до 300 секунд',
      'nodeNames.0.ip': 'Неверный IP-адрес',
      'nodeNames.1.name': 'Укажите имя',
    });
  });

  test('a duplicate node IP is an error', () => {
    const r = validateSettings(draft({ nodeNames: [{ ip: '1.1.1.1', name: 'A' }, { ip: '1.1.1.1', name: 'B' }] }));
    expect(r.errors['nodeNames.1.ip']).toBe('Этот IP уже есть');
  });

  test('a fractional interval is an error', () => {
    expect(validateSettings(draft({ intervalSeconds: 7.5 })).errors.intervalSeconds).toBe('От 5 до 300 секунд');
  });
});

describe('readServices', () => {
  test('reads the stored list and skips broken entries', () => {
    expect(readServices([
      { name: 'A', url: 'https://a.example/t', expectedIp: '10.0.0.1' },
      { name: 'B', url: 'http://b.example/t' },
      { name: '', url: 'https://c.example/t' },
      'junk',
      { name: 'D', url: 'https://d.example/t', expectedIp: 'bad' },
      { name: 'A', url: 'https://dup.example/t' },
    ])).toEqual([
      { name: 'A', url: 'https://a.example/t', expectedIp: '10.0.0.1' },
      { name: 'D', url: 'https://d.example/t' },
    ]);
  });

  test('not a list means the defaults', () => {
    expect(readServices(undefined)).toEqual(DEFAULT_PROBES);
  });
});

describe('presets', () => {
  test('Claude, OpenAI / Codex and ChatGPT over https trace pages', () => {
    expect(SERVICE_PRESETS.map((p) => p.name)).toEqual(['Claude', 'OpenAI / Codex', 'ChatGPT']);
    for (const p of SERVICE_PRESETS) expect(p.url).toMatch(/^https:\/\/[^/]+\/cdn-cgi\/trace$/);
  });
});

describe('settings layout in package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8'));
  const groups: { title: string; properties: Record<string, { type: string; default?: unknown; markdownDescription?: string }> }[] =
    pkg.contributes.configuration;
  const props = Object.assign({}, ...groups.map((g) => g.properties));

  test('groups stay: display, services, checking', () => {
    expect(groups.map((g) => g.title).slice(0, 3)).toEqual(['Отображение', 'Сервисы', 'Проверка']);
  });

  test('services are one list defaulting to Claude and OpenAI / Codex', () => {
    expect(props['ipWatch.services']).toMatchObject({ type: 'array', default: DEFAULT_PROBES });
    expect(props['ipWatch.services'].markdownDescription).toContain('command:ipWatch.openSettings');
  });

  test('the numbered slots are gone', () => {
    expect(Object.keys(props).filter((k) => /service\d/.test(k))).toEqual([]);
  });

  test('display toggles and interval stay', () => {
    expect(props['ipWatch.display.location']).toBeDefined();
    expect(props['ipWatch.intervalSeconds']).toBeDefined();
  });
});
