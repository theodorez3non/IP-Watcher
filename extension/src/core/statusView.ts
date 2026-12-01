import { labelOf } from './classify';
import type { NodeNames, PersistedState, Snapshot } from './types';

export interface DisplayOptions {
  location: boolean;
  ipv4: boolean;
  ipv6: boolean;
}

export const DEFAULT_DISPLAY: DisplayOptions = { location: true, ipv4: true, ipv6: false };

function currentText(s: Snapshot | null, names: NodeNames, d: DisplayOptions): string {
  if (s === null) return 'IP: …';
  const primary = s.v4 ?? s.v6;
  const ips: string[] = [];
  if (d.ipv4 && s.v4) ips.push(s.v4.ip);
  if (d.ipv6 && s.v6) ips.push(s.v6.ip);
  if (d.ipv4 && !d.ipv6 && !s.v4 && s.v6) ips.push(s.v6.ip); // no IPv4 at all: show IPv6 instead
  let place = '';
  if (d.location && primary) {
    place = names[primary.ip] ?? ([primary.geo?.countryCode, primary.geo?.city].filter(Boolean).join(' ') || 'страна неизвестна');
  }
  const addr = ips.join(' · ');
  if (place && addr) return `${place} (${addr})`;
  return place || addr || 'IP-Watcher';
}

export type StatusLevel = 'normal' | 'warning' | 'error' | 'muted';

export interface StatusView {
  text: string;
  tooltip: string;
  level: StatusLevel;
}

export function statusView(state: PersistedState, names: NodeNames, display: DisplayOptions = DEFAULT_DISPLAY): StatusView {
  const current = currentText(state.current, names, display);
  const tooltip = [
    `Эталон: ${labelOf(state.baseline?.v4 ?? state.baseline?.v6 ?? null, names)}`,
    `Текущий IPv4: ${labelOf(state.current?.v4 ?? null, names)}`,
    `Текущий IPv6: ${labelOf(state.current?.v6 ?? null, names)}`,
    ...Object.entries(state.probes).filter(([, e]) => e.current).map(([n, e]) => `${n}: ${labelOf(e.current, names)}`),
  ].join('\n');

  switch (state.status) {
    case 'ok': return { text: `$(globe) ${current}`, tooltip, level: 'normal' };
    case 'warning': return { text: `$(warning) ${current}`, tooltip, level: 'warning' };
    case 'critical': return { text: `$(error) IP изменился: ${current}`, tooltip, level: 'error' };
    case 'offline': return { text: '$(debug-disconnect) нет связи', tooltip, level: 'muted' };
    case 'checking': return { text: '$(sync~spin) проверка IP…', tooltip, level: 'muted' };
  }
}
