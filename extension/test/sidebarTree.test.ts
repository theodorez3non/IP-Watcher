import { sidebarTree } from '../src/core/sidebarTree';
import type { SidebarNode } from '../src/core/sidebarTree';
import type { AddrInfo, Change, PersistedState } from '../src/core/types';
import { EMPTY_STATE } from '../src/core/types';

const de: AddrInfo = { ip: '1.1.1.1', geo: { country: 'Germany', countryCode: 'DE', city: 'Frankfurt' } };
const fi: AddrInfo = { ip: '2.2.2.2', geo: { country: 'Finland', countryCode: 'FI', city: 'Helsinki' } };
const vn = (ip: string): AddrInfo => ({ ip, geo: { country: null, countryCode: 'VN', city: null } });
const nl = (ip: string): AddrInfo => ({ ip, geo: { country: null, countryCode: 'NL', city: null } });

const flat = (nodes: SidebarNode[]): SidebarNode[] => nodes.flatMap((n) => [n, ...flat(n.children ?? [])]);
const byLabel = (nodes: SidebarNode[], label: string) => flat(nodes).find((n) => n.label === label);

function state(over: Partial<PersistedState> = {}): PersistedState {
  return {
    ...EMPTY_STATE,
    status: 'ok',
    baseline: { v4: de, v6: null, at: 1 },
    current: { v4: fi, v6: null, at: new Date(2026, 10, 11, 9, 5, 7).getTime() },
    probes: {
      Claude: { baseline: vn('42.0.0.1'), current: vn('42.0.0.1') },
      'OpenAI / Codex': { baseline: nl('91.0.0.1'), current: nl('91.0.0.1') },
    },
    ...over,
  };
}

const claudeChange: Change = {
  family: 'v4', from: vn('42.0.0.1'), to: nl('91.0.0.9'), severity: 'critical', vpnOffSuspected: false, at: 0, probe: 'Claude',
};

describe('sidebar tree: status', () => {
  test('ok is green', () => {
    expect(sidebarTree(state(), {})[0]).toMatchObject({ label: 'Всё в порядке', icon: 'pass', iconColor: 'charts.green', labelColor: 'charts.green' });
  });
  test('critical is red', () => {
    expect(sidebarTree(state({ status: 'critical' }), {})[0]).toMatchObject({ label: 'IP изменился!', icon: 'error', iconColor: 'charts.red', labelColor: 'charts.red' });
  });
  test('warning is yellow', () => {
    expect(sidebarTree(state({ status: 'warning' }), {})[0]).toMatchObject({ iconColor: 'charts.yellow', labelColor: 'charts.yellow' });
  });
  test('offline is grey', () => {
    expect(sidebarTree(state({ status: 'offline' }), {})[0]).toMatchObject({ label: 'Нет связи', iconColor: 'disabledForeground' });
  });
  test('before the first check it says so', () => {
    const t = sidebarTree(EMPTY_STATE, {});
    expect(t[0].label).toBe('Проверка…');
    expect(byLabel(t, 'IPv4')?.description).toBe('…');
  });
});

describe('sidebar tree: main IP group', () => {
  test('groups IPv4 and IPv6 only (no baseline row: changes show it), addresses are blue', () => {
    const group = byLabel(sidebarTree(state(), {}), 'Основной IP');
    expect(group?.children?.map((c) => c.label)).toEqual(['IPv4', 'IPv6']);
    expect(byLabel(sidebarTree(state(), {}), 'IPv4')).toMatchObject({ description: 'FI Helsinki (2.2.2.2)', iconColor: 'charts.blue' });
    expect(byLabel(sidebarTree(state(), {}), 'IPv6')?.description).toBe('нет');
  });
  test('uses node names', () => {
    expect(byLabel(sidebarTree(state(), { '2.2.2.2': 'Finland-1' }), 'IPv4')?.description).toBe('Finland-1 (2.2.2.2)');
  });
});

describe('sidebar tree: services group', () => {
  test('each service shows the address it sees, in purple', () => {
    const group = byLabel(sidebarTree(state(), {}), 'Сервисы');
    expect(group?.children?.map((c) => c.label)).toEqual(['Claude', 'OpenAI / Codex']);
    expect(byLabel(sidebarTree(state(), {}), 'Claude')).toMatchObject({ description: 'VN (42.0.0.1)', icon: 'hubot', iconColor: 'charts.purple' });
  });
  test('a service with a pending change is red with a badge', () => {
    const t = sidebarTree(state({ status: 'critical', pending: [claudeChange] }), {});
    const claude = flat(t).find((n) => n.label === 'Claude' && n.id.startsWith('service'));
    expect(claude).toMatchObject({ icon: 'error', iconColor: 'charts.red', labelColor: 'charts.red', badge: '!' });
  });
  test('a service that did not answer is grey', () => {
    const s = state({ probes: { Claude: { baseline: null, current: null } } });
    expect(byLabel(sidebarTree(s, {}), 'Claude')).toMatchObject({ description: 'нет ответа', iconColor: 'disabledForeground' });
  });
  test('the tooltip shows the expected IP when one is set', () => {
    const s = state({ probes: { Claude: { baseline: vn('42.0.0.1'), current: vn('42.0.0.1'), expected: '42.0.0.1' } } });
    expect(byLabel(sidebarTree(s, {}), 'Claude')?.tooltip).toContain('Ожидается: 42.0.0.1');
  });
  test('no services: a hint that opens the settings', () => {
    const hint = byLabel(sidebarTree(state({ probes: {} }), {}), 'Сервисы')?.children?.[0];
    expect(hint).toMatchObject({ label: 'Добавить сервис…', command: 'ipWatch.openSettings' });
  });
});

describe('sidebar tree: changes and footer', () => {
  test('pending changes get their own red group', () => {
    const t = sidebarTree(state({ status: 'critical', pending: [claudeChange] }), {});
    const group = byLabel(t, 'Изменения');
    expect(group?.children?.[0]).toMatchObject({ label: 'Claude', description: 'VN (42.0.0.1) → NL (91.0.0.9)', labelColor: 'charts.red' });
  });
  test('no changes group when nothing is pending', () => {
    expect(byLabel(sidebarTree(state(), {}), 'Изменения')).toBeUndefined();
  });
  test('the last row tells when it was checked', () => {
    const t = sidebarTree(state(), {});
    expect(t[t.length - 1]).toMatchObject({ label: 'Проверено', iconColor: 'descriptionForeground' });
    expect(t[t.length - 1].description).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });
  test('ids are unique', () => {
    const ids = flat(sidebarTree(state({ status: 'critical', pending: [claudeChange] }), {})).map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
