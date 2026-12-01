import { parseIp, getIp, confirmIp } from '../src/core/providers';
import type { HttpGet } from '../src/core/types';

function fakeGet(answers: Record<string, string | Error>): { get: HttpGet; calls: string[] } {
  const calls: string[] = [];
  const get: HttpGet = async (url) => {
    calls.push(url);
    const a = answers[url];
    if (a === undefined || a instanceof Error) throw a ?? new Error('no answer');
    return a;
  };
  return { get, calls };
}

describe('parseIp', () => {
  test('trims and accepts a valid IPv4', () => {
    expect(parseIp(' 1.2.3.4\n', 'v4')).toBe('1.2.3.4');
  });
  test('rejects HTML', () => {
    expect(parseIp('<html>', 'v4')).toBeNull();
  });
  test('rejects IPv6 when IPv4 expected', () => {
    expect(parseIp('2a01:4f8::1', 'v4')).toBeNull();
  });
  test('accepts IPv6 when IPv6 expected', () => {
    expect(parseIp('2a01:4f8::1', 'v6')).toBe('2a01:4f8::1');
  });
});

describe('getIp', () => {
  const P = ['http://a', 'http://b', 'http://c'];

  test('skips failing and garbage providers, returns the first valid one', async () => {
    const { get } = fakeGet({ 'http://a': new Error('down'), 'http://b': '<html>login</html>', 'http://c': '5.6.7.8' });
    expect(await getIp('v4', P, get)).toEqual({ ip: '5.6.7.8', providerIndex: 2 });
  });

  test('returns null when every provider fails', async () => {
    const { get } = fakeGet({ 'http://a': new Error('x'), 'http://b': new Error('x'), 'http://c': new Error('x') });
    expect(await getIp('v4', P, get)).toBeNull();
  });
});

describe('confirmIp', () => {
  const P = ['http://a', 'http://b', 'http://c'];

  test('same: another provider returns the same address, excluded one is not called', async () => {
    const { get, calls } = fakeGet({ 'http://a': '5.6.7.8', 'http://b': '5.6.7.8' });
    expect(await confirmIp('v4', '5.6.7.8', P, 0, get)).toBe('same');
    expect(calls).not.toContain('http://a');
  });

  test('different: another provider returns another address', async () => {
    const { get } = fakeGet({ 'http://b': '9.9.9.9' });
    expect(await confirmIp('v4', '5.6.7.8', P, 0, get)).toBe('different');
  });

  test('unavailable: all other providers fail', async () => {
    const { get } = fakeGet({ 'http://b': new Error('x'), 'http://c': new Error('x') });
    expect(await confirmIp('v4', '5.6.7.8', P, 0, get)).toBe('unavailable');
  });
});
