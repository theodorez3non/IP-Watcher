import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AlertClaims } from '../src/core/alertClaims';
import { formatChange } from '../src/core/classify';
import type { AddrInfo, Change } from '../src/core/types';

const nl = (ip: string): AddrInfo => ({ ip, geo: { country: null, countryCode: 'NL', city: null } });
const vn = (ip: string): AddrInfo => ({ ip, geo: { country: null, countryCode: 'VN', city: null } });

const probeChange: Change = { family: 'v4', from: nl('91.0.0.1'), to: vn('42.0.0.1'), severity: 'critical', vpnOffSuspected: false, at: 0, probe: 'Claude' };

describe('probe changes in text', () => {
  test('formatChange names the probe instead of IPv4', () => {
    expect(formatChange(probeChange, {})).toBe('Claude: NL (91.0.0.1) → VN (42.0.0.1)');
  });
});

describe('probe changes in alert claims', () => {
  test('a probe change and a main-IP change with the same address are independent', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ipwatch-claims-')), 'alerted.json');
    const claims = new AlertClaims(file);
    const mainChange: Change = { ...probeChange, probe: undefined };
    expect(claims.claim([mainChange])).toHaveLength(1);
    expect(claims.claim([mainChange, probeChange])).toEqual([probeChange]);
    expect(claims.claim([mainChange, probeChange])).toEqual([]);
  });
});
