import { classify, labelOf, formatChange, formatStatusText } from '../src/core/classify';
import type { AddrInfo, Change } from '../src/core/types';

const de = (ip: string): AddrInfo => ({ ip, geo: { country: 'Germany', countryCode: 'DE', city: 'Frankfurt' } });
const fi = (ip: string): AddrInfo => ({ ip, geo: { country: 'Finland', countryCode: 'FI', city: 'Helsinki' } });
const ru = (ip: string): AddrInfo => ({ ip, geo: { country: 'Russia', countryCode: 'RU', city: 'Moscow' } });

describe('classify', () => {
  test('rule 1: unknown RU address means VPN is probably off', () => {
    expect(classify('v4', de('1.1.1.1'), ru('5.5.5.5'), {})).toEqual({ severity: 'critical', vpnOffSuspected: true });
  });
  test('rule 1 does not apply to an address known as a node', () => {
    expect(classify('v4', de('1.1.1.1'), ru('5.5.5.5'), { '5.5.5.5': 'Russia-1' })).toEqual({ severity: 'critical', vpnOffSuspected: false });
  });
  test('rule 2: IPv6 appearing is critical', () => {
    expect(classify('v6', null, de('2a01::1'), {})).toEqual({ severity: 'critical', vpnOffSuspected: false });
  });
  test('rule 3: address disappearing is a warning', () => {
    expect(classify('v6', de('2a01::1'), null, {})).toEqual({ severity: 'warning', vpnOffSuspected: false });
  });
  test('rule 4: unknown geo is critical', () => {
    expect(classify('v4', de('1.1.1.1'), { ip: '2.2.2.2', geo: null }, {})).toEqual({ severity: 'critical', vpnOffSuspected: false });
  });
  test('rule 5: different country is critical', () => {
    expect(classify('v4', de('1.1.1.1'), fi('2.2.2.2'), {}).severity).toBe('critical');
  });
  test('rule 5: different city in the same country is critical', () => {
    const other: AddrInfo = { ip: '2.2.2.2', geo: { country: 'Germany', countryCode: 'DE', city: 'Berlin' } };
    expect(classify('v4', de('1.1.1.1'), other, {}).severity).toBe('critical');
  });
  test('rule 6: same city, new address is a warning', () => {
    expect(classify('v4', de('1.1.1.1'), de('2.2.2.2'), {})).toEqual({ severity: 'warning', vpnOffSuspected: false });
  });
});

describe('labelOf', () => {
  test('uses the node name when known', () => {
    expect(labelOf({ ip: '192.0.2.156', geo: null }, { '192.0.2.156': 'Germany-1' })).toBe('Germany-1 (192.0.2.156)');
  });
  test('shows code and city when geo is known', () => {
    expect(labelOf(de('1.1.1.1'), {})).toBe('DE Frankfurt (1.1.1.1)');
  });
  test('says the country is unknown without geo', () => {
    expect(labelOf({ ip: '1.1.1.1', geo: null }, {})).toBe('страна неизвестна (1.1.1.1)');
  });
  test('null is shown as "нет"', () => {
    expect(labelOf(null, {})).toBe('нет');
  });
});

describe('formatChange', () => {
  const base: Change = { family: 'v4', from: de('1.1.1.1'), to: fi('2.2.2.2'), severity: 'critical', vpnOffSuspected: false, at: 0 };
  test('formats IPv4 change', () => {
    expect(formatChange(base, {})).toBe('IPv4: DE Frankfurt (1.1.1.1) → FI Helsinki (2.2.2.2)');
  });
  test('formats IPv6 change', () => {
    expect(formatChange({ ...base, family: 'v6' }, {}).startsWith('IPv6: ')).toBe(true);
  });
  test('appends VPN warning', () => {
    expect(formatChange({ ...base, vpnOffSuspected: true }, {}).endsWith(' — VPN отключён?')).toBe(true);
  });
});

describe('formatStatusText', () => {
  test('no snapshot', () => {
    expect(formatStatusText(null, {})).toBe('IP: …');
  });
  test('prefers IPv4, falls back to IPv6', () => {
    expect(formatStatusText({ v4: de('1.1.1.1'), v6: de('2a01::1'), at: 0 }, {})).toBe('DE Frankfurt (1.1.1.1)');
    expect(formatStatusText({ v4: null, v6: de('2a01::1'), at: 0 }, {})).toBe('DE Frankfurt (2a01::1)');
  });
});
