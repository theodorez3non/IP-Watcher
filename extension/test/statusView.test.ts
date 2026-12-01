import { statusView } from '../src/core/statusView';
import type { AddrInfo, PersistedState } from '../src/core/types';
import { EMPTY_STATE } from '../src/core/types';

const de: AddrInfo = { ip: '1.1.1.1', geo: { country: 'Germany', countryCode: 'DE', city: 'Frankfurt' } };
const fi: AddrInfo = { ip: '2.2.2.2', geo: { country: 'Finland', countryCode: 'FI', city: 'Helsinki' } };

function stateWith(status: PersistedState['status']): PersistedState {
  return {
    ...EMPTY_STATE,
    status,
    baseline: { v4: de, v6: null, at: 1 },
    current: { v4: fi, v6: null, at: 2 },
  };
}

describe('statusView', () => {
  test('ok shows the current address with a globe', () => {
    const v = statusView(stateWith('ok'), {});
    expect(v.text).toBe('$(globe) FI Helsinki (2.2.2.2)');
    expect(v.level).toBe('normal');
  });

  test('warning uses the warning level', () => {
    const v = statusView(stateWith('warning'), {});
    expect(v.text.startsWith('$(warning) ')).toBe(true);
    expect(v.level).toBe('warning');
  });

  test('critical says that the IP changed and uses the error level', () => {
    const v = statusView(stateWith('critical'), {});
    expect(v.text).toBe('$(error) IP изменился: FI Helsinki (2.2.2.2)');
    expect(v.level).toBe('error');
  });

  test('offline shows no connection', () => {
    const v = statusView(stateWith('offline'), {});
    expect(v.text).toBe('$(debug-disconnect) нет связи');
    expect(v.level).toBe('muted');
  });

  test('checking shows a spinner', () => {
    const v = statusView(EMPTY_STATE, {});
    expect(v.text).toBe('$(sync~spin) проверка IP…');
    expect(v.level).toBe('muted');
  });

  test('tooltip lists the baseline and the current addresses', () => {
    const v = statusView(stateWith('critical'), { '1.1.1.1': 'Germany-1' });
    expect(v.tooltip).toBe('Эталон: Germany-1 (1.1.1.1)\nТекущий IPv4: FI Helsinki (2.2.2.2)\nТекущий IPv6: нет');
  });
});
