import { statusView } from '../src/core/statusView';
import type { AddrInfo, PersistedState } from '../src/core/types';
import { EMPTY_STATE } from '../src/core/types';

const fi: AddrInfo = { ip: '2.2.2.2', geo: { country: 'Finland', countryCode: 'FI', city: 'Helsinki' } };
const v6: AddrInfo = { ip: '2a01::1', geo: { country: 'Finland', countryCode: 'FI', city: 'Helsinki' } };

function state(v4: AddrInfo | null, v6addr: AddrInfo | null = null): PersistedState {
  return { ...EMPTY_STATE, status: 'ok', baseline: { v4, v6: v6addr, at: 1 }, current: { v4, v6: v6addr, at: 2 } };
}

const on = { location: true, ipv4: true, ipv6: false };

describe('status bar display settings', () => {
  test('the defaults show location and IPv4', () => {
    expect(statusView(state(fi), {}).text).toBe('$(globe) FI Helsinki (2.2.2.2)');
  });

  test('location off shows only the address', () => {
    expect(statusView(state(fi), {}, { ...on, location: false }).text).toBe('$(globe) 2.2.2.2');
  });

  test('IPv4 off shows only the location', () => {
    expect(statusView(state(fi), {}, { ...on, ipv4: false }).text).toBe('$(globe) FI Helsinki');
  });

  test('IPv6 on adds the IPv6 address', () => {
    expect(statusView(state(fi, v6), {}, { ...on, ipv6: true }).text).toBe('$(globe) FI Helsinki (2.2.2.2 · 2a01::1)');
  });

  test('IPv6 on but absent changes nothing', () => {
    expect(statusView(state(fi), {}, { ...on, ipv6: true }).text).toBe('$(globe) FI Helsinki (2.2.2.2)');
  });

  test('a known node name replaces the location', () => {
    expect(statusView(state(fi), { '2.2.2.2': 'Finland-1' }).text).toBe('$(globe) Finland-1 (2.2.2.2)');
  });

  test('IPv4 missing falls back to the IPv6 address', () => {
    expect(statusView(state(null, v6), {}).text).toBe('$(globe) FI Helsinki (2a01::1)');
  });

  test('everything off still shows something', () => {
    expect(statusView(state(fi), {}, { location: false, ipv4: false, ipv6: false }).text).toBe('$(globe) IP-Watcher');
  });

  test('the critical text keeps the display settings', () => {
    const s: PersistedState = { ...state(fi), status: 'critical' };
    expect(statusView(s, {}, { ...on, location: false }).text).toBe('$(error) IP изменился: 2.2.2.2');
  });
});
