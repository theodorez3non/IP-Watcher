import { lookupGeo } from '../src/core/geo';
import type { HttpGet } from '../src/core/types';

function fakeGet(answers: Record<string, string | Error>): HttpGet {
  return async (url) => {
    const a = answers[url];
    if (a === undefined) throw new Error('no answer');
    if (a instanceof Error) throw a;
    return a;
  };
}

const IPWHO = 'https://ipwho.is/1.2.3.4';
const IPINFO = 'https://ipinfo.io/1.2.3.4/json';

describe('lookupGeo', () => {
  test('reads country, code and city from ipwho.is', async () => {
    const get = fakeGet({ [IPWHO]: '{"success":true,"country":"Germany","country_code":"DE","city":"Frankfurt am Main"}' });
    expect(await lookupGeo('1.2.3.4', get)).toEqual({ country: 'Germany', countryCode: 'DE', city: 'Frankfurt am Main' });
  });

  test('falls back to ipinfo.io when ipwho.is reports failure', async () => {
    const get = fakeGet({ [IPWHO]: '{"success":false}', [IPINFO]: '{"country":"FI","city":"Helsinki"}' });
    expect(await lookupGeo('1.2.3.4', get)).toEqual({ country: null, countryCode: 'FI', city: 'Helsinki' });
  });

  test('returns null when both services fail', async () => {
    const get = fakeGet({ [IPWHO]: new Error('x'), [IPINFO]: new Error('x') });
    expect(await lookupGeo('1.2.3.4', get)).toBeNull();
  });

  test('returns null on invalid JSON from ipwho.is and failure of ipinfo.io', async () => {
    const get = fakeGet({ [IPWHO]: 'not json', [IPINFO]: new Error('x') });
    expect(await lookupGeo('1.2.3.4', get)).toBeNull();
  });
});
