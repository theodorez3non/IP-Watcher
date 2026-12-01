import type { AddrInfo, Change, Family, NodeNames, Severity, Snapshot } from './types';

export function classify(
  family: Family,
  from: AddrInfo | null,
  to: AddrInfo | null,
  names: NodeNames,
): { severity: Severity; vpnOffSuspected: boolean } {
  if (to && !(to.ip in names) && to.geo?.countryCode === 'RU') {
    return { severity: 'critical', vpnOffSuspected: true };
  }
  if (family === 'v6' && from === null) return { severity: 'critical', vpnOffSuspected: false };
  // IPv4 gone means all traffic now goes over IPv6, outside the usual route: critical. IPv6 gone is harmless.
  if (to === null) return { severity: family === 'v4' ? 'critical' : 'warning', vpnOffSuspected: false };
  if (from === null || from.geo === null || to.geo === null) {
    return { severity: 'critical', vpnOffSuspected: false };
  }
  if (from.geo.countryCode !== to.geo.countryCode || from.geo.city !== to.geo.city) {
    return { severity: 'critical', vpnOffSuspected: false };
  }
  return { severity: 'warning', vpnOffSuspected: false };
}

export function labelOf(a: AddrInfo | null, names: NodeNames): string {
  if (a === null) return 'нет';
  const name = names[a.ip];
  if (name) return `${name} (${a.ip})`;
  const place = [a.geo?.countryCode, a.geo?.city].filter(Boolean).join(' ');
  return `${place || 'страна неизвестна'} (${a.ip})`;
}

export function changeTitle(c: Change): string {
  return c.probe ?? (c.family === 'v4' ? 'IPv4' : 'IPv6');
}

export function formatChangeBody(c: Change, names: NodeNames): string {
  const text = `${labelOf(c.from, names)} → ${labelOf(c.to, names)}`;
  return c.vpnOffSuspected ? `${text} — VPN отключён?` : text;
}

export function formatChange(c: Change, names: NodeNames): string {
  return `${changeTitle(c)}: ${formatChangeBody(c, names)}`;
}

export function formatStatusText(s: Snapshot | null, names: NodeNames): string {
  if (s === null) return 'IP: …';
  return labelOf(s.v4 ?? s.v6, names);
}
