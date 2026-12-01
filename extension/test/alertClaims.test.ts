import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AlertClaims } from '../src/core/alertClaims';
import type { AddrInfo, Change, Family } from '../src/core/types';

function claimsFile(): string {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ipwatch-claims-')), 'sub', 'alerted.json');
}

function change(family: Family, toIp: string | null): Change {
  const to: AddrInfo | null = toIp === null ? null : { ip: toIp, geo: null };
  return { family, from: null, to, severity: 'critical', vpnOffSuspected: false, at: 0 };
}

describe('AlertClaims', () => {
  test('a pending change is handed out once', () => {
    const c = new AlertClaims(claimsFile());
    const first = c.claim([change('v4', '2.2.2.2')]);
    expect(first).toHaveLength(1);
    expect(c.claim([change('v4', '2.2.2.2')])).toEqual([]);
  });

  test('two windows sharing the file never both get the same change', () => {
    const file = claimsFile();
    const a = new AlertClaims(file);
    const b = new AlertClaims(file);
    expect(a.claim([change('v4', '2.2.2.2')])).toHaveLength(1);
    expect(b.claim([change('v4', '2.2.2.2')])).toEqual([]);
  });

  test('the address moving on again is handed out as a new change', () => {
    const c = new AlertClaims(claimsFile());
    c.claim([change('v4', '2.2.2.2')]);
    const next = c.claim([change('v4', '3.3.3.3')]);
    expect(next).toHaveLength(1);
    expect(next[0].to?.ip).toBe('3.3.3.3');
  });

  test('families are independent', () => {
    const c = new AlertClaims(claimsFile());
    c.claim([change('v4', '2.2.2.2')]);
    const next = c.claim([change('v4', '2.2.2.2'), change('v6', '2a01::1')]);
    expect(next.map((x) => x.family)).toEqual(['v6']);
  });

  test('once the pending list is empty the same change can alert again', () => {
    const c = new AlertClaims(claimsFile());
    c.claim([change('v4', '2.2.2.2')]);
    c.claim([]);
    expect(c.claim([change('v4', '2.2.2.2')])).toHaveLength(1);
  });

  test('a vanished address (to = null) is claimed once as well', () => {
    const c = new AlertClaims(claimsFile());
    expect(c.claim([change('v6', null)])).toHaveLength(1);
    expect(c.claim([change('v6', null)])).toEqual([]);
  });
});
