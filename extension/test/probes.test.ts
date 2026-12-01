import { fetchProbe, parseTrace } from '../src/core/probes';
import type { HttpGet } from '../src/core/types';

const TRACE = 'fl=1\nh=api.anthropic.com\nip=203.0.113.227\nts=1\nvisit_scheme=https\nloc=VN\ncolo=SIN\n';

describe('parseTrace', () => {
  test('reads ip and country code from a Cloudflare trace page', () => {
    expect(parseTrace(TRACE)).toEqual({ ip: '203.0.113.227', loc: 'VN' });
  });

  test('accepts an IPv6 address', () => {
    expect(parseTrace('ip=2a01:4f8::1\nloc=DE\n')).toEqual({ ip: '2a01:4f8::1', loc: 'DE' });
  });

  test('a missing loc gives loc null', () => {
    expect(parseTrace('ip=1.2.3.4\n')).toEqual({ ip: '1.2.3.4', loc: null });
  });

  test('HTML (challenge or error page) is not a trace', () => {
    expect(parseTrace('<html><body>Just a moment...</body></html>')).toBeNull();
  });

  test('an invalid ip value is rejected', () => {
    expect(parseTrace('ip=not-an-ip\nloc=NL\n')).toBeNull();
  });
});

describe('fetchProbe', () => {
  test('returns the address with the country code as geo', async () => {
    const get: HttpGet = async () => TRACE;
    expect(await fetchProbe('https://x/cdn-cgi/trace', get)).toEqual({
      ip: '203.0.113.227',
      geo: { country: null, countryCode: 'VN', city: null },
    });
  });

  test('returns null when the request fails', async () => {
    const get: HttpGet = async () => { throw new Error('down'); };
    expect(await fetchProbe('https://x/cdn-cgi/trace', get)).toBeNull();
  });

  test('returns null for garbage', async () => {
    const get: HttpGet = async () => '<html>';
    expect(await fetchProbe('https://x/cdn-cgi/trace', get)).toBeNull();
  });
});
